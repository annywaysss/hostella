import { describe, it, expect } from "vitest";
import { api, makeUser } from "./helpers.js";
import { classifyComplaint } from "../src/services/ai.js";

describe("complaint triage (rule-based fallback, no API key)", () => {
  it.each([
    ["Water leaking from ceiling", "", "water", "high"],
    ["Fan making sparks", "short circuit", "electricity", "urgent"],
    ["WiFi not working", "no internet", "wifi", "high"],
    ["Someone stole my laptop", "", "security", "urgent"],
    ["Please paint the wall", "", "other", "medium"],
  ])("%s -> %s / %s", async (title, description, category, priority) => {
    const r = await classifyComplaint(title, description);
    expect(r).toMatchObject({ category, priority, classifiedBy: "rules" });
  });
});

describe("complaints API", () => {
  it("student files a complaint and it is auto-triaged", async () => {
    const s = await makeUser("student");
    const res = await api().post("/api/complaints").set(s.auth).send({ title: "Sparks from the socket", description: "near my bed" });
    expect(res.status).toBe(201);
    expect(res.body.complaint).toMatchObject({ category: "electricity", priority: "urgent" });
  });

  it("urgent complaints notify wardens", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    await api().post("/api/complaints").set(s.auth).send({ title: "Fire in the corridor" });

    const res = await api().get("/api/notifications").set(warden.auth);
    expect(res.body.notifications.some((n) => n.type === "complaint_urgent")).toBe(true);
  });

  it("students only see their own, wardens see everything, urgent first", async () => {
    const warden = await makeUser("warden");
    const a = await makeUser("student");
    const b = await makeUser("student");
    await api().post("/api/complaints").set(a.auth).send({ title: "Please paint the wall" });
    await api().post("/api/complaints").set(b.auth).send({ title: "Short circuit in room" });

    expect((await api().get("/api/complaints").set(a.auth)).body.complaints).toHaveLength(1);
    const all = (await api().get("/api/complaints").set(warden.auth)).body.complaints;
    expect(all).toHaveLength(2);
    expect(all[0].priority).toBe("urgent");
  });

  it("only staff can update, and the student is notified", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const { body } = await api().post("/api/complaints").set(s.auth).send({ title: "Broken chair" });
    const id = body.complaint._id;

    expect((await api().patch(`/api/complaints/${id}`).set(s.auth).send({ status: "resolved" })).status).toBe(403);
    const res = await api().patch(`/api/complaints/${id}`).set(warden.auth).send({ status: "resolved" });
    expect(res.body.complaint.status).toBe("resolved");

    const notes = await api().get("/api/notifications").set(s.auth);
    expect(notes.body.notifications.some((n) => n.type === "complaint_update")).toBe(true);
  });

  it("wardens cannot file complaints and bad input is rejected", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    expect((await api().post("/api/complaints").set(warden.auth).send({ title: "Test complaint" })).status).toBe(403);
    expect((await api().post("/api/complaints").set(s.auth).send({ title: "x" })).status).toBe(400);
  });
});
