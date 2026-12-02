import mongoose from "mongoose";

export const CATEGORIES = [
  "water",
  "electricity",
  "wifi",
  "cleaning",
  "furniture",
  "mess",
  "security",
  "other",
];
export const PRIORITIES = ["low", "medium", "high", "urgent"];

const complaintSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    category: { type: String, enum: CATEGORIES, default: "other" },
    priority: { type: String, enum: PRIORITIES, default: "medium" },
    status: {
      type: String,
      enum: ["open", "assigned", "in_progress", "resolved"],
      default: "open",
    },
    assignedTo: { type: String, default: "" },
    aiSummary: { type: String, default: "" },
    classifiedBy: { type: String, enum: ["ai", "rules", "manual"], default: "rules" },
    resolvedAt: Date,
  },
  { timestamps: true }
);

complaintSchema.index({ status: 1, priority: 1 });

export default mongoose.model("Complaint", complaintSchema);
