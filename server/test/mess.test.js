import { describe, it, expect } from "vitest";
import { api, makeUser } from "./helpers.js";
import MealOptOut from "../src/models/MealOptOut.js";
import { istDate, addDays, mealStart, withinVisitorHours } from "../src/utils/time.js";
import { sendMessReminder } from "../src/jobs/handlers.js";

const future = () => addDays(istDate(), 3);
const past = () => addDays(istDate(), -1);

describe("mess menu", () => {
  it("staff set a menu, everyone can read it, blanks are filled in", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const date = future();

    expect((await api().put(`/api/mess/menu/${date}`).set(s.auth).send({ lunch: ["Dal"] })).status).toBe(403);
    const put = await api().put(`/api/mess/menu/${date}`).set(warden.auth).send({ lunch: ["Dal", "Rice"], dinner: ["Roti"] });
    expect(put.status).toBe(200);

    const res = await api().get(`/api/mess/menu?from=${date}&days=2`).set(s.auth);
    expect(res.body.menu).toHaveLength(2);
    expect(res.body.menu[0]).toMatchObject({ date, lunch: ["Dal", "Rice"], dinner: ["Roti"], breakfast: [] });
    expect(res.body.menu[1].lunch).toEqual([]);
  });

  it("serves a fresh menu after an edit (cache invalidated)", async () => {
    const warden = await makeUser("warden");
    const date = future();
    await api().put(`/api/mess/menu/${date}`).set(warden.auth).send({ lunch: ["Dal"] });
    await api().get(`/api/mess/menu?from=${date}&days=1`).set(warden.auth); // fills the cache
    await api().put(`/api/mess/menu/${date}`).set(warden.auth).send({ lunch: ["Paneer"] });
    const res = await api().get(`/api/mess/menu?from=${date}&days=1`).set(warden.auth);
    expect(res.body.menu[0].lunch).toEqual(["Paneer"]);
  });

  it("rejects bad dates", async () => {
    const warden = await makeUser("warden");
    expect((await api().put("/api/mess/menu/tomorrow").set(warden.auth).send({})).status).toBe(400);
  });
});

describe("meal opt-outs", () => {
  it("lets a student skip a meal and undo it before the cutoff", async () => {
    const s = await makeUser("student");
    const date = future();

    expect((await api().post("/api/mess/optouts").set(s.auth).send({ date, meal: "dinner" })).status).toBe(201);
    expect((await api().post("/api/mess/optouts").set(s.auth).send({ date, meal: "dinner" })).status).toBe(409);

    const mine = await api().get("/api/mess/optouts").set(s.auth);
    expect(mine.body.optOuts).toHaveLength(1);

    expect((await api().delete(`/api/mess/optouts/${date}/dinner`).set(s.auth)).status).toBe(200);
    expect((await api().delete(`/api/mess/optouts/${date}/dinner`).set(s.auth)).status).toBe(404);
  });

  it("refuses changes after the cutoff", async () => {
    const s = await makeUser("student");
    const res = await api().post("/api/mess/optouts").set(s.auth).send({ date: past(), meal: "lunch" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/too late/i);
    expect(await MealOptOut.countDocuments()).toBe(0);
  });

  it("validates meal names and only students can skip meals", async () => {
    const s = await makeUser("student");
    const w = await makeUser("warden");
    expect((await api().post("/api/mess/optouts").set(s.auth).send({ date: future(), meal: "brunch" })).status).toBe(400);
    expect((await api().post("/api/mess/optouts").set(w.auth).send({ date: future(), meal: "lunch" })).status).toBe(403);
  });

  it("gives the kitchen a headcount that updates as students opt out", async () => {
    const warden = await makeUser("warden");
    const a = await makeUser("student");
    await makeUser("student");
    await makeUser("student");
    const date = future();

    const before = await api().get(`/api/mess/counts?date=${date}`).set(warden.auth);
    expect(before.body.counts.totalStudents).toBe(3);
    expect(before.body.counts.meals.find((m) => m.meal === "dinner").expected).toBe(3);

    await api().post("/api/mess/optouts").set(a.auth).send({ date, meal: "dinner" });
    const after = await api().get(`/api/mess/counts?date=${date}`).set(warden.auth);
    expect(after.body.counts.meals.find((m) => m.meal === "dinner")).toMatchObject({ skipped: 1, expected: 2 });
    expect(after.body.counts.meals.find((m) => m.meal === "lunch").expected).toBe(3);
  });

  it("headcount is staff only", async () => {
    const s = await makeUser("student");
    expect((await api().get("/api/mess/counts").set(s.auth)).status).toBe(403);
  });
});

describe("mess reminder job", () => {
  it("notifies every student with tomorrow's menu, skips when there is none", async () => {
    const warden = await makeUser("warden");
    const a = await makeUser("student");
    await makeUser("student");

    expect(await sendMessReminder()).toEqual({ skipped: "no menu for tomorrow" });

    await api().put(`/api/mess/menu/${addDays(istDate(), 1)}`).set(warden.auth).send({ lunch: ["Rajma"] });
    expect(await sendMessReminder()).toEqual({ notified: 2 });

    const notes = await api().get("/api/notifications").set(a.auth);
    expect(notes.body.notifications[0].message).toMatch(/Rajma/);
  });
});

describe("time helpers", () => {
  it("computes meal start in IST and visitor hours", () => {
    expect(mealStart("2026-12-05", "lunch").toISOString()).toBe("2026-12-05T07:00:00.000Z"); // 12:30 IST
    expect(withinVisitorHours(new Date("2026-12-05T11:30:00Z"))).toBe(true); // 17:00 IST
    expect(withinVisitorHours(new Date("2026-12-05T13:30:00Z"))).toBe(false); // 19:00 IST
    expect(withinVisitorHours(new Date("2026-12-05T10:29:00Z"))).toBe(false); // 15:59 IST
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
