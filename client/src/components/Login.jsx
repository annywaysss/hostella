import { useState } from "react";
import { api, setToken } from "../api.js";

export default function Login({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "", rollNo: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const body =
        mode === "login"
          ? { email: form.email, password: form.password }
          : { name: form.name, email: form.email, password: form.password, rollNo: form.rollNo || undefined };
      const data = await api.post(`/auth/${mode}`, body);
      setToken(data.token);
      onLogin(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <h2>🏠 Hostel Manager</h2>
        {mode === "register" && (
          <>
            <input placeholder="Full name" value={form.name} onChange={set("name")} required />
            <input placeholder="Roll no (optional)" value={form.rollNo} onChange={set("rollNo")} />
          </>
        )}
        <input type="email" placeholder="Email" value={form.email} onChange={set("email")} required />
        <input type="password" placeholder="Password" value={form.password} onChange={set("password")} required minLength={6} />
        {error && <p className="error">{error}</p>}
        <button disabled={busy}>{busy ? "…" : mode === "login" ? "Log in" : "Create student account"}</button>
        <p className="muted">
          {mode === "login" ? "New student? " : "Already registered? "}
          <a href="#" onClick={(e) => { e.preventDefault(); setMode(mode === "login" ? "register" : "login"); setError(""); }}>
            {mode === "login" ? "Register" : "Log in"}
          </a>
        </p>
        <p className="muted small">Demo (after seeding): warden@hostel.test / student1@hostel.test — password123</p>
      </form>
    </div>
  );
}
