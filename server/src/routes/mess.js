import { Router } from "express";
import { z } from "zod";
import MessMenu from "../models/MessMenu.js";
import MealOptOut from "../models/MealOptOut.js";
import User from "../models/User.js";
import { env } from "../config/env.js";
import { requireAuth, staffOnly, requireRole } from "../middleware/auth.js";
import { validate, asyncHandler } from "../middleware/validate.js";
import { getOrSet, invalidate } from "../services/cache.js";
import { MEAL_NAMES, istDate, addDays, mealStart } from "../utils/time.js";

const router = Router();
router.use(requireAuth);

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const items = z.array(z.string().min(1).max(60)).max(15).default([]);

// Menu for a range of days. Hot read (every student checks it), so it is cached.
router.get(
  "/menu",
  asyncHandler(async (req, res) => {
    const from = dateStr.safeParse(req.query.from).success ? req.query.from : istDate();
    const days = Math.min(Math.max(Number(req.query.days) || 7, 1), 14);

    const menu = await getOrSet(`mess:menu:${from}:${days}`, 300, async () => {
      const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
      const found = await MessMenu.find({ date: { $in: dates } }).lean();
      const byDate = Object.fromEntries(found.map((m) => [m.date, m]));
      return dates.map((date) => ({
        date,
        breakfast: byDate[date]?.breakfast || [],
        lunch: byDate[date]?.lunch || [],
        snacks: byDate[date]?.snacks || [],
        dinner: byDate[date]?.dinner || [],
      }));
    });
    res.json({ menu });
  })
);

router.put(
  "/menu/:date",
  staffOnly,
  validate(z.object({ breakfast: items, lunch: items, snacks: items, dinner: items })),
  asyncHandler(async (req, res) => {
    if (!dateStr.safeParse(req.params.date).success) {
      return res.status(400).json({ error: "Date must be YYYY-MM-DD" });
    }
    const menu = await MessMenu.findOneAndUpdate(
      { date: req.params.date },
      { $set: req.body },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    await invalidate("mess:menu:");
    res.json({ menu });
  })
);

/* ---------- Meal opt-outs (skip a meal so the kitchen cooks less) ---------- */

/** Returns an error string if the student can no longer change this meal, else null. */
function cutoffProblem(date, meal) {
  const start = mealStart(date, meal);
  const cutoff = new Date(start.getTime() - env.mealCutoffHours * 3600 * 1000);
  if (Date.now() >= cutoff.getTime()) {
    return `Too late: changes close ${env.mealCutoffHours}h before the meal starts`;
  }
  return null;
}

const optSchema = z.object({ date: dateStr, meal: z.enum(MEAL_NAMES) });

router.post(
  "/optouts",
  requireRole("student"),
  validate(optSchema),
  asyncHandler(async (req, res) => {
    const { date, meal } = req.body;
    const problem = cutoffProblem(date, meal);
    if (problem) return res.status(400).json({ error: problem });

    try {
      const optOut = await MealOptOut.create({ student: req.user._id, date, meal });
      await invalidate("mess:counts:");
      res.status(201).json({ optOut });
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ error: "You already skipped this meal" });
      throw e;
    }
  })
);

router.delete(
  "/optouts/:date/:meal",
  requireRole("student"),
  asyncHandler(async (req, res) => {
    const parsed = optSchema.safeParse(req.params);
    if (!parsed.success) return res.status(400).json({ error: "Invalid date or meal" });
    const { date, meal } = parsed.data;

    const problem = cutoffProblem(date, meal);
    if (problem) return res.status(400).json({ error: problem });

    const del = await MealOptOut.deleteOne({ student: req.user._id, date, meal });
    if (!del.deletedCount) return res.status(404).json({ error: "You had not skipped this meal" });
    await invalidate("mess:counts:");
    res.json({ ok: true });
  })
);

// My upcoming opt-outs
router.get(
  "/optouts",
  requireRole("student"),
  asyncHandler(async (req, res) => {
    const optOuts = await MealOptOut.find({ student: req.user._id, date: { $gte: istDate() } }).sort("date");
    res.json({ optOuts, cutoffHours: env.mealCutoffHours });
  })
);

// Headcount for the kitchen: students minus those who skipped
router.get(
  "/counts",
  staffOnly,
  asyncHandler(async (req, res) => {
    const date = dateStr.safeParse(req.query.date).success ? req.query.date : istDate();
    const counts = await getOrSet(`mess:counts:${date}`, 30, async () => {
      const [total, skipped] = await Promise.all([
        User.countDocuments({ role: "student" }),
        MealOptOut.aggregate([{ $match: { date } }, { $group: { _id: "$meal", n: { $sum: 1 } } }]),
      ]);
      const skippedBy = Object.fromEntries(skipped.map((s) => [s._id, s.n]));
      return {
        date,
        totalStudents: total,
        meals: MEAL_NAMES.map((meal) => ({
          meal,
          skipped: skippedBy[meal] || 0,
          expected: total - (skippedBy[meal] || 0),
        })),
      };
    });
    res.json({ counts });
  })
);

export default router;
