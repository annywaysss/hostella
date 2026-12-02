import mongoose from "mongoose";

const roomSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true, trim: true },
    floor: { type: Number, default: 0 },
    capacity: { type: Number, required: true, min: 1, default: 2 },
    type: { type: String, enum: ["single", "double", "triple"], default: "double" },
    occupants: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true, toJSON: { virtuals: true } }
);

roomSchema.virtual("available").get(function () {
  return this.capacity - this.occupants.length;
});

export default mongoose.model("Room", roomSchema);
