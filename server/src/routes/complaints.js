import { Router } from "express";
import { z } from "zod";
import Complaint, { CATEGORIES, PRIORITIES } from "../models/Complaint.js";
import User from "../models/User.js";
import { requireAuth, staffOnly, requireRole } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { validate, asyncHandler } from "../middleware/validate.js";
import { classifyComplaint } from "../services/ai.js";
import { notifyUser } from "../services/notify.js";
import { invalidate } from "../services/cache.js";

const router = Router();
router.use(requireAuth);

const PRIORITY_ORDER = { urgent: 0, high: 1, medium: 2, low: 3 };

router.post(
  "/",
  requireRole("student"),
  rateLimit({ name: "complaint", limit: 10, windowSeconds: 3600, keyFn: (r) => r.user.id }),
  validate(z.object({ title: z.string().min(3).max(120), description: z.string().max(1000).default("") })),
  asyncHandler(async (req, res) => {
    const { title, description } = req.body;
    const triage = await classifyComplaint(title, description);

    const complaint = await Complaint.create({
      student: req.user._id,
      title,
      description,
      category: triage.category,
      priority: triage.priority,
      aiSummary: triage.summary,
      classifiedBy: triage.classifiedBy,
    });
    await invalidate("dashboard:");

    // Tell every warden about urgent issues straight away
    if (complaint.priority === "urgent") {
      const wardens = await User.find({ role: { $in: ["warden", "admin"] } }).select("_id");
      await Promise.all(
        wardens.map((w) =>
          notifyUser(w._id, {
            type: "complaint_urgent",
            title: "Urgent complaint",
            message: `${req.user.name}: ${title}`,
          })
        )
      );
    }
    res.status(201).json({ complaint });
  })
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const filter = req.user.role === "student" ? { student: req.user._id } : {};
    if (req.query.status) filter.status = req.query.status;
    if (CATEGORIES.includes(req.query.category)) filter.category = req.query.category;
    if (PRIORITIES.includes(req.query.priority)) filter.priority = req.query.priority;

    const complaints = await Complaint.find(filter)
      .populate("student", "name rollNo room")
      .sort("-createdAt")
      .limit(200)
      .lean();
    complaints.sort(
      (a, b) =>
        (a.status === "resolved") - (b.status === "resolved") ||
        PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]
    );
    res.json({ complaints });
  })
);

router.patch(
  "/:id",
  staffOnly,
  validate(
    z.object({
      status: z.enum(["open", "assigned", "in_progress", "resolved"]).optional(),
      assignedTo: z.string().max(80).optional(),
      priority: z.enum(PRIORITIES).optional(),
      category: z.enum(CATEGORIES).optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const update = { ...req.body };
    if (update.status === "resolved") update.resolvedAt = new Date();
    if (update.priority || update.category) update.classifiedBy = "manual";

    const complaint = await Complaint.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!complaint) return res.status(404).json({ error: "Complaint not found" });
    await invalidate("dashboard:");

    if (req.body.status) {
      await notifyUser(complaint.student, {
        type: "complaint_update",
        title: "Complaint updated",
        message: `"${complaint.title}" is now ${complaint.status.replace("_", " ")}.`,
      });
    }
    res.json({ complaint });
  })
);

export default router;
