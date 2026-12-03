import Fee from "../models/Fee.js";
import { notifyUser } from "./notify.js";
import { invalidate } from "./cache.js";

/**
 * Single place that marks a fee as paid. Used by the warden's manual "mark paid"
 * button AND by the Razorpay webhook, so both behave identically.
 *
 * The status guard makes it idempotent: a second call (or a replayed webhook)
 * finds nothing to update and returns null.
 */
export async function markFeePaid(feeId, { method, paymentId } = {}) {
  const fee = await Fee.findOneAndUpdate(
    { _id: feeId, status: { $ne: "paid" } },
    {
      status: "paid",
      paidAt: new Date(),
      ...(method && { paymentMethod: method }),
      ...(paymentId && { razorpayPaymentId: paymentId }),
    },
    { new: true }
  );
  if (!fee) return null;

  await invalidate("dashboard:");
  await notifyUser(fee.student, {
    type: "fee_paid",
    title: "Payment received",
    message: `Fee for ${fee.month} (₹${fee.amount}) marked as paid.`,
  });
  return fee;
}
