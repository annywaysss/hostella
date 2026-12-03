import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import multer from "multer";
import { env } from "../config/env.js";

export const eventsDir = () => path.join(env.uploadDir, "events");
export const eventPhotoUrl = (file) => `/uploads/events/${file}`;

/**
 * Work out the real image type from the first bytes of the file.
 * We never trust the file name or the browser's Content-Type: someone could
 * rename a script to "party.png". Returns an extension, or null if not an image.
 */
export function sniffImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  const head = buf.subarray(0, 6).toString("latin1");
  if (head === "GIF87a" || head === "GIF89a") return "gif";
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  return null;
}

// Files are held in memory first so a bad file never touches the disk
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadMb * 1024 * 1024, files: 6 },
});

/** Express middleware: accepts up to 6 files in the "photos" field and turns multer errors into clean 4xx replies. */
export function acceptPhotos(req, res, next) {
  upload.array("photos", 6)(req, res, (err) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: `Each photo must be ${env.maxUploadMb} MB or smaller` });
    }
    if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
      return res.status(400).json({ error: "You can upload up to 6 photos at a time" });
    }
    next(err);
  });
}

/** Verify every file is a real image, then write them with random names. Returns [{file,size}]. */
export async function saveImages(files) {
  const checked = files.map((f) => ({ f, ext: sniffImage(f.buffer) }));
  const bad = checked.find((c) => !c.ext);
  if (bad) {
    const err = new Error(`"${bad.f.originalname}" is not a JPG, PNG, GIF or WebP image`);
    err.status = 400;
    throw err;
  }
  await fs.mkdir(eventsDir(), { recursive: true });
  const saved = [];
  for (const { f, ext } of checked) {
    const file = `${crypto.randomUUID()}.${ext}`;
    await fs.writeFile(path.join(eventsDir(), file), f.buffer);
    saved.push({ file, size: f.size });
  }
  return saved;
}

/** Delete a stored photo. Only the base name is used, so a bad value can't escape the folder. */
export async function removePhotoFile(file) {
  try {
    await fs.unlink(path.join(eventsDir(), path.basename(String(file))));
  } catch (e) {
    if (e.code !== "ENOENT") console.error("could not delete photo:", e.message);
  }
}
