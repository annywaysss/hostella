import http from "node:http";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { app } from "./app.js";
import { attachSocket } from "./socket.js";
import { registerSchedules } from "./jobs/queue.js";
import { startWorker } from "./jobs/worker.js";

async function main() {
  await connectDB();

  const server = http.createServer(app);
  attachSocket(server);

  await registerSchedules();
  const worker = startWorker();

  server.listen(env.port, () => console.log(`API listening on http://localhost:${env.port}`));

  const shutdown = async () => {
    console.log("Shutting down...");
    await worker.close();
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});
