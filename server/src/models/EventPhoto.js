import mongoose from "mongoose";

const eventPhotoSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true, index: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    file: { type: String, required: true }, // stored file name (random), never the user's original name
    caption: { type: String, default: "", maxlength: 200 },
    size: Number,
  },
  { timestamps: true }
);

export default mongoose.model("EventPhoto", eventPhotoSchema);
