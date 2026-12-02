import { redis } from "../config/redis.js";

export const NOTIFY_CHANNEL = "hostel:notifications";
const MAX_PER_USER = 50;

/**
 * Store a notification in the user's Redis list (capped) and publish it
 * so the Socket.IO layer can push it live to the browser.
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
  return note;
}

export async function listNotifications(userId) {
  const raw = await redis.lrange(`notif:${userId}`, 0, MAX_PER_USER - 1);
  return raw.map((r) => JSON.parse(r));
}

export async function clearNotifications(userId) {
  await redis.del(`notif:${userId}`);
}
