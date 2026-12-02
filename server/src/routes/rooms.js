import { Router } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import Room from "../models/Room.js";
import User from "../models/User.js";
import { requireAuth, staffOnly } from "../middleware/auth.js";
import { validate, asyncHandler } from "../middleware/validate.js";
import { getOrSet, invalidate } from "../services/cache.js";

const router = Router();
router.use(requireAuth);

const bust = () => Promise.all([invalidate("rooms:"), invalidate("dashboard:")]);

// List rooms. Cached because every student opens this page.
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const onlyAvailable = req.query.available === "true";
    const rooms = await getOrSet(`rooms:list:${onlyAvailable}`, 120, async () => {
      const all = await Room.find().populate("occupants", "name rollNo").sort("number").lean({ virtuals: true });
      const withAvail = all.map((r) => ({ ...r, available: r.capacity - r.occupants.length }));
      return onlyAvailable ? withAvail.filter((r) => r.available > 0) : withAvail;
    });
    res.json({ rooms });
  })
);

router.post(
  "/",
  staffOnly,
  validate(
    z.object({
      number: z.string().min(1),
      floor: z.number().int().default(0),
      capacity: z.number().int().min(1).max(6).default(2),
      type: z.enum(["single", "double", "triple"]).default("double"),
    })
  ),
  asyncHandler(async (req, res) => {
    try {
      const room = await Room.create(req.body);
      await bust();
      res.status(201).json({ room });
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ error: "Room number already exists" });
      throw e;
    }
  })
);

// Allot a bed. Conditional update keeps two wardens from overfilling a room at once.
router.post(
  "/:id/allot",
  staffOnly,
  validate(z.object({ studentId: z.string() })),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { studentId } = req.body;
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(studentId)) {
      return res.status(400).json({ error: "Invalid id" });
    }

    const student = await User.findById(studentId);
    if (!student || student.role !== "student") {
      return res.status(404).json({ error: "Student not found" });
    }
    if (student.room) return res.status(409).json({ error: "Student already has a room" });

    const room = await Room.findOneAndUpdate(
      {
        _id: id,
        occupants: { $ne: student._id },
        $expr: { $lt: [{ $size: "$occupants" }, "$capacity"] },
      },
      { $push: { occupants: student._id } },
      { new: true }
    );
    if (!room) return res.status(409).json({ error: "Room is full or not found" });

    student.room = room._id;
    await student.save();
    await bust();
    res.json({ room });
  })
);

router.post(
  "/:id/vacate",
  staffOnly,
  validate(z.object({ studentId: z.string() })),
  asyncHandler(async (req, res) => {
    const room = await Room.findByIdAndUpdate(
      req.params.id,
      { $pull: { occupants: req.body.studentId } },
      { new: true }
    );
    if (!room) return res.status(404).json({ error: "Room not found" });
    await User.findByIdAndUpdate(req.body.studentId, { room: null });
    await bust();
    res.json({ room });
  })
);

// Students without a room (for the allotment dropdown)
router.get(
  "/unallotted/students",
  staffOnly,
  asyncHandler(async (req, res) => {
    const students = await User.find({ role: "student", room: null }).select("name rollNo email");
    res.json({ students });
  })
);

export default router;
