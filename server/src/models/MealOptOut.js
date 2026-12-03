import mongoose from "mongoose";
import { MEAL_NAMES } from "../utils/time.js";

const mealOptOutSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: String, required: true },
    meal: { type: String, enum: MEAL_NAMES, required: true },
  },
  { timestamps: true }
);

// A student can skip a given meal only once
mealOptOutSchema.index({ student: 1, date: 1, meal: 1 }, { unique: true });
mealOptOutSchema.index({ date: 1, meal: 1 });

export default mongoose.model("MealOptOut", mealOptOutSchema);
