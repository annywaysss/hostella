import { Router } from "express";
import { z } from "zod";
import Fee from "../models/Fee.js";
import { requireAuth, staffOnly } from "../middleware/auth.js";
import { validate, asyncHandler } from "../middleware/validate.js";
import { notifyUser } from "../services/notify.js";
import { invalidate } from "../services/cache.js";
import { generateMonthlyFees } from "../jobs/handlers.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const filter = req.user.role === "student" ? { student: req.user._id } : {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.month) filter.month = req.query.month;
    const fees = await Fee.find(filter).populate("student", "name rollNo").sort("-month").limit(300);
    res.json({ fees });
  })
);

// Warden can trigger the same generator the scheduler runs on the 1st of each month
router.post(
  "/generate",
  staffOnly,
  validate(
    z.object({
      month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      amount: z.number().positive().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await generateMonthlyFees(req.body);
    await invalidate("dashboard:");
    res.status(201).json(result);
  })
);

// Marks paid manually (cash/receipt). A real payment gateway would call this from a webhook.
router.patch(
  "/:id/pay",
  staffOnly,
  asyncHandler(async (req, res) => {
    const fee = await Fee.findOneAndUpdate(
      { _id: req.params.id, status: { $ne: "paid" } },
      { status: "paid", paidAt: new Date() },
      { new: true }
    );
    if (!fee) return res.status(409).json({ error: "Fee not found or already paid" });
    await invalidate("dashboard:");
    await notifyUser(fee.student, {
      type: "fee_paid",
      title: "Payment received",
      message: `Fee for ${fee.month} (₹${fee.amount}) marked as paid.`,
    });
    res.json({ fee });
  })
);

export default router;
