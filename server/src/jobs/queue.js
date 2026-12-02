import { Queue } from "bullmq";
import { queueConnection } from "../config/redis.js";

export const QUEUE_NAME = "hostel-jobs";
export const queue = new Queue(QUEUE_NAME, { connection: queueConnection() });

const TZ = "Asia/Kolkata";

// Repeatable schedules. upsertJobScheduler is idempotent, so restarting the
// server never creates duplicate schedules.
const SCHEDULES = [
  { id: "generate-fees", name: "generate-fees", pattern: "5 0 1 * *" }, // 1st of month, 00:05
  { id: "fee-reminders", name: "fee-reminders", pattern: "0 9 * * *" }, // daily 09:00
  { id: "overdue-outpasses", name: "overdue-outpasses", pattern: "*/15 * * * *" }, // every 15 min
  { id: "weekly-summary", name: "weekly-summary", pattern: "0 8 * * 1" }, // Monday 08:00
];

export async function registerSchedules() {
  for (const s of SCHEDULES) {
    await queue.upsertJobScheduler(
      s.id,
      { pattern: s.pattern, tz: TZ },
      { name: s.name, opts: { removeOnComplete: 50, removeOnFail: 100 } }
    );
  }
  console.log(`Registered ${SCHEDULES.length} schedules (${TZ})`);
}
