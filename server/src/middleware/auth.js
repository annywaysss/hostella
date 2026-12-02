import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { redis } from "../config/redis.js";
import User from "../models/User.js";

export const signToken = (user) =>
  jwt.sign({ sub: String(user._id), role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
    jwtid: `${user._id}-${Date.now()}`,
  });

/** Verifies the JWT, rejects tokens revoked on logout (Redis denylist), loads the user. */
export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: "Missing token" });

    const payload = jwt.verify(token, env.jwtSecret);
    if (await redis.get(`revoked:${payload.jti}`)) {
      return res.status(401).json({ error: "Session ended, please log in again" });
    }
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: "User no longer exists" });

    req.user = user;
    req.tokenPayload = payload;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}

export const requireRole =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user.role)
      ? next()
      : res.status(403).json({ error: "Not allowed for your role" });

export const staffOnly = requireRole("warden", "admin");
