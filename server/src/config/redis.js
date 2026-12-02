import Redis from "ioredis";
import { env } from "./env.js";

// General purpose client: cache, rate limiting, notifications
export const redis = new Redis(env.redisUrl);
redis.on("connect", () => console.log("Redis connected"));
redis.on("error", (e) => console.error("Redis error:", e.message));

// BullMQ needs its own connections with maxRetriesPerRequest = null
export const queueConnection = () =>
  new Redis(env.redisUrl, { maxRetriesPerRequest: null });

// Pub/Sub subscribers must be dedicated connections
export const createSubscriber = () => new Redis(env.redisUrl);
