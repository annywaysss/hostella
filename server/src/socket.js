import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { env } from "./config/env.js";
import { redis, createSubscriber } from "./config/redis.js";
import { NOTIFY_CHANNEL } from "./services/notify.js";

/**
 * Live notifications: anything published to the Redis channel is forwarded to
 * the right user's socket room. Because it goes through Redis pub/sub, this
 * still works if you run several API instances.
 */
export function attachSocket(httpServer) {
  const io = new Server(httpServer, { cors: { origin: env.clientOrigin } });

  io.use(async (socket, next) => {
    try {
      const payload = jwt.verify(socket.handshake.auth?.token, env.jwtSecret);
      if (await redis.get(`revoked:${payload.jti}`)) return next(new Error("revoked"));
      socket.data.userId = payload.sub;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => socket.join(`user:${socket.data.userId}`));

  const sub = createSubscriber();
  sub.subscribe(NOTIFY_CHANNEL);
  sub.on("message", (_channel, message) => {
    try {
      const note = JSON.parse(message);
      io.to(`user:${note.userId}`).emit("notification", note);
    } catch (e) {
      console.error("bad notification payload:", e.message);
    }
  });

  return io;
}
