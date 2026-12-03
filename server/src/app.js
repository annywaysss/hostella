import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import authRoutes from "./routes/auth.js";
import roomRoutes from "./routes/rooms.js";
import complaintRoutes from "./routes/complaints.js";
import outpassRoutes from "./routes/outpass.js";
import feeRoutes from "./routes/fees.js";
import dashboardRoutes from "./routes/dashboard.js";
import assistantRoutes from "./routes/assistant.js";
import notificationRoutes from "./routes/notifications.js";
import { paymentsRouter, webhookRouter } from "./routes/payments.js";
import messRoutes from "./routes/mess.js";
import visitorRoutes from "./routes/visitors.js";
import eventRoutes from "./routes/events.js";

export const app = express();

app.use(helmet());
app.use(cors({ origin: env.clientOrigin }));
app.use(morgan("dev"));

// Razorpay webhook needs the raw body for signature checks, so it goes BEFORE express.json()
app.use("/api/payments", webhookRouter);
app.use(express.json({ limit: "100kb" }));

app.get("/api/health", (req, res) => res.json({ ok: true }));

// Uploaded event photos. File names are random UUIDs; only real images are ever written (see services/uploads.js)
app.use(
  "/uploads",
  express.static(env.uploadDir, {
    index: false,
    dotfiles: "deny",
    maxAge: "7d",
    setHeaders: (res) => res.setHeader("Cross-Origin-Resource-Policy", "cross-origin"),
  })
);

app.use("/api/auth", authRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/complaints", complaintRoutes);
app.use("/api/outpasses", outpassRoutes);
app.use("/api/fees", feeRoutes);
app.use("/api/payments", paymentsRouter);
app.use("/api/mess", messRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/visitors", visitorRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/assistant", assistantRoutes);
app.use("/api/notifications", notificationRoutes);

app.use((req, res) => res.status(404).json({ error: "Not found" }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (err.name === "CastError") return res.status(400).json({ error: "Invalid id" });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  res.status(500).json({ error: "Something went wrong" });
});
