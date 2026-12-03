import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { api, makeUser } from "./helpers.js";
import Event from "../src/models/Event.js";
import EventPhoto from "../src/models/EventPhoto.js";
import { sendEventReminders } from "../src/jobs/handlers.js";
import { sniffImage } from "../src/services/uploads.js";

const UPLOAD_DIR = process.env.UPLOAD_DIR;
const eventsDir = path.join(UPLOAD_DIR, "events");
const filesOnDisk = () => (fs.existsSync(eventsDir) ? fs.readdirSync(eventsDir) : []);

// A real 1x1 PNG
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64"
);

const hours = (n) => new Date(Date.now() + n * 3600e3);
const makeEvent = (createdBy, over = {}) =>
  Event.create({ title: "Test Party", location: "Terrace", startsAt: hours(48), createdBy, ...over });

beforeEach(() => fs.rmSync(UPLOAD_DIR, { recursive: true, force: true }));
afterAll(() => fs.rmSync(UPLOAD_DIR, { recursive: true, force: true }));

describe("creating events", () => {
  it("staff create events, students cannot", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const body = { title: "Freshers Party", startsAt: hours(72).toISOString(), capacity: 50 };

    expect((await api().post("/api/events").set(s.auth).send(body)).status).toBe(403);
    const res = await api().post("/api/events").set(warden.auth).send(body);
    expect(res.status).toBe(201);
    expect(res.body.event).toMatchObject({ title: "Freshers Party", capacity: 50, spotsLeft: 50, upcoming: true });
  });

  it("validates input", async () => {
    const warden = await makeUser("warden");
    const start = hours(10);
    expect((await api().post("/api/events").set(warden.auth).send({ title: "ab", startsAt: start })).status).toBe(400);
    const badEnd = { title: "Valid title", startsAt: start.toISOString(), endsAt: hours(5).toISOString() };
    expect((await api().post("/api/events").set(warden.auth).send(badEnd)).status).toBe(400);
  });

  it("notifies students about new upcoming events, but not about past ones", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");

    await api().post("/api/events").set(warden.auth).send({ title: "Past Diwali", startsAt: hours(-100).toISOString() });
    let notes = await api().get("/api/notifications").set(s.auth);
    expect(notes.body.notifications.filter((n) => n.type === "event_new")).toHaveLength(0);

    await api().post("/api/events").set(warden.auth).send({ title: "Movie Night", startsAt: hours(30).toISOString() });
    notes = await api().get("/api/notifications").set(s.auth);
    expect(notes.body.notifications.filter((n) => n.type === "event_new")).toHaveLength(1);
  });
});

describe("listing and RSVP", () => {
  it("splits upcoming and past, and never leaks the attendee list", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    await makeEvent(warden.user._id, { title: "Later", startsAt: hours(50) });
    await makeEvent(warden.user._id, { title: "Sooner", startsAt: hours(5) });
    await makeEvent(warden.user._id, { title: "Old", startsAt: hours(-50) });

    const up = await api().get("/api/events?when=upcoming").set(s.auth);
    expect(up.body.events.map((e) => e.title)).toEqual(["Sooner", "Later"]);
    const past = await api().get("/api/events?when=past").set(s.auth);
    expect(past.body.events.map((e) => e.title)).toEqual(["Old"]);
    expect(up.body.events[0].attendees).toBeUndefined();
  });

  it("RSVP and cancel, idempotently", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const ev = await makeEvent(warden.user._id);

    const a = await api().post(`/api/events/${ev.id}/rsvp`).set(s.auth);
    expect(a.body.event).toMatchObject({ going: true, attendeesCount: 1 });
    const again = await api().post(`/api/events/${ev.id}/rsvp`).set(s.auth);
    expect(again.body.event.attendeesCount).toBe(1);

    const cancel = await api().delete(`/api/events/${ev.id}/rsvp`).set(s.auth);
    expect(cancel.body.event).toMatchObject({ going: false, attendeesCount: 0 });
  });

  it("never exceeds capacity, even when everyone taps at once", async () => {
    const warden = await makeUser("warden");
    const ev = await makeEvent(warden.user._id, { capacity: 2 });
    const students = await Promise.all([1, 2, 3, 4, 5].map(() => makeUser("student")));

    const results = await Promise.all(students.map((s) => api().post(`/api/events/${ev.id}/rsvp`).set(s.auth)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(2);
    expect(results.filter((r) => r.status === 409)).toHaveLength(3);
    expect((await Event.findById(ev.id)).attendees).toHaveLength(2);
  });

  it("cancelling frees a spot, and you can't RSVP to an event that already started", async () => {
    const warden = await makeUser("warden");
    const [a, b] = [await makeUser("student"), await makeUser("student")];
    const ev = await makeEvent(warden.user._id, { capacity: 1 });

    await api().post(`/api/events/${ev.id}/rsvp`).set(a.auth);
    expect((await api().post(`/api/events/${ev.id}/rsvp`).set(b.auth)).status).toBe(409);
    await api().delete(`/api/events/${ev.id}/rsvp`).set(a.auth);
    expect((await api().post(`/api/events/${ev.id}/rsvp`).set(b.auth)).status).toBe(200);

    const old = await makeEvent(warden.user._id, { startsAt: hours(-1) });
    expect((await api().post(`/api/events/${old.id}/rsvp`).set(a.auth)).status).toBe(400);
  });
});

