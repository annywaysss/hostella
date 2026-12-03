import { beforeAll, afterAll, beforeEach, vi } from "vitest";
import mongoose from "mongoose";
import { connectDB } from "../src/config/db.js";
import { redis } from "../src/config/redis.js";
import { closeQueue } from "../src/jobs/queue.js";

// Quiet the app's normal logging so test output stays readable
vi.spyOn(console, "log").mockImplementation(() => {});
vi.spyOn(console, "warn").mockImplementation(() => {});

beforeAll(async () => {
  // Safety rails: we drop the DB and flush Redis, so refuse to run against anything that isn't a test target
  const dbName = new URL(process.env.MONGO_URI).pathname.replace("/", "");
  if (!dbName.endsWith("_test")) throw new Error(`Refusing to run tests on database "${dbName}"`);
  const redisDb = new URL(process.env.REDIS_URL).pathname;
  if (redisDb === "/" || redisDb === "" || redisDb === "/0") {
    throw new Error("Refusing to flush Redis db 0. Use a different db number (e.g. /1) for tests");
  }
  await connectDB();
  // Start from a truly empty DB once, then make sure every model's indexes exist
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});

// Clean slate for every test. Emptying collections is much faster than dropping the DB
// and keeps the unique indexes the tests rely on.
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  await redis.flushdb();
});

afterAll(async () => {
  await closeQueue();
  await mongoose.disconnect();
  redis.disconnect();
});
