import mongoose from "mongoose";

const visitorSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    purpose: { type: String, default: "" },
    expectedAt: { type: Date, required: true },
    status: {
      type: String,
      enum: ["pending", "checked_in", "checked_out", "cancelled", "expired"],
      default: "pending",
    },
    checkInAt: Date,
    checkOutAt: Date,
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

visitorSchema.index({ status: 1, expectedAt: 1 });

// NOTE: the OTP is deliberately NOT stored here. Only a hash lives in Redis, with a TTL.
export default mongoose.model("Visitor", visitorSchema);