describe("photo uploads", () => {
  const upload = (auth, eventId, buf = PNG, name = "party.png", type = "image/png") =>
    api().post(`/api/events/${eventId}/photos`).set(auth).attach("photos", buf, { filename: name, contentType: type });

  it("students can't add photos before the event starts", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const ev = await makeEvent(warden.user._id);
    expect((await upload(s.auth, ev.id)).status).toBe(400);
  });

  it("stores a real image with a random name, serves it, and shows it in the gallery", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const ev = await makeEvent(warden.user._id, { startsAt: hours(-24) });

    const res = await upload(s.auth, ev.id, PNG, "../../evil name.png");
    expect(res.status).toBe(201);
    const { url } = res.body.photos[0];
    expect(url).toMatch(/^\/uploads\/events\/[0-9a-f-]{36}\.png$/); // random name, never the user's
    expect(filesOnDisk()).toHaveLength(1);

    const served = await api().get(url);
    expect(served.status).toBe(200);
    expect(served.headers["content-type"]).toMatch(/image\/png/);

    const gallery = await api().get("/api/events/gallery").set(s.auth);
    expect(gallery.body.events[0]).toMatchObject({ title: "Test Party", photoCount: 1 });
    expect(gallery.body.events[0].photos[0]).toMatchObject({ url, mine: true });
  });

  it("detects images by content: a script renamed .png is refused and nothing is saved", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const ev = await makeEvent(warden.user._id, { startsAt: hours(-24) });
    const before = filesOnDisk().length;

    const fake = Buffer.from("<script>alert(1)</script> this is definitely not an image");
    const res = await upload(s.auth, ev.id, fake, "party.png", "image/png");
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not a JPG/);
    expect(filesOnDisk()).toHaveLength(before);
    expect(await EventPhoto.countDocuments()).toBe(0);
  });

  it("rejects oversized files, too many files and empty uploads", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const ev = await makeEvent(warden.user._id, { startsAt: hours(-24) });

    const big = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]);
    expect((await upload(s.auth, ev.id, big)).status).toBe(413);

    let req = api().post(`/api/events/${ev.id}/photos`).set(s.auth);
    for (let i = 0; i < 7; i++) req = req.attach("photos", PNG, { filename: `p${i}.png`, contentType: "image/png" });
    expect((await req).status).toBe(400);

    expect((await api().post(`/api/events/${ev.id}/photos`).set(s.auth)).status).toBe(400);
  });

  it("only the uploader or staff can delete a photo", async () => {
    const warden = await makeUser("warden");
    const [owner, other] = [await makeUser("student"), await makeUser("student")];
    const ev = await makeEvent(warden.user._id, { startsAt: hours(-24) });

    const p1 = (await upload(owner.auth, ev.id)).body.photos[0];
    const p2 = (await upload(owner.auth, ev.id)).body.photos[0];
    expect(filesOnDisk()).toHaveLength(2);

    expect((await api().delete(`/api/events/photos/${p1._id}`).set(other.auth)).status).toBe(403);
    expect((await api().delete(`/api/events/photos/${p1._id}`).set(owner.auth)).status).toBe(200);
    expect((await api().delete(`/api/events/photos/${p2._id}`).set(warden.auth)).status).toBe(200);
    expect(filesOnDisk()).toHaveLength(0);
    expect((await api().delete(`/api/events/photos/${p2._id}`).set(warden.auth)).status).toBe(404);
  });

  it("deleting an event removes its photos from disk", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const ev = await makeEvent(warden.user._id, { startsAt: hours(-24) });
    await upload(s.auth, ev.id);
    await upload(s.auth, ev.id);
    expect(filesOnDisk()).toHaveLength(2);

    const res = await api().delete(`/api/events/${ev.id}`).set(warden.auth);
    expect(res.body.photosRemoved).toBe(2);
    expect(filesOnDisk()).toHaveLength(0);
    expect(await EventPhoto.countDocuments()).toBe(0);
  });

  it("can't be used to read files outside the uploads folder", async () => {
    const res = await api().get("/uploads/%2e%2e/%2e%2e/package.json");
    expect(res.status).not.toBe(200);
    expect((await api().get("/uploads/events/../../package.json")).status).not.toBe(200);
  });
});

describe("image sniffing", () => {
  it("recognises the common formats by their first bytes", () => {
    expect(sniffImage(PNG)).toBe("png");
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("jpg");
    expect(sniffImage(Buffer.from("GIF89a000000"))).toBe("gif");
    expect(sniffImage(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")]))).toBe("webp");
    expect(sniffImage(Buffer.from("just some text here"))).toBeNull();
    expect(sniffImage(Buffer.alloc(3))).toBeNull();
  });
});

describe("event reminders", () => {
  it("reminds people who are going, once, and only for events within 24h", async () => {
    const warden = await makeUser("warden");
    const [going, notGoing] = [await makeUser("student"), await makeUser("student")];
    const soon = await makeEvent(warden.user._id, { title: "Tonight", startsAt: hours(3), attendees: [going.user._id] });
    await makeEvent(warden.user._id, { title: "Next week", startsAt: hours(24 * 7), attendees: [going.user._id] });

    expect(await sendEventReminders()).toEqual({ events: 1, reminded: 1 });
    expect(await sendEventReminders()).toEqual({ events: 0, reminded: 0 });
    expect((await Event.findById(soon.id)).reminderSent).toBe(true);

    const a = await api().get("/api/notifications").set(going.auth);
    expect(a.body.notifications.filter((n) => n.type === "event_reminder")).toHaveLength(1);
    const b = await api().get("/api/notifications").set(notGoing.auth);
    expect(b.body.notifications.some((n) => n.type === "event_reminder")).toBe(false);
  });
});
