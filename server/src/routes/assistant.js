import { Router } from "express";
import { z } from "zod";
import { requireAuth, staffOnly } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { validate, asyncHandler } from "../middleware/validate.js";
import { hostelChat, aiEnabled } from "../services/ai.js";
import { redis } from "../config/redis.js";
import { runWeeklySummary } from "../jobs/handlers.js";

const router = Router();
router.use(requireAuth);

router.get("/status", (req, res) => res.json({ aiEnabled }));

// AI calls cost money, so each user gets a small hourly budget
router.post(
  "/chat",
  rateLimit({ name: "chat", limit: 30, windowSeconds: 3600, keyFn: (r) => r.user.id }),
  validate(
    z.object({
      question: z.string().min(2).max(1000),
      history: z
        .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(2000) }))
        .max(8)
        .optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const answer = await hostelChat(req.body.question, "", req.body.history || []);
    res.json({ answer });
  })
);

// Latest digest produced by the Monday scheduler (or generate one now)
router.get(
  "/weekly-summary",
  staffOnly,
  asyncHandler(async (req, res) => {
    const raw = await redis.get("digest:latest");
    res.json({ digest: raw ? JSON.parse(raw) : null });
  })
);

router.post(
  "/weekly-summary",
  staffOnly,
  rateLimit({ name: "digest", limit: 5, windowSeconds: 3600, keyFn: (r) => r.user.id }),
  asyncHandler(async (req, res) => {
    const digest = await runWeeklySummary();
    res.json({ digest });
  })
);

export default router;
