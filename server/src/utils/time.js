// The hostel runs on Indian time, so "today", meal times and visitor hours are all IST.
const IST_OFFSET_MS = 5.5 * 3600 * 1000;

export const MEALS = {
  breakfast: "07:30",
  lunch: "12:30",
  snacks: "17:00",
  dinner: "19:30",
};
export const MEAL_NAMES = Object.keys(MEALS);

/** "YYYY-MM-DD" for the given instant, as seen in IST. */
export const istDate = (d = new Date()) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The instant a meal starts on a given IST date. */
export const mealStart = (dateStr, meal) => new Date(`${dateStr}T${MEALS[meal]}:00+05:30`);

/** Hostel rule: visitors are allowed 4:00 PM - 7:00 PM (IST). */
export function withinVisitorHours(date) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const hour = ist.getUTCHours() + ist.getUTCMinutes() / 60;
  return hour >= 16 && hour < 19;
}
