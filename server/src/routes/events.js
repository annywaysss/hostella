import { Router } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import Event, { EVENT_KINDS } from "../models/Event.js";
import EventPhoto from "../models/EventPhoto.js";
import User from "../models/User.js";
import { requireAuth, staffOnly } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { validate, asyncHandler } from "../middleware/validate.js";
import { notifyUser } from "../services/notify.js";
import { acceptPhotos, saveImages, removePhotoFile, eventPhotoUrl } from "../services/uploads.js";

const router = Router();
router.use(requireAuth);

const GALLERY_EVENTS = 12;

const photoJson = (p, userId) => ({
  _id: p._id,
  url: eventPhotoUrl(p.file),
  caption: p.caption,
  createdAt: p.createdAt,
  uploadedBy: p.uploadedBy?.name ? { _id: p.uploadedBy._id, name: p.uploadedBy.name } : { _id: p.uploadedBy },
  mine: String(p.uploadedBy?._id || p.uploadedBy) === String(userId),
});

/** Attendee list stays private: send a count and whether *I* am going. */
function eventJson(e, userId, photoInfo = {}) {
  const count = e.attendees.length;
  return {
    _id: e._id,
    title: e.title,
    description: e.description,
    kind: e.kind,
    location: e.location,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    capacity: e.capacity ?? null,
    attendeesCount: count,
    spotsLeft: e.capacity ? Math.max(0, e.capacity - count) : null,
    going: e.attendees.some((a) => String(a) === String(userId)),
    upcoming: e.startsAt.getTime() > Date.now(),
    photoCount: photoInfo.n || 0,
    cover: photoInfo.cover ? eventPhotoUrl(photoInfo.cover) : null,
  };
}

async function photoSummary(eventIds) {
  const rows = await EventPhoto.aggregate([
    { $match: { event: { $in: eventIds } } },
    { $sort: { createdAt: 1 } },
    { $group: { _id: "$event", n: { $sum: 1 }, cover: { $first: "$file" } } },
  ]);
  return Object.fromEntries(rows.map((r) => [String(r._id), r]));
}

/* ───────── Lists ───────── */

// ?when=upcoming | past (default: upcoming first, then recent past)
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const now = new Date();
    const when = req.query.when;
    const filter = when === "past" ? { startsAt: { $lt: now } } : when === "upcoming" ? { startsAt: { $gte: now } } : {};
    const sort = when === "past" ? { startsAt: -1 } : { startsAt: 1 };

    const events = await Event.find(filter).sort(sort).limit(100);
    const info = await photoSummary(events.map((e) => e._id));
    res.json({ events: events.map((e) => eventJson(e, req.user._id, info[String(e._id)])) });
  })
);

// The gallery: recent past events, each with its photos
router.get(
  "/gallery",
  asyncHandler(async (req, res) => {
    const events = await Event.find({ startsAt: { $lt: new Date() } })
      .sort({ startsAt: -1 })
      .limit(GALLERY_EVENTS);
    const ids = events.map((e) => e._id);
    const photos = await EventPhoto.find({ event: { $in: ids } })
      .populate("uploadedBy", "name")
      .sort({ createdAt: -1 })
      .limit(600);

    const byEvent = {};
    for (const p of photos) (byEvent[String(p.event)] ||= []).push(photoJson(p, req.user._id));

    res.json({
      events: events.map((e) => {
        const list = byEvent[String(e._id)] || [];
        return { ...eventJson(e, req.user._id, { n: list.length, cover: null }), photos: list };
      }),
    });
  })
);

/* ───────── Photos (declared before /:id routes) ───────── */

router.delete(
  "/photos/:photoId",
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.photoId)) return res.status(400).json({ error: "Invalid id" });
    const photo = await EventPhoto.findById(req.params.photoId);
    if (!photo) return res.status(404).json({ error: "Photo not found" });

    const isStaff = req.user.role !== "student";
    if (!isStaff && String(photo.uploadedBy) !== String(req.user._id)) {
      return res.status(403).json({ error: "You can only delete your own photos" });
    }
    await photo.deleteOne();
    await removePhotoFile(photo.file);
    res.json({ ok: true });
  })
);

/* ───────── Create / edit / delete (staff) ───────── */

