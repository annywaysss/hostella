import mongoose from "mongoose";

const feeSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    month: { type: String, required: true }, // "YYYY-MM"
    amount: { type: Number, required: true },
    dueDate: { type: Date, required: true },
    status: { type: String, enum: ["pending", "paid", "overdue"], default: "pending" },
    paidAt: Date,
    lastReminderAt: Date,
    paymentMethod: { type: String, enum: ["cash", "razorpay"] },
    razorpayOrderId: String,
    razorpayPaymentId: String,
  },
  { timestamps: true }
);

// One fee record per student per month
feeSchema.index({ student: 1, month: 1 }, { unique: true });

export default mongoose.model("Fee", feeSchema);
