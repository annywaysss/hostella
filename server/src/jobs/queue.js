import { Queue } from "bullmq";
import { queueConnection } from "../config/redis.js";

export const QUEUE_NAME = "hostel-jobs";

// Created lazily so scripts/tests that never enqueue don't open an extra Redis connection
let queue;
export const getQueue = () => (queue ??= new Queue(QUEUE_NAME, { connection: queueConnection() }));

export async function closeQueue() {
  if (queue) await queue.close();
  queue = undefined;
}

const TZ = "Asia/Kolkata";

// Repeatable schedules. upsertJobScheduler is idempotent, so restarting the
// server never creates duplicate schedules.
const SCHEDULES = [
  { id: "generate-fees", name: "generate-fees", pattern: "5 0 1 * *" }, // 1st of month, 00:05
  { id: "fee-reminders", name: "fee-reminders", pattern: "0 9 * * *" }, // daily 09:00
  { id: "overdue-outpasses", name: "overdue-outpasses", pattern: "*/15 * * * *" }, // every 15 min
  { id: "weekly-summary", name: "weekly-summary", pattern: "0 8 * * 1" }, // Monday 08:00
  { id: "mess-reminder", name: "mess-reminder", pattern: "0 18 * * *" }, // daily 18:00
  { id: "expire-visitors", name: "expire-visitors", pattern: "*/30 * * * *" }, // every 30 min
  { id: "event-reminders", name: "event-reminders", pattern: "0 * * * *" }, // hourly
];

export async function registerSchedules() {
  for (const s of SCHEDULES) {
    await getQueue().upsertJobScheduler(
      s.id,
      { pattern: s.pattern, tz: TZ },
      { name: s.name, opts: { removeOnComplete: 50, removeOnFail: 100 } }
    );
  }
  console.log(`Registered ${SCHEDULES.length} schedules (${TZ})`);
}

/** One-off delivery job (email/SMS). Retried with backoff if the provider is down. */
export function enqueueDelivery(name, data) {
  return getQueue().add(name, data, {
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: 100,
    removeOnFail: 200,
  });
}
