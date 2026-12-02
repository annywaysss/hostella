import { Router } from "express";
import { z } from "zod";
import Outpass from "../models/Outpass.js";
import User from "../models/User.js";
import { requireAuth, staffOnly, requireRole } from "../middleware/auth.js";
import { validate, asyncHandler } from "../middleware/validate.js";
import { notifyUser } from "../services/notify.js";
import { invalidate } from "../services/cache.js";

const router = Router();
router.use(requireAuth);

const createSchema = z
  .object({
    reason: z.string().min(3).max(300),
    destination: z.string().min(2).max(120),
    outTime: z.coerce.date(),
    expectedReturn: z.coerce.date(),
  })
  .refine((v) => v.expectedReturn > v.outTime, {
    message: "Return time must be after leaving time",
    path: ["expectedReturn"],
  });

router.post(
  "/",
  requireRole("student"),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    // One active request at a time keeps the warden's queue sane
    const active = await Outpass.findOne({
      student: req.user._id,
      status: { $in: ["pending", "approved", "out", "overdue"] },
    });
    if (active) {
      return res.status(409).json({ error: "You already have an active outpass request" });
    }
    const outpass = await Outpass.create({ ...req.body, student: req.user._id });
    await invalidate("dashboard:");

    const wardens = await User.find({ role: { $in: ["warden", "admin"] } }).select("_id");
    await Promise.all(
      wardens.map((w) =>
        notifyUser(w._id, {
          type: "outpass_request",
          title: "New outpass request",
          message: `${req.user.name} → ${outpass.destination}`,
        })
      )
    );
    res.status(201).json({ outpass });
  })
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const filter = req.user.role === "student" ? { student: req.user._id } : {};
    if (req.query.status) filter.status = req.query.status;
    const outpasses = await Outpass.find(filter)
      .populate("student", "name rollNo")
      .sort("-createdAt")
      .limit(200);
    res.json({ outpasses });
  })
);

router.patch(
  "/:id/decision",
  staffOnly,
  validate(z.object({ decision: z.enum(["approved", "rejected"]), note: z.string().max(200).default("") })),
  asyncHandler(async (req, res) => {
    // Only a pending request can be decided, and only once
    const outpass = await Outpass.findOneAndUpdate(
      { _id: req.params.id, status: "pending" },
      { status: req.body.decision, decidedBy: req.user._id, decisionNote: req.body.note },
      { new: true }
    );
    if (!outpass) return res.status(409).json({ error: "Request not found or already decided" });
    await invalidate("dashboard:");
    await notifyUser(outpass.student, {
      type: "outpass_decision",
      title: `Outpass ${outpass.status}`,
      message: req.body.note || `Your request to ${outpass.destination} was ${outpass.status}.`,
    });
    res.json({ outpass });
  })
);

// Warden marks a student as having left the hostel
router.patch(
  "/:id/out",
  staffOnly,
  asyncHandler(async (req, res) => {
    const outpass = await Outpass.findOneAndUpdate(
      { _id: req.params.id, status: "approved" },
      { status: "out" },
      { new: true }
    );
    if (!outpass) return res.status(409).json({ error: "Outpass is not in approved state" });
    await invalidate("dashboard:");
    res.json({ outpass });
  })
);

// Warden marks the student as back
router.patch(
  "/:id/return",
  staffOnly,
  asyncHandler(async (req, res) => {
    const outpass = await Outpass.findOneAndUpdate(
      { _id: req.params.id, status: { $in: ["approved", "out", "overdue"] } },
      { status: "returned", actualReturn: new Date() },
      { new: true }
    );
    if (!outpass) return res.status(409).json({ error: "Outpass cannot be closed" });
    await invalidate("dashboard:");
    res.json({ outpass });
  })
);

export default router;
