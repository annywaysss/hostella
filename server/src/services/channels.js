import nodemailer from "nodemailer";
import { env } from "../config/env.js";

export const emailEnabled = () => Boolean(env.smtpHost);
export const smsEnabled = () => Boolean(env.twilioSid && env.twilioToken && env.twilioFrom);

let transporter;
const getTransporter = () =>
  (transporter ??= nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpPort === 465,
    auth: env.smtpUser ? { user: env.smtpUser, pass: env.smtpPass } : undefined,
  }));

export async function sendEmail({ to, subject, text }) {
  await getTransporter().sendMail({ from: env.mailFrom, to, subject, text });
}

/** "98765 43210" -> "+919876543210". Numbers already starting with + are kept. */
export function normalizePhone(raw) {
  const cleaned = String(raw || "").replace(/[\s()-]/g, "");
  if (!cleaned) return null;
  if (cleaned.startsWith("+")) return cleaned;
  return `${env.defaultCountryCode}${cleaned.replace(/^0+/, "")}`;
}

/** Send an SMS through Twilio's REST API (no SDK needed). */
export async function sendSms({ to, text }) {
  const number = normalizePhone(to);
  if (!number) throw new Error("No phone number");

  const auth = Buffer.from(`${env.twilioSid}:${env.twilioToken}`).toString("base64");
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${env.twilioSid}/Messages.json`,
    {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ To: number, From: env.twilioFrom, Body: text.slice(0, 320) }),
    }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || `Twilio error ${res.status}`);
  }
}
