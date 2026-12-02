import Fee from "../models/Fee.js";
import User from "../models/User.js";
import Outpass from "../models/Outpass.js";
import Complaint from "../models/Complaint.js";
import { env } from "../config/env.js";
import { redis } from "../config/redis.js";
import { notifyUser } from "../services/notify.js";
import { weeklySummary } from "../services/ai.js";
import { invalidate } from "../services/cache.js";

const DAY = 24 * 60 * 60 * 1000;

const monthKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

async function staffIds() {
  const staff = await User.find({ role: { $in: ["warden", "admin"] } }).select("_id");
  return staff.map((s) => s._id);
}

/** 1st of the month: create a fee row for every student. Safe to run twice (unique index). */
export async function generateMonthlyFees({ month, amount } = {}) {
  const m = month || monthKey();
  const [year, mon] = m.split("-").map(Number);
  const dueDate = new Date(year, mon - 1, env.feeDueDay, 23, 59, 59);
  const students = await User.find({ role: "student" }).select("_id");

  if (!students.length) return { month: m, created: 0 };

  const res = await Fee.bulkWrite(
    students.map((s) => ({
      updateOne: {
        filter: { student: s._id, month: m },
        update: { $setOnInsert: { amount: amount || env.monthlyFee, dueDate, status: "pending" } },
        upsert: true,
      },
    })),
    { ordered: false }
  );
  await invalidate("dashboard:");
  return { month: m, created: res.upsertedCount };
}

/** Daily: flip past-due fees to overdue, then nudge students with unpaid fees. */
export async function sendFeeReminders() {
  const now = new Date();
  await Fee.updateMany({ status: "pending", dueDate: { $lt: now } }, { status: "overdue" });

  const soon = new Date(now.getTime() + 3 * DAY);
  const yesterday = new Date(now.getTime() - DAY + 60 * 1000);

  const due = await Fee.find({
    status: { $in: ["pending", "overdue"] },
    dueDate: { $lt: soon },
    $or: [{ lastReminderAt: null }, { lastReminderAt: { $lt: yesterday } }],
  });

  for (const fee of due) {
    const overdue = fee.status === "overdue";
    await notifyUser(fee.student, {
      type: "fee_reminder",
      title: overdue ? "Fee overdue" : "Fee due soon",
      message: `Hostel fee for ${fee.month} (₹${fee.amount}) ${
        overdue ? "was due on" : "is due on"
      } ${fee.dueDate.toDateString()}.`,
    });
    fee.lastReminderAt = now;
    await fee.save();
  }
  await invalidate("dashboard:");
  return { reminded: due.length };
}

/** Every 15 min: anyone past their expected return time is flagged, and the warden is told once. */
export async function flagOverdueOutpasses() {
  const late = await Outpass.find({
    status: { $in: ["approved", "out"] },
    expectedReturn: { $lt: new Date() },
    overdueNotified: false,
  }).populate("student", "name rollNo");

  const staff = await staffIds();
  let flagged = 0;

  for (const op of late) {
    // Conditional update so two workers can't double-notify
    const claimed = await Outpass.findOneAndUpdate(
      { _id: op._id, overdueNotified: false },
      { status: "overdue", overdueNotified: true },
      { new: true }
    );
    if (!claimed) continue;
    flagged++;

    await notifyUser(op.student._id, {
      type: "outpass_overdue",
      title: "Return overdue",
      message: "You are past your expected return time. Please contact the warden.",
    });
    await Promise.all(
      staff.map((id) =>
        notifyUser(id, {
          type: "outpass_overdue",
          title: "Overdue student",
          message: `${op.student.name} (${op.student.rollNo || "no roll no"}) has not returned from ${op.destination}.`,
        })
      )
    );
  }
  if (flagged) await invalidate("dashboard:");
  return { flagged };
}

/** Monday morning: AI digest for the warden, cached in Redis and pushed as a notification. */
export async function runWeeklySummary() {
  const since = new Date(Date.now() - 7 * DAY);

  const [complaints, outpasses, overdue, feesPending, open, urgent] = await Promise.all([
    Complaint.find({ createdAt: { $gte: since } }).select("category"),
    Outpass.countDocuments({ createdAt: { $gte: since } }),
    Outpass.countDocuments({ status: "overdue" }),
    Fee.countDocuments({ status: { $in: ["pending", "overdue"] } }),
    Complaint.countDocuments({ status: { $ne: "resolved" } }),
    Complaint.countDocuments({ status: { $ne: "resolved" }, priority: "urgent" }),
  ]);

  const byCategory = {};
  for (const c of complaints) byCategory[c.category] = (byCategory[c.category] || 0) + 1;

  const stats = {
    complaintsTotal: complaints.length,
    byCategory,
    open,
    urgent,
    outpasses,
    overdue,
    feesPending,
  };
  const text = await weeklySummary(stats);
  const digest = { generatedAt: new Date().toISOString(), stats, text };

  await redis.set("digest:latest", JSON.stringify(digest));
  for (const id of await staffIds()) {
    await notifyUser(id, {
      type: "weekly_digest",
      title: "Weekly hostel digest is ready",
      message: text.slice(0, 160),
    });
  }
  return digest;
}
