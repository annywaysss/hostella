import { redis } from "../config/redis.js";
import { emailEnabled, smsEnabled } from "./channels.js";
import { enqueueDelivery } from "../jobs/queue.js";

export const NOTIFY_CHANNEL = "hostel:notifications";
const MAX_PER_USER = 50;

/**
 * Which notification types also go out by email / SMS.
 * Anything not listed (or with an empty list) stays in-app only.
 * SMS is kept for time-sensitive things so students aren't spammed.
 */
export const CHANNEL_RULES = {
  fee_reminder: ["email", "sms"],
  fee_paid: ["email"],
  outpass_decision: ["email", "sms"],
  outpass_overdue: ["email", "sms"],
  complaint_update: ["email"],
  complaint_urgent: ["email"],
  weekly_digest: ["email"],
  visitor_arrived: ["sms"],
  event_reminder: ["email"],
};

/**
 * Store a notification in the user's Redis list (capped), publish it so the
 * Socket.IO layer pushes it live, and queue email/SMS delivery for the
 * channels configured for this type.
 */
export async function notifyUser(userId, { type, title, message }) {
  const note = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userId: String(userId),
    type,
    title,
    message,
    createdAt: new Date().toISOString(),
    read: false,
  };
  const key = `notif:${userId}`;
  await redis.lpush(key, JSON.stringify(note));
  await redis.ltrim(key, 0, MAX_PER_USER - 1);
  await redis.publish(NOTIFY_CHANNEL, JSON.stringify(note));

  await dispatchExternal(note);
  return note;
}

/** Queue one delivery job per enabled channel. Never lets a delivery problem break the caller. */
async function dispatchExternal(note) {
  const wanted = CHANNEL_RULES[note.type] || [];
  const channels = wanted.filter((c) => (c === "email" ? emailEnabled() : smsEnabled()));
  for (const channel of channels) {
    try {
      await enqueueDelivery("deliver-notification", {
        channel,
        userId: note.userId,
        type: note.type,
        title: note.title,
        message: note.message,
      });
    } catch (e) {
      console.error(`could not queue ${channel} delivery:`, e.message);
    }
  }
}

/** SMS to an arbitrary number (e.g. a visitor who has no account). */
export async function sendSmsTo(phone, text) {
  if (!smsEnabled()) return false;
  await enqueueDelivery("send-sms", { to: phone, text });
  return true;
}

export async function listNotifications(userId) {
  const raw = await redis.lrange(`notif:${userId}`, 0, MAX_PER_USER - 1);
  return raw.map((r) => JSON.parse(r));
}

export async function clearNotifications(userId) {
  await redis.del(`notif:${userId}`);
}
