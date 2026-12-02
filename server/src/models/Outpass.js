import mongoose from "mongoose";

const outpassSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, required: true },
    destination: { type: String, required: true },
    outTime: { type: Date, required: true },
    expectedReturn: { type: Date, required: true },
    actualReturn: Date,
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "out", "returned", "overdue"],
      default: "pending",
    },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decisionNote: { type: String, default: "" },
    overdueNotified: { type: Boolean, default: false },
  },
  { timestamps: true }
);

outpassSchema.index({ status: 1, expectedReturn: 1 });

export default mongoose.model("Outpass", outpassSchema);
