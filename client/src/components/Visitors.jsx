import { useEffect, useState, useCallback } from "react";
import { api } from "../api.js";

const fmt = (d) => new Date(d).toLocaleString();

export default function Visitors({ staff }) {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ name: "", phone: "", purpose: "", expectedAt: "" });
  const [issued, setIssued] = useState(null); // { name, otp } shown once
  const [otpInput, setOtpInput] = useState({});
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api.get("/visitors").then((d) => setItems(d.visitors)).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const run = (p) => p.then(load).catch((e) => setError(e.message));

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      const r = await api.post("/visitors", { ...form, expectedAt: new Date(form.expectedAt).toISOString() });
      setIssued({ name: form.name, otp: r.otp });
      setForm({ name: "", phone: "", purpose: "", expectedAt: "" });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function newCode(id, name) {
    setError("");
    try {
      const r = await api.post(`/visitors/${id}/otp`);
      setIssued({ name, otp: r.otp });
    } catch (e) {
      setError(e.message);
    }
  }

  async function checkIn(id) {
    setError("");
    try {
      await api.post(`/visitors/${id}/check-in`, { otp: (otpInput[id] || "").trim() });
      setOtpInput({ ...otpInput, [id]: "" });
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <section>
      {!staff && (
        <form className="card" onSubmit={submit}>
          <h3>Register a visitor</h3>
          <input placeholder="Visitor name" value={form.name} onChange={set("name")} required minLength={2} />
          <input placeholder="Visitor phone" value={form.phone} onChange={set("phone")} required minLength={7} />
          <input placeholder="Purpose (optional)" value={form.purpose} onChange={set("purpose")} />
          <label>
            Arrival time (visiting hours 4:00–7:00 PM)
            <input type="datetime-local" value={form.expectedAt} onChange={set("expectedAt")} required />
          </label>
          <button>Get OTP</button>
        </form>
      )}

      {issued && (
        <div className="card otp-box">
          <strong>Code for {issued.name}</strong>
          <div className="otp">{issued.otp}</div>
          <small className="muted">Share it with your visitor. It is shown only now and is valid for one entry.</small>
          <button className="ghost" onClick={() => setIssued(null)}>Done</button>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      <h3>{staff ? "Visitors" : "My visitors"}</h3>
      {items.length === 0 && <p className="muted">No visitors yet.</p>}

      {items.map((v) => (
        <div key={v._id} className="card item">
          <div className="row between">
            <strong>{v.name} <small className="muted">{v.phone}</small></strong>
            <span className={`pill s-${v.status === "checked_in" ? "approved" : v.status === "pending" ? "pending" : v.status === "expired" || v.status === "cancelled" ? "rejected" : "returned"}`}>
              {v.status.replace("_", " ")}
            </span>
          </div>
          <small className="muted">
            {staff && v.student && <>for {v.student.name} · </>}
            expected {fmt(v.expectedAt)}
            {v.checkInAt && ` · in ${fmt(v.checkInAt)}`}
            {v.checkOutAt && ` · out ${fmt(v.checkOutAt)}`}
          </small>

          {!staff && v.status === "pending" && (
            <div className="row gap">
              <button className="ghost" onClick={() => newCode(v._id, v.name)}>New code</button>
              <button className="danger" onClick={() => run(api.del(`/visitors/${v._id}`))}>Cancel</button>
            </div>
          )}

          {staff && v.status === "pending" && (
            <div className="row gap">
              <input
                style={{ width: 140 }}
                inputMode="numeric"
                maxLength={6}
                placeholder="6-digit OTP"
                value={otpInput[v._id] || ""}
                onChange={(e) => setOtpInput({ ...otpInput, [v._id]: e.target.value })}
              />
              <button onClick={() => checkIn(v._id)}>Check in</button>
            </div>
          )}
          {staff && v.status === "checked_in" && (
            <div className="row gap">
              <button className="ghost" onClick={() => run(api.patch(`/visitors/${v._id}/check-out`))}>Check out</button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
