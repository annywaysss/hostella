import { redis } from "../config/redis.js";

/** Read-through cache: return cached JSON, or compute, store with TTL, return. */
export async function getOrSet(key, ttlSeconds, compute) {
  try {
    const hit = await redis.get(key);
    if (hit) return JSON.parse(hit);
  } catch (e) {
    console.error("cache read failed:", e.message);
  }
  const value = await compute();
  try {
    await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch (e) {
    console.error("cache write failed:", e.message);
  }
  return value;
}

/** Delete every key that starts with the prefix (uses SCAN, safe on big keyspaces). */
export async function invalidate(prefix) {
  let cursor = "0";
  do {
    const [next, keys] = await redis.scan(cursor, "MATCH", `${prefix}*`, "COUNT", 100);
    cursor = next;
    if (keys.length) await redis.del(...keys);
  } while (cursor !== "0");
}
