import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import Visitor from "../models/Visitor.js";
import { env } from "../config/env.js";
import { redis } from "../config/redis.js";
import { requireAuth, staffOnly, requireRole } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { validate, asyncHandler } from "../middleware/validate.js";
import { notifyUser, sendSmsTo } from "../services/notify.js";
import { withinVisitorHours } from "../utils/time.js";

const router = Router();
router.use(requireAuth);

const MAX_ATTEMPTS = 5;
const LOCK_SECONDS = 15 * 60;
const GRACE_MS = 2 * 3600 * 1000; // OTP stays valid for 2h after the expected arrival time

const otpKey = (id) => `visitor:otp:${id}`;
const attemptsKey = (id) => `visitor:attempts:${id}`;
// We only store a salted hash, so even someone with Redis access can't read live OTPs
const hashOtp = (id, otp) =>
  crypto.createHash("sha256").update(`${id}:${otp}:${env.jwtSecret}`).digest("hex");

/** Create a 6-digit OTP, store its hash in Redis with a TTL that ends 2h after expected arrival. */
async function issueOtp(visitor) {
  const otp = String(crypto.randomInt(100000, 1000000));
  const ttl = Math.max(60, Math.floor((visitor.expectedAt.getTime() + GRACE_MS - Date.now()) / 1000));
  await redis.set(otpKey(visitor.id), hashOtp(visitor.id, otp), "EX", ttl);
  await redis.del(attemptsKey(visitor.id));
  return otp;
}

const createSchema = z.object({
  name: z.string().min(2).max(80),
  phone: z.string().min(7).max(20),
  purpose: z.string().max(200).default(""),
  expectedAt: z.coerce.date(),
});

// Student pre-registers a visitor and gets an OTP to hand over
router.post(
  "/",
  requireRole("student"),
  rateLimit({ name: "visitor-create", limit: 10, windowSeconds: 3600, keyFn: (r) => r.user.id }),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const { name, phone, purpose, expectedAt } = req.body;

    if (expectedAt.getTime() < Date.now()) {
      return res.status(400).json({ error: "Arrival time must be in the future" });
    }
    if (expectedAt.getTime() > Date.now() + 7 * 24 * 3600 * 1000) {
      return res.status(400).json({ error: "You can pre-register visitors up to 7 days ahead" });
    }
    if (!withinVisitorHours(expectedAt)) {
      return res.status(400).json({ error: "Visitors are allowed between 4:00 PM and 7:00 PM only" });
    }
    const open = await Visitor.countDocuments({ student: req.user._id, status: "pending" });
    if (open >= 3) return res.status(409).json({ error: "You already have 3 pending visitors" });

    const visitor = await Visitor.create({ student: req.user._id, name, phone, purpose, expectedAt });
    const otp = await issueOtp(visitor);

    // Text the visitor their code too (only if SMS is configured)
    await sendSmsTo(phone, `${req.user.name} has invited you to the hostel. Show this code at the gate: ${otp}`).catch(
      (e) => console.error("visitor SMS failed:", e.message)
    );

    // The OTP is returned only here and on regenerate; it can't be read back later
    res.status(201).json({ visitor, otp });
  })
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const filter = req.user.role === "student" ? { student: req.user._id } : {};
    if (req.query.status) filter.status = req.query.status;
    const visitors = await Visitor.find(filter)
      .populate("student", "name rollNo room")
      .sort("-expectedAt")
      .limit(100);
    res.json({ visitors });
  })
);

// Lost the code? Issue a fresh one (old one stops working)
router.post(
  "/:id/otp",
  requireRole("student"),
  rateLimit({ name: "visitor-otp", limit: 10, windowSeconds: 3600, keyFn: (r) => r.user.id }),
  asyncHandler(async (req, res) => {
    const visitor = await Visitor.findOne({ _id: req.params.id, student: req.user._id, status: "pending" });
    if (!visitor) return res.status(404).json({ error: "Pending visitor not found" });
    res.json({ otp: await issueOtp(visitor) });
  })
);

router.delete(
  "/:id",
  requireRole("student"),
  asyncHandler(async (req, res) => {
    const visitor = await Visitor.findOneAndUpdate(
      { _id: req.params.id, student: req.user._id, status: "pending" },
      { status: "cancelled" },
      { new: true }
    );
    if (!visitor) return res.status(404).json({ error: "Pending visitor not found" });
    await redis.del(otpKey(visitor.id), attemptsKey(visitor.id));
    res.json({ visitor });
  })
);

// Gate check-in: security/warden types the OTP the visitor shows
router.post(
  "/:id/check-in",
  staffOnly,
  validate(z.object({ otp: z.string().regex(/^\d{6}$/, "OTP is 6 digits") })),
  asyncHandler(async (req, res) => {
    const visitor = await Visitor.findOne({ _id: req.params.id, status: "pending" });
    if (!visitor) return res.status(404).json({ error: "Pending visitor not found" });

    // Brute-force guard: only 5 wrong tries, then locked for 15 minutes
    const attempts = Number(await redis.get(attemptsKey(visitor.id))) || 0;
    if (attempts >= MAX_ATTEMPTS) {
      return res.status(429).json({ error: "Too many wrong OTPs. Locked for 15 minutes" });
    }

    const stored = await redis.get(otpKey(visitor.id));
    if (!stored) {
      return res.status(410).json({ error: "OTP expired. Ask the student to generate a new one" });
    }

    const given = Buffer.from(hashOtp(visitor.id, req.body.otp));
    const real = Buffer.from(stored);
    const match = given.length === real.length && crypto.timingSafeEqual(given, real);

    if (!match) {
      const n = await redis.incr(attemptsKey(visitor.id));
      if (n === 1) await redis.expire(attemptsKey(visitor.id), LOCK_SECONDS);
      return res.status(401).json({ error: "Wrong OTP", attemptsLeft: Math.max(0, MAX_ATTEMPTS - n) });
    }

    // Conditional update so a double submit can't check the same visitor in twice
    const updated = await Visitor.findOneAndUpdate(
      { _id: visitor._id, status: "pending" },
      { status: "checked_in", checkInAt: new Date(), checkedInBy: req.user._id },
      { new: true }
    );
    if (!updated) return res.status(409).json({ error: "Visitor already checked in" });

    await redis.del(otpKey(visitor.id), attemptsKey(visitor.id)); // single use
    await notifyUser(visitor.student, {
      type: "visitor_arrived",
      title: "Your visitor has arrived",
      message: `${visitor.name} was checked in at the gate.`,
    });
    res.json({ visitor: updated });
  })
);

router.patch(
  "/:id/check-out",
  staffOnly,
  asyncHandler(async (req, res) => {
    const visitor = await Visitor.findOneAndUpdate(
      { _id: req.params.id, status: "checked_in" },
      { status: "checked_out", checkOutAt: new Date() },
      { new: true }
    );
    if (!visitor) return res.status(409).json({ error: "Visitor is not checked in" });
    res.json({ visitor });
  })
);

export default router;
