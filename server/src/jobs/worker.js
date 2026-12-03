import { Worker } from "bullmq";
import { queueConnection } from "../config/redis.js";
import { QUEUE_NAME } from "./queue.js";
import {
  generateMonthlyFees,
  sendFeeReminders,
  flagOverdueOutpasses,
  runWeeklySummary,
  deliverNotification,
  sendRawSms,
  sendMessReminder,
  expireVisitors,
  sendEventReminders,
} from "./handlers.js";

const handlers = {
  "deliver-notification": deliverNotification,
  "send-sms": sendRawSms,
  "mess-reminder": sendMessReminder,
  "expire-visitors": expireVisitors,
  "event-reminders": sendEventReminders,
  "generate-fees": () => generateMonthlyFees(),
  "fee-reminders": sendFeeReminders,
  "overdue-outpasses": flagOverdueOutpasses,
  "weekly-summary": runWeeklySummary,
};

export function startWorker() {
  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      const fn = handlers[job.name];
      if (!fn) throw new Error(`No handler for job "${job.name}"`);
      return fn(job.data);
    },
    { connection: queueConnection(), concurrency: 2 }
  );

  worker.on("completed", (job, result) => {
    const quiet = ["overdue-outpasses", "expire-visitors", "deliver-notification", "send-sms"];
    if (!quiet.includes(job.name) || result?.flagged || result?.expired) {
      console.log(`[job] ${job.name} done`, result ? JSON.stringify(result).slice(0, 120) : "");
    }
  });
  worker.on("failed", (job, err) => console.error(`[job] ${job?.name} failed:`, err.message));
  return worker;
}
