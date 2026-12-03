import { describe, it, expect } from "vitest";
import { api, makeUser } from "./helpers.js";
import Outpass from "../src/models/Outpass.js";
import { flagOverdueOutpasses } from "../src/jobs/handlers.js";

const hours = (n) => new Date(Date.now() + n * 3600e3).toISOString();
const body = (over = {}) => ({
  reason: "Family function",
  destination: "Home",
  outTime: hours(1),
  expectedReturn: hours(8),
  ...over,
});

describe("outpass", () => {
  it("runs the full lifecycle: request -> approve -> left -> returned", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");

    const created = await api().post("/api/outpasses").set(s.auth).send(body());
    expect(created.status).toBe(201);
    const id = created.body.outpass._id;

    const notes = await api().get("/api/notifications").set(warden.auth);
    expect(notes.body.notifications.some((n) => n.type === "outpass_request")).toBe(true);

    expect((await api().patch(`/api/outpasses/${id}/decision`).set(warden.auth).send({ decision: "approved" })).body.outpass.status).toBe("approved");
    expect((await api().patch(`/api/outpasses/${id}/out`).set(warden.auth)).body.outpass.status).toBe("out");
    const done = await api().patch(`/api/outpasses/${id}/return`).set(warden.auth);
    expect(done.body.outpass.status).toBe("returned");
    expect(done.body.outpass.actualReturn).toBeTruthy();
  });

  it("allows one active request at a time", async () => {
    const s = await makeUser("student");
    expect((await api().post("/api/outpasses").set(s.auth).send(body())).status).toBe(201);
    expect((await api().post("/api/outpasses").set(s.auth).send(body())).status).toBe(409);
  });

  it("rejects return before departure", async () => {
    const s = await makeUser("student");
    const res = await api().post("/api/outpasses").set(s.auth).send(body({ outTime: hours(5), expectedReturn: hours(2) }));
    expect(res.status).toBe(400);
  });

  it("a request can only be decided once, and only by staff", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const { body: b } = await api().post("/api/outpasses").set(s.auth).send(body());
    const id = b.outpass._id;

    expect((await api().patch(`/api/outpasses/${id}/decision`).set(s.auth).send({ decision: "approved" })).status).toBe(403);
    expect((await api().patch(`/api/outpasses/${id}/decision`).set(warden.auth).send({ decision: "rejected", note: "exams" })).status).toBe(200);
    expect((await api().patch(`/api/outpasses/${id}/decision`).set(warden.auth).send({ decision: "approved" })).status).toBe(409);
  });

  it("overdue job flags late students once and notifies student + warden", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const op = await Outpass.create({
      student: s.user._id,
      reason: "Trip",
      destination: "City",
      outTime: new Date(Date.now() - 6 * 3600e3),
      expectedReturn: new Date(Date.now() - 1 * 3600e3),
      status: "out",
    });

    expect(await flagOverdueOutpasses()).toEqual({ flagged: 1 });
    expect((await Outpass.findById(op.id)).status).toBe("overdue");
    expect(await flagOverdueOutpasses()).toEqual({ flagged: 0 }); // no repeat alerts

    const w = await api().get("/api/notifications").set(warden.auth);
    expect(w.body.notifications.filter((n) => n.type === "outpass_overdue")).toHaveLength(1);
    const st = await api().get("/api/notifications").set(s.auth);
    expect(st.body.notifications.some((n) => n.type === "outpass_overdue")).toBe(true);
  });
});
