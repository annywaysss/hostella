import { Router } from "express";
import Room from "../models/Room.js";
import User from "../models/User.js";
import Complaint from "../models/Complaint.js";
import Outpass from "../models/Outpass.js";
import Fee from "../models/Fee.js";
import { requireAuth, staffOnly } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/validate.js";
import { getOrSet } from "../services/cache.js";

const router = Router();
router.use(requireAuth);

export async function computeStats() {
  const [rooms, students, complaintAgg, outpassAgg, feeAgg] = await Promise.all([
    Room.aggregate([
      {
        $group: {
          _id: null,
          rooms: { $sum: 1 },
          beds: { $sum: "$capacity" },
          occupied: { $sum: { $size: "$occupants" } },
        },
      },
    ]),
    User.countDocuments({ role: "student" }),
    Complaint.aggregate([{ $group: { _id: { status: "$status", priority: "$priority" }, n: { $sum: 1 } } }]),
    Outpass.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
    Fee.aggregate([{ $group: { _id: "$status", n: { $sum: 1 }, amount: { $sum: "$amount" } } }]),
  ]);

  const r = rooms[0] || { rooms: 0, beds: 0, occupied: 0 };
  const complaints = { open: 0, urgent: 0, total: 0 };
  for (const c of complaintAgg) {
    complaints.total += c.n;
    if (c._id.status !== "resolved") complaints.open += c.n;
    if (c._id.status !== "resolved" && c._id.priority === "urgent") complaints.urgent += c.n;
  }
  const outpasses = Object.fromEntries(outpassAgg.map((o) => [o._id, o.n]));
  const fees = Object.fromEntries(feeAgg.map((f) => [f._id, { count: f.n, amount: f.amount }]));

  return {
    students,
    rooms: r.rooms,
    beds: r.beds,
    occupied: r.occupied,
    occupancyPct: r.beds ? Math.round((r.occupied / r.beds) * 100) : 0,
    complaints,
    outpasses,
    fees,
  };
}

// Heavy aggregates, hit on every warden page load -> cache for a minute.
// Write routes call invalidate("dashboard:") so numbers don't go stale.
router.get(
  "/stats",
  staffOnly,
  asyncHandler(async (req, res) => {
    const stats = await getOrSet("dashboard:stats", 60, computeStats);
    res.json({ stats });
  })
);

export default router;
