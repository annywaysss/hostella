import { useState } from "react";
import { api, setToken } from "../api.js";
import { photo, PHOTOS } from "../routes.js";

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
    <div className="auth">
      <div
        className="auth-hero"
        style={{
          backgroundImage: `linear-gradient(160deg, rgba(18,52,110,0.78) 0%, rgba(70,130,235,0.5) 60%, rgba(130,185,255,0.3) 100%), url(${photo(PHOTOS.campus, 1600)})`,
        }}
      >
        <div className="auth-hero-inner">
          <span className="brand-logo big">🏠</span>
          <h1>Hostella</h1>
          <p>Your hostel, simplified. Rooms, mess, outpasses, fees and visitors, all in one calm place.</p>
          <div className="chips">
            <span className="chip">🛏️ Rooms</span>
            <span className="chip">🍛 Mess</span>
            <span className="chip">🎒 Outpass</span>
            <span className="chip">💳 Fees</span>
            <span className="chip">✨ AI help</span>
          </div>
        </div>
      </div>

      <div className="auth-panel">
        <form className="card glass auth-card" onSubmit={submit}>
          <h2>{mode === "login" ? "Welcome back 👋" : "Create your account"}</h2>
          <p className="muted">{mode === "login" ? "Log in to continue" : "Student sign-up"}</p>

          {mode === "register" && (
            <>
              <input placeholder="Full name" value={form.name} onChange={set("name")} required />
              <input placeholder="Roll no (optional)" value={form.rollNo} onChange={set("rollNo")} />
            </>
          )}
          <input type="email" placeholder="Email" value={form.email} onChange={set("email")} required />
          <input type="password" placeholder="Password" value={form.password} onChange={set("password")} required minLength={6} />
          {error && <p className="error">{error}</p>}
          <button disabled={busy}>{busy ? "…" : mode === "login" ? "Log in" : "Create account"}</button>

          <p className="muted center-text">
            {mode === "login" ? "New student? " : "Already registered? "}
            <a href="#" onClick={(e) => { e.preventDefault(); setMode(mode === "login" ? "register" : "login"); setError(""); }}>
              {mode === "login" ? "Register" : "Log in"}
            </a>
          </p>
          <div className="demo-box">
            <strong>Demo logins</strong>
            <span>warden@hostel.test</span>
            <span>student1@hostel.test</span>
            <small>password: password123</small>
          </div>
        </form>
      </div>
    </div>
  );
}
