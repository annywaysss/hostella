import { Router } from "express";
import express from "express";
import { z } from "zod";
import Fee from "../models/Fee.js";
import { env } from "../config/env.js";
import { redis } from "../config/redis.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validate, asyncHandler } from "../middleware/validate.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { markFeePaid } from "../services/fees.js";
import { createOrder, verifyWebhookSignature, razorpayEnabled } from "../services/razorpay.js";

/* ---------- Student-facing: create a checkout order ---------- */

export const paymentsRouter = Router();
paymentsRouter.use(requireAuth);

paymentsRouter.get("/config", (req, res) =>
  res.json({ enabled: razorpayEnabled(), keyId: razorpayEnabled() ? env.razorpayKeyId : null })
);

paymentsRouter.post(
  "/orders",
  requireRole("student"),
  rateLimit({ name: "pay-order", limit: 20, windowSeconds: 3600, keyFn: (r) => r.user.id }),
  validate(z.object({ feeId: z.string() })),
  asyncHandler(async (req, res) => {
    if (!razorpayEnabled()) return res.status(503).json({ error: "Online payments are not configured" });

    const fee = await Fee.findOne({ _id: req.body.feeId, student: req.user._id });
    if (!fee) return res.status(404).json({ error: "Fee not found" });
    if (fee.status === "paid") return res.status(409).json({ error: "Fee already paid" });

    // The amount always comes from our DB, never from the client
    const order = await createOrder({
      amountRupees: fee.amount,
      receipt: `fee_${fee.id}`.slice(0, 40),
      notes: { feeId: fee.id, student: String(req.user._id), month: fee.month },
    });
    fee.razorpayOrderId = order.id;
    await fee.save();

    res.status(201).json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: env.razorpayKeyId,
      feeId: fee.id,
    });
  })
);

/* ---------- Razorpay -> us: webhook ---------- */

// Mounted in app.js BEFORE express.json(), because the signature is computed
// over the exact raw bytes Razorpay sent.
export const webhookRouter = Router();

webhookRouter.post(
  "/webhook",
  express.raw({ type: "*/*", limit: "100kb" }),
  asyncHandler(async (req, res) => {
    const raw = req.body; // Buffer
    if (!Buffer.isBuffer(raw) || !verifyWebhookSignature(raw, req.headers["x-razorpay-signature"])) {
      return res.status(400).json({ error: "Invalid signature" });
    }

    // Razorpay retries on non-2xx and can deliver the same event twice.
    // SET NX makes each event id be processed only once.
    const eventId = req.headers["x-razorpay-event-id"];
    if (eventId) {
      const first = await redis.set(`rzp:event:${eventId}`, "1", "EX", 7 * 24 * 3600, "NX");
      if (!first) return res.json({ ok: true, duplicate: true });
    }

    let event;
    try {
      event = JSON.parse(raw.toString("utf8"));
    } catch {
      return res.status(400).json({ error: "Bad payload" });
    }

    if (event.event === "payment.captured" || event.event === "order.paid") {
      const payment = event.payload?.payment?.entity;
      const orderId = payment?.order_id || event.payload?.order?.entity?.id;
      const fee = orderId ? await Fee.findOne({ razorpayOrderId: orderId }) : null;

      if (!fee) {
        // Unknown order: acknowledge so Razorpay stops retrying, but don't pay anything
        console.warn("[razorpay] webhook for unknown order", orderId);
        return res.json({ ok: true, ignored: true });
      }
      // Never trust the event blindly: the paid amount must match what we billed
      if (payment?.amount != null && payment.amount !== Math.round(fee.amount * 100)) {
        console.error(`[razorpay] amount mismatch for fee ${fee.id}: ${payment.amount} vs ${fee.amount * 100}`);
        return res.json({ ok: true, ignored: true });
      }
      await markFeePaid(fee._id, { method: "razorpay", paymentId: payment?.id });
    }

    res.json({ ok: true });
  })
);
