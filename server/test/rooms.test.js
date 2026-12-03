import { describe, it, expect } from "vitest";
import { api, makeUser, makeRoom } from "./helpers.js";
import Room from "../src/models/Room.js";

describe("rooms", () => {
  it("only staff can create rooms", async () => {
    const student = await makeUser("student");
    const warden = await makeUser("warden");
    expect((await api().post("/api/rooms").set(student.auth).send({ number: "101" })).status).toBe(403);
    expect((await api().post("/api/rooms").set(warden.auth).send({ number: "101", capacity: 2 })).status).toBe(201);
    expect((await api().post("/api/rooms").set(warden.auth).send({ number: "101" })).status).toBe(409);
  });

  it("allots beds until the room is full", async () => {
    const warden = await makeUser("warden");
    const room = await makeRoom({ capacity: 2 });
    const [a, b, c] = await Promise.all([makeUser("student"), makeUser("student"), makeUser("student")]);

    expect((await api().post(`/api/rooms/${room.id}/allot`).set(warden.auth).send({ studentId: a.user.id })).status).toBe(200);
    expect((await api().post(`/api/rooms/${room.id}/allot`).set(warden.auth).send({ studentId: b.user.id })).status).toBe(200);
    expect((await api().post(`/api/rooms/${room.id}/allot`).set(warden.auth).send({ studentId: c.user.id })).status).toBe(409);
  });

  it("never overfills when several wardens allot the last bed at once", async () => {
    const warden = await makeUser("warden");
    const room = await makeRoom({ capacity: 1 });
    const students = await Promise.all([makeUser("student"), makeUser("student"), makeUser("student")]);

    const results = await Promise.all(
      students.map((s) => api().post(`/api/rooms/${room.id}/allot`).set(warden.auth).send({ studentId: s.user.id }))
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await Room.findById(room.id)).occupants).toHaveLength(1);
  });

  it("refuses a student who already has a room, and frees the bed on vacate", async () => {
    const warden = await makeUser("warden");
    const [r1, r2] = [await makeRoom(), await makeRoom()];
    const s = await makeUser("student");

    await api().post(`/api/rooms/${r1.id}/allot`).set(warden.auth).send({ studentId: s.user.id });
    expect((await api().post(`/api/rooms/${r2.id}/allot`).set(warden.auth).send({ studentId: s.user.id })).status).toBe(409);

    await api().post(`/api/rooms/${r1.id}/vacate`).set(warden.auth).send({ studentId: s.user.id });
    expect((await api().post(`/api/rooms/${r2.id}/allot`).set(warden.auth).send({ studentId: s.user.id })).status).toBe(200);
  });

  it("filters to rooms with free beds, and the cache is cleared after allotting", async () => {
    const warden = await makeUser("warden");
    const room = await makeRoom({ capacity: 1 });
    const s = await makeUser("student");

    const before = await api().get("/api/rooms?available=true").set(warden.auth);
    expect(before.body.rooms).toHaveLength(1);

    await api().post(`/api/rooms/${room.id}/allot`).set(warden.auth).send({ studentId: s.user.id });
    const after = await api().get("/api/rooms?available=true").set(warden.auth);
    expect(after.body.rooms).toHaveLength(0);
  });
});
