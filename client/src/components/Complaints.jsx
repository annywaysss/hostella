import { useEffect, useState, useCallback } from "react";
import { api } from "../api.js";

const STATUSES = ["open", "assigned", "in_progress", "resolved"];

export default function Complaints({ staff }) {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ title: "", description: "" });
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const q = filter ? `?status=${filter}` : "";
    api.get(`/complaints${q}`).then((d) => setItems(d.complaints)).catch((e) => setError(e.message));
  }, [filter]);

  useEffect(load, [load]);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api.post("/complaints", form);
      setForm({ title: "", description: "" });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const update = (id, patch) => api.patch(`/complaints/${id}`, patch).then(load).catch((e) => setError(e.message));

  return (
    <section>
      {!staff && (
        <form className="card" onSubmit={submit}>
          <h3>Raise a complaint</h3>
          <input placeholder="What's the problem?" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={3} />
          <textarea placeholder="Details (optional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <button disabled={busy}>{busy ? "Submitting…" : "Submit"}</button>
          <p className="muted small">AI will categorise it and set the priority automatically.</p>
        </form>
      )}

      {error && <p className="error">{error}</p>}

      <div className="row between">
        <h3>{staff ? "All complaints" : "My complaints"}</h3>
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s.replace("_", " ")}</option>
          ))}
        </select>
      </div>

      {items.length === 0 && <p className="muted">No complaints.</p>}
      {items.map((c) => (
        <div key={c._id} className={`card item p-${c.priority}`}>
          <div className="row between">
            <strong>{c.title}</strong>
            <span>
              <span className={`pill ${c.priority}`}>{c.priority}</span>{" "}
              <span className="pill">{c.category}</span>{" "}
              <span className={`pill s-${c.status}`}>{c.status.replace("_", " ")}</span>
            </span>
          </div>
          {c.description && <p>{c.description}</p>}
          <small className="muted">
            {staff && c.student && <>{c.student.name} · </>}
            {new Date(c.createdAt).toLocaleString()}
            {c.classifiedBy === "ai" && " · ✨ AI-triaged"}
            {c.assignedTo && ` · assigned to ${c.assignedTo}`}
          </small>
          {staff && c.status !== "resolved" && (
            <div className="row gap">
              <select value={c.status} onChange={(e) => update(c._id, { status: e.target.value })}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{s.replace("_", " ")}</option>
                ))}
              </select>
              <button className="ghost" onClick={() => {
                const who = prompt("Assign to (name of staff):", c.assignedTo || "");
                if (who !== null) update(c._id, { assignedTo: who, status: c.status === "open" ? "assigned" : c.status });
              }}>
                Assign
              </button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
