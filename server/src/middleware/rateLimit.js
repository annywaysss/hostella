import { redis } from "../config/redis.js";

/**
 * Fixed-window rate limiter backed by Redis.
 * keyFn picks who is being limited (IP, user id, ...).
 */
export function rateLimit({ name, limit, windowSeconds, keyFn }) {
  return async (req, res, next) => {
    try {
      const id = keyFn ? keyFn(req) : req.ip;
      const key = `rl:${name}:${id}`;
      const count = await redis.incr(key);
      if (count === 1) await redis.expire(key, windowSeconds);

      res.setHeader("X-RateLimit-Limit", limit);
      res.setHeader("X-RateLimit-Remaining", Math.max(0, limit - count));

      if (count > limit) {
        const ttl = await redis.ttl(key);
        res.setHeader("Retry-After", Math.max(ttl, 1));
        return res.status(429).json({ error: "Too many requests, slow down" });
      }
      next();
    } catch (e) {
      // If Redis is down, don't take the API down with it
      console.error("rate limiter error:", e.message);
      next();
    }
  };
}
