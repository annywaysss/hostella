import { describe, it, expect } from "vitest";
import { api, makeUser } from "./helpers.js";
import User from "../src/models/User.js";

describe("auth", () => {
  it("registers a student and hashes the password", async () => {
    const res = await api().post("/api/auth/register").send({ name: "Asha", email: "asha@test.dev", password: "secret12" });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.passwordHash).toBeUndefined();

    const stored = await User.findOne({ email: "asha@test.dev" });
    expect(stored.passwordHash).not.toBe("secret12");
  });

  it("always creates students, even if a role is sent", async () => {
    const res = await api()
      .post("/api/auth/register")
      .send({ name: "Sneaky", email: "s@test.dev", password: "secret12", role: "admin" });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe("student");
  });

  it("rejects duplicate emails and bad input", async () => {
    const body = { name: "Asha", email: "asha@test.dev", password: "secret12" };
    await api().post("/api/auth/register").send(body);
    expect((await api().post("/api/auth/register").send(body)).status).toBe(409);
    expect((await api().post("/api/auth/register").send({ ...body, email: "nope" })).status).toBe(400);
  });

  it("logs in, rejects wrong passwords", async () => {
    await api().post("/api/auth/register").send({ name: "Asha", email: "asha@test.dev", password: "secret12" });
    const ok = await api().post("/api/auth/login").send({ email: "asha@test.dev", password: "secret12" });
    expect(ok.status).toBe(200);
    const bad = await api().post("/api/auth/login").send({ email: "asha@test.dev", password: "wrongpass" });
    expect(bad.status).toBe(401);
  });

  it("protects routes and exposes /me", async () => {
    expect((await api().get("/api/auth/me")).status).toBe(401);
    const { auth, user } = await makeUser("student");
    const res = await api().get("/api/auth/me").set(auth);
    expect(res.body.user.email).toBe(user.email);
  });

  it("revokes a token on logout", async () => {
    const { auth } = await makeUser("student");
    expect((await api().post("/api/auth/logout").set(auth)).status).toBe(200);
    expect((await api().get("/api/auth/me").set(auth)).status).toBe(401);
  });

  it("rate limits login attempts", async () => {
    let limited = false;
    for (let i = 0; i < 12; i++) {
      const r = await api().post("/api/auth/login").send({ email: "x@test.dev", password: "wrongpass" });
      if (r.status === 429) limited = true;
    }
    expect(limited).toBe(true);
  });

  it("updates notification preferences", async () => {
    const { auth } = await makeUser("student");
    const res = await api().patch("/api/auth/me/prefs").set(auth).send({ sms: true, email: false, phone: "9000000001" });
    expect(res.status).toBe(200);
    expect(res.body.user.prefs).toMatchObject({ sms: true, email: false });
    expect(res.body.user.phone).toBe("9000000001");
  });
});
