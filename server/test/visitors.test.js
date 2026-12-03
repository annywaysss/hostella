import { describe, it, expect } from "vitest";
import { api, makeUser } from "./helpers.js";
import Visitor from "../src/models/Visitor.js";
import { redis } from "../src/config/redis.js";
import { istDate, addDays } from "../src/utils/time.js";
import { expireVisitors } from "../src/jobs/handlers.js";

// 5:00 PM IST tomorrow: inside the 4-7 PM visiting window and in the future
const arrival = () => new Date(`${addDays(istDate(), 1)}T17:00:00+05:30`).toISOString();
const visitorBody = (over = {}) => ({ name: "Mom", phone: "9811111111", purpose: "Visit", expectedAt: arrival(), ...over });

async function register(student) {
  const res = await api().post("/api/visitors").set(student.auth).send(visitorBody());
  return { id: res.body.visitor?._id, otp: res.body.otp, res };
}

describe("visitor pre-registration", () => {
  it("issues a 6-digit OTP and never stores it in plain text", async () => {
    const s = await makeUser("student");
    const { id, otp, res } = await register(s);
    expect(res.status).toBe(201);
    expect(otp).toMatch(/^\d{6}$/);

    const stored = await redis.get(`visitor:otp:${id}`);
    expect(stored).toBeTruthy();
    expect(stored).not.toContain(otp);
    expect(await redis.ttl(`visitor:otp:${id}`)).toBeGreaterThan(0); // expires on its own

    // can't be read back later
    const list = await api().get("/api/visitors").set(s.auth);
    expect(JSON.stringify(list.body)).not.toContain(otp);
  });

  it("enforces visiting hours, future times and the pending limit", async () => {
    const s = await makeUser("student");
    const morning = new Date(`${addDays(istDate(), 1)}T10:00:00+05:30`).toISOString();
    const pastTime = new Date(Date.now() - 3600e3).toISOString();

    expect((await api().post("/api/visitors").set(s.auth).send(visitorBody({ expectedAt: morning }))).status).toBe(400);
    expect((await api().post("/api/visitors").set(s.auth).send(visitorBody({ expectedAt: pastTime }))).status).toBe(400);

    for (let i = 0; i < 3; i++) expect((await register(s)).res.status).toBe(201);
    expect((await register(s)).res.status).toBe(409);
  });

  it("only students register visitors", async () => {
    const w = await makeUser("warden");
    expect((await api().post("/api/visitors").set(w.auth).send(visitorBody())).status).toBe(403);
  });
});

describe("gate check-in with OTP", () => {
  it("checks a visitor in with the right OTP, notifies the student, and the OTP is single-use", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const { id, otp } = await register(s);

    const ok = await api().post(`/api/visitors/${id}/check-in`).set(warden.auth).send({ otp });
    expect(ok.status).toBe(200);
    expect(ok.body.visitor.status).toBe("checked_in");
    expect(await redis.get(`visitor:otp:${id}`)).toBeNull();

    const again = await api().post(`/api/visitors/${id}/check-in`).set(warden.auth).send({ otp });
    expect(again.status).toBe(404);

    const notes = await api().get("/api/notifications").set(s.auth);
    expect(notes.body.notifications.some((n) => n.type === "visitor_arrived")).toBe(true);

    const out = await api().patch(`/api/visitors/${id}/check-out`).set(warden.auth);
    expect(out.body.visitor.status).toBe("checked_out");
  });

  it("rejects a wrong OTP and counts attempts", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const { id, otp } = await register(s);
    const wrong = otp === "123456" ? "654321" : "123456";

    const res = await api().post(`/api/visitors/${id}/check-in`).set(warden.auth).send({ otp: wrong });
    expect(res.status).toBe(401);
    expect(res.body.attemptsLeft).toBe(4);
  });

  it("locks after 5 wrong tries, even for the correct OTP", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const { id, otp } = await register(s);
    const wrong = otp === "123456" ? "654321" : "123456";

    for (let i = 0; i < 5; i++) await api().post(`/api/visitors/${id}/check-in`).set(warden.auth).send({ otp: wrong });
    const locked = await api().post(`/api/visitors/${id}/check-in`).set(warden.auth).send({ otp });
    expect(locked.status).toBe(429);
    expect((await Visitor.findById(id)).status).toBe("pending");
  });

  it("reports an expired OTP (Redis TTL gone)", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const { id, otp } = await register(s);
    await redis.del(`visitor:otp:${id}`); // what the TTL does on its own

    const res = await api().post(`/api/visitors/${id}/check-in`).set(warden.auth).send({ otp });
    expect(res.status).toBe(410);
  });

  it("regenerating gives a new code and kills the old one", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const { id, otp: oldOtp } = await register(s);

    const regen = await api().post(`/api/visitors/${id}/otp`).set(s.auth);
    expect(regen.status).toBe(200);
    const newOtp = regen.body.otp;

    if (newOtp !== oldOtp) {
      expect((await api().post(`/api/visitors/${id}/check-in`).set(warden.auth).send({ otp: oldOtp })).status).toBe(401);
    }
    expect((await api().post(`/api/visitors/${id}/check-in`).set(warden.auth).send({ otp: newOtp })).status).toBe(200);
  });

  it("students cannot check visitors in, and the OTP must be 6 digits", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const { id, otp } = await register(s);
    expect((await api().post(`/api/visitors/${id}/check-in`).set(s.auth).send({ otp })).status).toBe(403);
    expect((await api().post(`/api/visitors/${id}/check-in`).set(warden.auth).send({ otp: "12ab" })).status).toBe(400);
  });

  it("cancelling removes the OTP", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const { id, otp } = await register(s);

    expect((await api().delete(`/api/visitors/${id}`).set(s.auth)).status).toBe(200);
    expect(await redis.get(`visitor:otp:${id}`)).toBeNull();
    expect((await api().post(`/api/visitors/${id}/check-in`).set(warden.auth).send({ otp })).status).toBe(404);
  });
});

describe("expire-visitors job", () => {
  it("expires pending visitors well past their arrival time", async () => {
    const s = await makeUser("student");
    await Visitor.create({ student: s.user._id, name: "Old", phone: "9800000000", expectedAt: new Date(Date.now() - 5 * 3600e3) });
    await Visitor.create({ student: s.user._id, name: "Soon", phone: "9800000001", expectedAt: new Date(Date.now() + 3600e3) });

    expect(await expireVisitors()).toEqual({ expired: 1 });
    expect(await Visitor.countDocuments({ status: "expired" })).toBe(1);
  });
});
