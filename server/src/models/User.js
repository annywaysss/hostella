import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["student", "warden", "admin"], default: "student" },
    rollNo: { type: String, trim: true },
    phone: { type: String, trim: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", default: null },
    // Which external channels this person wants (in-app is always on)
    prefs: {
      email: { type: Boolean, default: true },
      sms: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

userSchema.methods.toSafe = function () {
  const { passwordHash, __v, ...rest } = this.toObject();
  return rest;
};

export default mongoose.model("User", userSchema);
