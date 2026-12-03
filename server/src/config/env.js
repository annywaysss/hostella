import "dotenv/config";
import { fileURLToPath } from "node:url";

const required = ["MONGO_URI", "REDIS_URL", "JWT_SECRET"];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`Missing required env var: ${key} (copy .env.example to .env)`);
    process.exit(1);
  }
}

export const env = {
  port: Number(process.env.PORT) || 5000,
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  mongoUri: process.env.MONGO_URI,
  redisUrl: process.env.REDIS_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",
  aiModel: process.env.AI_MODEL || "claude-haiku-5-5",
  monthlyFee: Number(process.env.MONTHLY_FEE) || 6500,
  feeDueDay: Number(process.env.FEE_DUE_DAY) || 10,

  // Razorpay (optional). Test-mode keys start with rzp_test_
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || "",
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || "",
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",

  // Email via SMTP (optional)
  smtpHost: process.env.SMTP_HOST || "",
  smtpPort: Number(process.env.SMTP_PORT) || 587,
  smtpUser: process.env.SMTP_USER || "",
  smtpPass: process.env.SMTP_PASS || "",
  mailFrom: process.env.MAIL_FROM || "Hostel Manager <no-reply@hostel.local>",

  // SMS via Twilio (optional)
  twilioSid: process.env.TWILIO_ACCOUNT_SID || "",
  twilioToken: process.env.TWILIO_AUTH_TOKEN || "",
  twilioFrom: process.env.TWILIO_FROM || "",
  defaultCountryCode: process.env.DEFAULT_COUNTRY_CODE || "+91",

  // Uploaded event photos live here (gitignored). Override with UPLOAD_DIR.
  uploadDir: process.env.UPLOAD_DIR || fileURLToPath(new URL("../../uploads", import.meta.url)),
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB) || 5,

  // Mess: students can skip a meal until this many hours before it starts
  mealCutoffHours: Number(process.env.MEAL_CUTOFF_HOURS) || 3,
};
