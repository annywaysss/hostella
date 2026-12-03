import mongoose from "mongoose";

const list = { type: [String], default: [] };

const messMenuSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // IST date
    breakfast: list,
    lunch: list,
    snacks: list,
    dinner: list,
  },
  { timestamps: true }
);

export default mongoose.model("MessMenu", messMenuSchema);
