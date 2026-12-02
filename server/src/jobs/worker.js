import { Worker } from "bullmq";
import { queueConnection } from "../config/redis.js";
import { QUEUE_NAME } from "./queue.js";
import {
  generateMonthlyFees,
  sendFeeReminders,
  flagOverdueOutpasses,
  runWeeklySummary,
} from "./handlers.js";

const handlers = {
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
    if (job.name !== "overdue-outpasses" || result?.flagged) {
      console.log(`[job] ${job.name} done`, result ? JSON.stringify(result).slice(0, 120) : "");
    }
  });
  worker.on("failed", (job, err) => console.error(`[job] ${job?.name} failed:`, err.message));
  return worker;
}
