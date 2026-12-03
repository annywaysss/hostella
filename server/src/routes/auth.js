import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import User from "../models/User.js";
import { redis } from "../config/redis.js";
import { signToken, requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { validate, asyncHandler } from "../middleware/validate.js";

const router = Router();

const loginLimiter = rateLimit({ name: "login", limit: 10, windowSeconds: 60 });

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  rollNo: z.string().optional(),
  phone: z.string().optional(),
});

// Public registration always creates a student. Staff accounts come from the seed script.
router.post(
  "/register",
  loginLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password, rollNo, phone } = req.body;
    if (await User.findOne({ email })) {
      return res.status(409).json({ error: "Email already registered" });
    }
    const user = await User.create({
      name,
      email,
      rollNo,
      phone,
      role: "student",
      passwordHash: await bcrypt.hash(password, 10),
    });
    res.status(201).json({ token: signToken(user), user: user.toSafe() });
  })
);

router.post(
  "/login",
  loginLimiter,
  validate(z.object({ email: z.string().email(), password: z.string().min(1) })),
  asyncHandler(async (req, res) => {
    const user = await User.findOne({ email: req.body.email }).populate("room", "number floor");
    if (!user || !(await bcrypt.compare(req.body.password, user.passwordHash))) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    res.json({ token: signToken(user), user: user.toSafe() });
  })
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    await req.user.populate("room", "number floor");
    res.json({ user: req.user.toSafe() });
  })
);

router.patch(
  "/me/prefs",
  requireAuth,
  validate(
    z.object({
      email: z.boolean().optional(),
      sms: z.boolean().optional(),
      phone: z.string().min(7).max(20).optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const { email, sms, phone } = req.body;
    if (email !== undefined) req.user.prefs.email = email;
    if (sms !== undefined) req.user.prefs.sms = sms;
    if (phone) req.user.phone = phone;
    await req.user.save();
    res.json({ user: req.user.toSafe() });
  })
);

// Logout revokes the token until it would have expired anyway
router.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { jti, exp } = req.tokenPayload;
    const ttl = Math.max(exp - Math.floor(Date.now() / 1000), 1);
    await redis.set(`revoked:${jti}`, "1", "EX", ttl);
    res.json({ ok: true });
  })
);

export default router;
