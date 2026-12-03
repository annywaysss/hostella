import Fee from "../models/Fee.js";
import User from "../models/User.js";
import Outpass from "../models/Outpass.js";
import Complaint from "../models/Complaint.js";
import { env } from "../config/env.js";
import { redis } from "../config/redis.js";
import { notifyUser } from "../services/notify.js";
import { weeklySummary } from "../services/ai.js";
import { invalidate } from "../services/cache.js";
import Visitor from "../models/Visitor.js";
import MessMenu from "../models/MessMenu.js";
import { emailEnabled, smsEnabled, sendEmail, sendSms } from "../services/channels.js";
import { istDate, addDays } from "../utils/time.js";
import Event from "../models/Event.js";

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

/** Email/SMS delivery for one notification. Throws on provider errors so BullMQ retries. */
export async function deliverNotification({ channel, userId, title, message }) {
  const user = await User.findById(userId).select("email phone prefs name");
  if (!user) return { skipped: "no user" };

  if (channel === "email") {
    if (!emailEnabled() || !user.prefs?.email || !user.email) return { skipped: "email off" };
    await sendEmail({ to: user.email, subject: title, text: `Hi ${user.name},\n\n${message}\n\n— Hostel Manager` });
    return { sent: "email" };
  }
  if (channel === "sms") {
    if (!smsEnabled() || !user.prefs?.sms || !user.phone) return { skipped: "sms off" };
    await sendSms({ to: user.phone, text: `${title}: ${message}` });
    return { sent: "sms" };
  }
  return { skipped: `unknown channel ${channel}` };
}

/** SMS to a raw phone number (visitor OTPs). */
export async function sendRawSms({ to, text }) {
  if (!smsEnabled()) return { skipped: "sms off" };
  await sendSms({ to, text });
  return { sent: "sms" };
}

/** 6 PM daily: tell students tomorrow's menu and remind them they can skip meals. */
export async function sendMessReminder() {
  const tomorrow = addDays(istDate(), 1);
  const menu = await MessMenu.findOne({ date: tomorrow }).lean();
  if (!menu) return { skipped: "no menu for tomorrow" };

  const parts = ["breakfast", "lunch", "snacks", "dinner"]
    .filter((m) => menu[m]?.length)
    .map((m) => `${m}: ${menu[m].join(", ")}`);
  if (!parts.length) return { skipped: "empty menu" };

  const students = await User.find({ role: "student" }).select("_id");
  const message = `${parts.join(" | ")}. Skip a meal from the Mess tab if you won't eat.`;
  await Promise.all(
    students.map((s) => notifyUser(s._id, { type: "mess_menu", title: "Tomorrow's mess menu", message }))
  );
  return { notified: students.length };
}

/** Pending visitors whose 2h grace window has passed are marked expired. */
export async function expireVisitors() {
  const cutoff = new Date(Date.now() - 2 * 3600 * 1000);
  const res = await Visitor.updateMany({ status: "pending", expectedAt: { $lt: cutoff } }, { status: "expired" });
  return { expired: res.modifiedCount };
}

/** Hourly: remind people who said "I'm going" once their event is less than 24h away (sent once per event). */
export async function sendEventReminders() {
  const now = new Date();
  const soon = new Date(now.getTime() + 24 * 3600 * 1000);
  const events = await Event.find({ startsAt: { $gt: now, $lte: soon }, reminderSent: false });

  let reminded = 0;
  for (const event of events) {
    // Claim the event first so two workers can't both send the reminders
    const claimed = await Event.findOneAndUpdate({ _id: event._id, reminderSent: false }, { reminderSent: true });
    if (!claimed) continue;
    const when = event.startsAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
    await Promise.all(
      event.attendees.map((id) =>
        notifyUser(id, {
          type: "event_reminder",
          title: `Reminder: ${event.title}`,
          message: `Starts ${when} at ${event.location}.`,
        })
      )
    );
    reminded += event.attendees.length;
  }
  return { events: events.length, reminded };
}