const eventBody = z.object({
  title: z.string().min(3).max(120),
  description: z.string().max(2000).default(""),
  kind: z.enum(EVENT_KINDS).default("party"),
  location: z.string().min(2).max(120).default("Common room"),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().optional(),
  capacity: z.number().int().min(1).max(5000).optional(),
});

const endsAfterStart = (v) => !v.endsAt || !v.startsAt || v.endsAt > v.startsAt;

router.post(
  "/",
  staffOnly,
  validate(eventBody.refine(endsAfterStart, { message: "End must be after start", path: ["endsAt"] })),
  asyncHandler(async (req, res) => {
    const event = await Event.create({ ...req.body, createdBy: req.user._id });

    // Tell students about new upcoming events (past ones are just logged for the gallery)
    if (event.startsAt > new Date()) {
      const students = await User.find({ role: "student" }).select("_id");
      await Promise.all(
        students.map((s) =>
          notifyUser(s._id, {
            type: "event_new",
            title: `New event: ${event.title}`,
            message: `${event.startsAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} · ${event.location}`,
          })
        )
      );
    }
    res.status(201).json({ event: eventJson(event, req.user._id) });
  })
);

router.patch(
  "/:id",
  staffOnly,
  validate(eventBody.partial()),
  asyncHandler(async (req, res) => {
    const event = await Event.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!event) return res.status(404).json({ error: "Event not found" });
    res.json({ event: eventJson(event, req.user._id) });
  })
);

router.delete(
  "/:id",
  staffOnly,
  asyncHandler(async (req, res) => {
    const event = await Event.findByIdAndDelete(req.params.id);
    if (!event) return res.status(404).json({ error: "Event not found" });
    const photos = await EventPhoto.find({ event: event._id });
    await EventPhoto.deleteMany({ event: event._id });
    await Promise.all(photos.map((p) => removePhotoFile(p.file)));
    res.json({ ok: true, photosRemoved: photos.length });
  })
);

/* ───────── RSVP ───────── */

router.post(
  "/:id/rsvp",
  asyncHandler(async (req, res) => {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ error: "Event not found" });
    if (event.startsAt <= new Date()) return res.status(400).json({ error: "This event has already started" });
    if (event.attendees.some((a) => String(a) === String(req.user._id))) {
      return res.json({ event: eventJson(event, req.user._id) }); // already going: nothing to do
    }

    // Conditional update so two people can't take the last spot at the same time
    const updated = await Event.findOneAndUpdate(
      {
        _id: event._id,
        attendees: { $ne: req.user._id },
        $or: [{ capacity: null }, { capacity: { $exists: false } }, { $expr: { $lt: [{ $size: "$attendees" }, "$capacity"] } }],
      },
      { $push: { attendees: req.user._id } },
      { new: true }
    );
    if (!updated) return res.status(409).json({ error: "Sorry, this event is full" });
    res.json({ event: eventJson(updated, req.user._id) });
  })
);

router.delete(
  "/:id/rsvp",
  asyncHandler(async (req, res) => {
    const event = await Event.findByIdAndUpdate(req.params.id, { $pull: { attendees: req.user._id } }, { new: true });
    if (!event) return res.status(404).json({ error: "Event not found" });
    res.json({ event: eventJson(event, req.user._id) });
  })
);

/* ───────── Upload photos to an event ───────── */

router.post(
  "/:id/photos",
  rateLimit({ name: "event-photos", limit: 20, windowSeconds: 3600, keyFn: (r) => r.user.id }),
  acceptPhotos,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "Invalid id" });
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ error: "Event not found" });

    // Photos are for memories: students can add them once the event has begun
    if (req.user.role === "student" && event.startsAt > new Date()) {
      return res.status(400).json({ error: "You can add photos once the event has started" });
    }
    if (!req.files?.length) return res.status(400).json({ error: "Choose at least one photo" });

    const caption = String(req.body.caption || "").slice(0, 200);
    const saved = await saveImages(req.files);
    const docs = await EventPhoto.insertMany(
      saved.map((s) => ({ event: event._id, uploadedBy: req.user._id, file: s.file, size: s.size, caption }))
    );
    res.status(201).json({
      photos: docs.map((d) => photoJson({ ...d.toObject(), uploadedBy: { _id: req.user._id, name: req.user.name } }, req.user._id)),
    });
  })
);

export default router;
