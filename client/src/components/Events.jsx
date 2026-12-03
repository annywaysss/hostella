import { useEffect, useState, useCallback, useRef } from "react";
import { api } from "../api.js";

const KINDS = {
  party: "🎉 Party",
  festival: "🪔 Festival",
  cultural: "🎭 Cultural",
  sports: "🏏 Sports",
  movie: "🍿 Movie",
  meeting: "📣 Meeting",
  other: "✨ Other",
};
const MAX_MB = 5;

const fmtDate = (d) => new Date(d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const fmtTime = (d) => new Date(d).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export default function Events({ staff }) {
  const [tab, setTab] = useState("upcoming");
  const [error, setError] = useState("");

  return (
    <section>
      <div className="segmented">
        <button className={tab === "upcoming" ? "seg active" : "seg"} onClick={() => setTab("upcoming")}>
          🎉 Upcoming
        </button>
        <button className={tab === "gallery" ? "seg active" : "seg"} onClick={() => setTab("gallery")}>
          🖼️ Gallery
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {tab === "upcoming" ? (
        <Upcoming staff={staff} onError={setError} />
      ) : (
        <Gallery staff={staff} onError={setError} />
      )}
    </section>
  );
}

/* ───────────────────────── Upcoming events + RSVP ───────────────────────── */

function Upcoming({ staff, onError }) {
  const [events, setEvents] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(() => {
    api
      .get("/events?when=upcoming")
      .then((d) => setEvents(d.events))
      .catch((e) => onError(e.message))
      .finally(() => setLoaded(true));
  }, [onError]);
  useEffect(load, [load]);

  async function rsvp(ev) {
    onError("");
    try {
      const { event } = ev.going ? await api.del(`/events/${ev._id}/rsvp`) : await api.post(`/events/${ev._id}/rsvp`);
      setEvents((list) => list.map((x) => (x._id === ev._id ? event : x)));
    } catch (e) {
      onError(e.message);
      load();
    }
  }

  async function remove(ev) {
    if (!confirm(`Delete "${ev.title}"? Its photos will be deleted too.`)) return;
    api.del(`/events/${ev._id}`).then(load).catch((e) => onError(e.message));
  }

  return (
    <>
      {staff && <NewEvent onCreated={load} onError={onError} />}
      {loaded && events.length === 0 && (
        <div className="card empty">
          <div className="empty-icon">🎈</div>
          <strong>No upcoming events</strong>
          <p className="muted">{staff ? "Create one above and students will be notified." : "Check back soon, or look at the gallery."}</p>
        </div>
      )}
      <div className="event-list">
        {events.map((ev) => {
          const d = new Date(ev.startsAt);
          const full = ev.spotsLeft === 0 && !ev.going;
          return (
            <article key={ev._id} className="card event">
              <div className="date-block">
                <span>{d.toLocaleDateString(undefined, { month: "short" })}</span>
                <strong>{d.getDate()}</strong>
              </div>
              <div className="event-body">
                <div className="row between wrap">
                  <h3>{ev.title}</h3>
                  <span className="pill">{KINDS[ev.kind] || ev.kind}</span>
                </div>
                <p className="muted small">
                  🕒 {fmtDate(ev.startsAt)} · {fmtTime(ev.startsAt)}
                  {ev.endsAt && ` – ${fmtTime(ev.endsAt)}`} &nbsp; 📍 {ev.location}
                </p>
                {ev.description && <p>{ev.description}</p>}
                <div className="row between wrap gap">
                  <span className="muted small">
                    👥 {ev.attendeesCount} going
                    {ev.capacity && ` · ${ev.spotsLeft === 0 ? "full" : `${ev.spotsLeft} spots left`}`}
                  </span>
                  <span className="row gap">
                    {staff && (
                      <button className="ghost" onClick={() => remove(ev)}>
                        Delete
                      </button>
                    )}
                    <button className={ev.going ? "ghost going" : ""} disabled={full} onClick={() => rsvp(ev)}>
                      {ev.going ? "✓ Going (tap to cancel)" : full ? "Full" : "I'm going"}
                    </button>
                  </span>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

function NewEvent({ onCreated, onError }) {
  const [open, setOpen] = useState(false);
  const blank = { title: "", kind: "party", location: "Common room", startsAt: "", endsAt: "", capacity: "", description: "" };
  const [f, setF] = useState(blank);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    onError("");
    try {
      await api.post("/events", {
        title: f.title,
        kind: f.kind,
        location: f.location,
        description: f.description,
        startsAt: new Date(f.startsAt).toISOString(),
        ...(f.endsAt && { endsAt: new Date(f.endsAt).toISOString() }),
        ...(f.capacity && { capacity: Number(f.capacity) }),
      });
      setF(blank);
      setOpen(false);
      onCreated();
    } catch (err) {
      onError(err.message);
    }
  }

  if (!open) {
    return (
      <button className="add-btn" onClick={() => setOpen(true)}>
        ＋ Create event
      </button>
    );
  }
  return (
    <form className="card" onSubmit={submit}>
      <h3>New event</h3>
      <input placeholder="Title (e.g. Freshers' Party)" value={f.title} onChange={set("title")} required minLength={3} />
      <div className="form-grid">
        <select value={f.kind} onChange={set("kind")}>
          {Object.entries(KINDS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        <input placeholder="Location" value={f.location} onChange={set("location")} required />
        <label>
          Starts
          <input type="datetime-local" value={f.startsAt} onChange={set("startsAt")} required />
        </label>
        <label>
          Ends (optional)
          <input type="datetime-local" value={f.endsAt} onChange={set("endsAt")} />
        </label>
        <input type="number" min="1" placeholder="Capacity (optional)" value={f.capacity} onChange={set("capacity")} />
      </div>
      <textarea placeholder="Details (optional)" value={f.description} onChange={set("description")} />
      <p className="muted small">Tip: pick a date in the past to log an old event so people can add photos to the gallery.</p>
      <div className="row gap">
        <button>Create</button>
        <button type="button" className="ghost" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

/* ───────────────────────── Gallery of past events ───────────────────────── */

function Gallery({ staff, onError }) {
  const [events, setEvents] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [uploading, setUploading] = useState(null); // event id
  const [light, setLight] = useState(null); // { photos, index, event }

  const load = useCallback(() => {
    api
      .get("/events/gallery")
      .then((d) => setEvents(d.events))
      .catch((e) => onError(e.message))
      .finally(() => setLoaded(true));
  }, [onError]);
  useEffect(load, [load]);

  async function upload(ev, fileList) {
    onError("");
    const files = Array.from(fileList);
    if (!files.length) return;
    if (files.length > 6) return onError("Choose up to 6 photos at a time");
    const tooBig = files.find((f) => f.size > MAX_MB * 1024 * 1024);
    if (tooBig) return onError(`"${tooBig.name}" is over ${MAX_MB} MB`);
    const notImg = files.find((f) => !f.type.startsWith("image/"));
    if (notImg) return onError(`"${notImg.name}" is not an image`);

    const fd = new FormData();
    files.forEach((f) => fd.append("photos", f));
    setUploading(ev._id);
    try {
      await api.upload(`/events/${ev._id}/photos`, fd);
      load();
    } catch (e) {
      onError(e.message);
    } finally {
      setUploading(null);
    }
  }

  async function deletePhoto(photo) {
    if (!confirm("Delete this photo?")) return;
    try {
      await api.del(`/events/photos/${photo._id}`);
      setLight(null);
      load();
    } catch (e) {
      onError(e.message);
    }
  }

  return (
    <>
      {loaded && events.length === 0 && (
        <div className="card empty">
          <div className="empty-icon">📷</div>
          <strong>No past events yet</strong>
          <p className="muted">{staff ? "Create an event with a past date to start the gallery." : "Photos will show up here after events."}</p>
        </div>
      )}

      {events.map((ev) => (
        <article key={ev._id} className="card">
          <div className="row between wrap">
            <div>
              <h3 style={{ marginBottom: 2 }}>{ev.title}</h3>
              <span className="muted small">
                {fmtDate(ev.startsAt)} · 📍 {ev.location} · {KINDS[ev.kind] || ev.kind} · {ev.photos.length} photo{ev.photos.length === 1 ? "" : "s"}
              </span>
            </div>
            <UploadButton busy={uploading === ev._id} onPick={(files) => upload(ev, files)} />
          </div>

          {ev.photos.length === 0 ? (
            <p className="muted gallery-empty">No photos yet. Be the first to add some 📸</p>
          ) : (
            <div className="photo-grid">
              {ev.photos.map((p, i) => (
                <button key={p._id} className="photo" onClick={() => setLight({ photos: ev.photos, index: i, event: ev })} title={p.caption || `By ${p.uploadedBy.name}`}>
                  <img src={p.url} alt={p.caption || `${ev.title} photo`} loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </article>
      ))}

      {light && (
        <Lightbox
          state={light}
          setState={setLight}
          canDelete={(p) => staff || p.mine}
          onDelete={deletePhoto}
        />
      )}
    </>
  );
}

function UploadButton({ busy, onPick }) {
  const ref = useRef(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp"
        multiple
        hidden
        onChange={(e) => {
          onPick(e.target.files);
          e.target.value = ""; // allow choosing the same file again
        }}
      />
      <button disabled={busy} onClick={() => ref.current?.click()}>
        {busy ? "Uploading…" : "📤 Add photos"}
      </button>
    </>
  );
}

function Lightbox({ state, setState, canDelete, onDelete }) {
  const { photos, index, event } = state;
  const photo = photos[index];
  const go = useCallback(
    (step) => setState((s) => ({ ...s, index: (s.index + step + s.photos.length) % s.photos.length })),
    [setState]
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setState(null);
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, setState]);

  return (
    <div className="lightbox" onClick={() => setState(null)}>
      <div className="lightbox-inner" onClick={(e) => e.stopPropagation()}>
        <img src={photo.url} alt={photo.caption || event.title} />
        <div className="lightbox-bar">
          <div>
            <strong>{event.title}</strong>
            <div className="small">
              Added by {photo.uploadedBy.name} · {new Date(photo.createdAt).toLocaleDateString()} · {index + 1}/{photos.length}
            </div>
          </div>
          <div className="row gap">
            {canDelete(photo) && (
              <button className="danger" onClick={() => onDelete(photo)}>
                Delete
              </button>
            )}
            <button className="ghost" onClick={() => setState(null)}>
              Close
            </button>
          </div>
        </div>
        {photos.length > 1 && (
          <>
            <button className="lb-nav prev" onClick={() => go(-1)} aria-label="Previous photo">‹</button>
            <button className="lb-nav next" onClick={() => go(1)} aria-label="Next photo">›</button>
          </>
        )}
      </div>
    </div>
  );
}
