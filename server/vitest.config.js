import os from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.js"],
    setupFiles: ["test/setup.js"],
    // All files share one Mongo + Redis, so run them one at a time
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
    // Set BEFORE any app code loads. Uses a separate DB / Redis db so dev data is never touched.
    env: {
      MONGO_URI: process.env.TEST_MONGO_URI || "mongodb://localhost:27017/hostel_test",
      REDIS_URL: process.env.TEST_REDIS_URL || "redis://localhost:6379/1",
      JWT_SECRET: "test-secret",
      ANTHROPIC_API_KEY: "",
      SMTP_HOST: "",
      TWILIO_ACCOUNT_SID: "",
      TWILIO_AUTH_TOKEN: "",
      TWILIO_FROM: "",
      RAZORPAY_KEY_ID: "rzp_test_abc",
      RAZORPAY_KEY_SECRET: "secret_abc",
      RAZORPAY_WEBHOOK_SECRET: "whsec_test",
      MEAL_CUTOFF_HOURS: "3",
      // Uploaded test photos go to a temp folder, never into the project
      UPLOAD_DIR: path.join(os.tmpdir(), "hostella-test-uploads"),
      MAX_UPLOAD_MB: "5",
      MONTHLY_FEE: "6500",
      NODE_ENV: "test",
    },
  },
});
