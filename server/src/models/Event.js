import mongoose from "mongoose";

export const EVENT_KINDS = ["party", "festival", "cultural", "sports", "movie", "meeting", "other"];

const eventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: "", maxlength: 2000 },
    kind: { type: String, enum: EVENT_KINDS, default: "party" },
    location: { type: String, default: "Common room", trim: true, maxlength: 120 },
    startsAt: { type: Date, required: true },
    endsAt: Date,
    capacity: { type: Number, min: 1 }, // optional; unlimited when not set
    attendees: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reminderSent: { type: Boolean, default: false },
  },
  { timestamps: true }
);

eventSchema.index({ startsAt: -1 });

export default mongoose.model("Event", eventSchema);
