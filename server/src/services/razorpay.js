import crypto from "node:crypto";
import { env } from "../config/env.js";

export const razorpayEnabled = () => Boolean(env.razorpayKeyId && env.razorpayKeySecret);

/** Create a Razorpay order via the REST API (no SDK needed). Amount is in rupees. */
export async function createOrder({ amountRupees, receipt, notes }) {
  const auth = Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString("base64");
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: Math.round(amountRupees * 100), // paise
      currency: "INR",
      receipt,
      notes,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.description || `Razorpay order failed (${res.status})`);
  }
  return data;
}

/**
 * Razorpay signs the RAW request body with HMAC-SHA256 using the webhook secret.
 * Compare in constant time so the signature can't be guessed byte by byte.
 */
export function verifyWebhookSignature(rawBody, signature) {
  if (!env.razorpayWebhookSecret || !signature) return false;
  const expected = crypto.createHmac("sha256", env.razorpayWebhookSecret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
