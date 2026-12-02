import { useEffect, useState, useCallback } from "react";
import { api } from "../api.js";

const fmt = (d) => new Date(d).toLocaleString();

export default function Outpasses({ staff }) {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ reason: "", destination: "", outTime: "", expectedReturn: "" });
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api.get("/outpasses").then((d) => setItems(d.outpasses)).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/outpasses", {
        ...form,
        outTime: new Date(form.outTime).toISOString(),
        expectedReturn: new Date(form.expectedReturn).toISOString(),
      });
      setForm({ reason: "", destination: "", outTime: "", expectedReturn: "" });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  const act = (path, body) =>
    api.patch(path, body).then(load).catch((e) => setError(e.message));

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <section>
      {!staff && (
        <form className="card" onSubmit={submit}>
          <h3>Request an outpass</h3>
          <input placeholder="Destination" value={form.destination} onChange={set("destination")} required />
          <input placeholder="Reason" value={form.reason} onChange={set("reason")} required minLength={3} />
          <label>Leaving at<input type="datetime-local" value={form.outTime} onChange={set("outTime")} required /></label>
          <label>Expected return<input type="datetime-local" value={form.expectedReturn} onChange={set("expectedReturn")} required /></label>
          <button>Request</button>
        </form>
      )}

      {error && <p className="error">{error}</p>}
      <h3>{staff ? "Outpass requests" : "My outpasses"}</h3>
      {items.length === 0 && <p className="muted">Nothing here yet.</p>}

      {items.map((o) => (
        <div key={o._id} className={`card item ${o.status === "overdue" ? "p-urgent" : ""}`}>
          <div className="row between">
            <strong>{staff && o.student ? `${o.student.name} → ` : ""}{o.destination}</strong>
            <span className={`pill s-${o.status}`}>{o.status}</span>
          </div>
          <p>{o.reason}</p>
          <small className="muted">
            {fmt(o.outTime)} → {fmt(o.expectedReturn)}
            {o.actualReturn && ` · returned ${fmt(o.actualReturn)}`}
            {o.decisionNote && ` · note: ${o.decisionNote}`}
          </small>

          {staff && (
            <div className="row gap">
              {o.status === "pending" && (
                <>
                  <button onClick={() => act(`/outpasses/${o._id}/decision`, { decision: "approved" })}>Approve</button>
                  <button className="danger" onClick={() => {
                    const note = prompt("Reason for rejection (optional):") ?? "";
                    act(`/outpasses/${o._id}/decision`, { decision: "rejected", note });
                  }}>Reject</button>
                </>
              )}
              {o.status === "approved" && <button className="ghost" onClick={() => act(`/outpasses/${o._id}/out`)}>Mark left</button>}
              {["approved", "out", "overdue"].includes(o.status) && (
                <button className="ghost" onClick={() => act(`/outpasses/${o._id}/return`)}>Mark returned</button>
              )}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
