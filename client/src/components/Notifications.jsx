import { useState } from "react";
import { api } from "../api.js";

export default function Notifications({ notes, onClear, user, onUserChange }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(user?.phone || "");
  const [saved, setSaved] = useState("");

  async function save(patch) {
    try {
      const { user: updated } = await api.patch("/auth/me/prefs", patch);
      onUserChange?.({ ...user, ...updated });
      setSaved("Saved");
    } catch (e) {
      setSaved(e.message);
    }
    setTimeout(() => setSaved(""), 2000);
  }

  return (
    <div className="notif">
      <button className="ghost" onClick={() => setOpen(!open)}>
        🔔 {notes.length > 0 && <span className="badge">{notes.length}</span>}
      </button>
      {open && (
        <div className="notif-panel card">
          <div className="prefs">
            <strong>Also notify me by</strong>
            <label className="row gap">
              <input type="checkbox" checked={user?.prefs?.email ?? true} onChange={(e) => save({ email: e.target.checked })} /> Email
            </label>
            <label className="row gap">
              <input type="checkbox" checked={user?.prefs?.sms ?? false} onChange={(e) => save({ sms: e.target.checked })} /> SMS
            </label>
            <div className="row gap">
              <input placeholder="Mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <button className="ghost" onClick={() => phone.length >= 7 && save({ phone })}>Save</button>
            </div>
            {saved && <small className="muted">{saved}</small>}
          </div>

          <div className="row between" style={{ marginTop: 10 }}>
            <strong>Notifications</strong>
            {notes.length > 0 && (
              <button className="link" onClick={onClear}>
                Clear all
              </button>
            )}
          </div>
          {notes.length === 0 && <p className="muted">Nothing new.</p>}
          {notes.map((n) => (
            <div key={n.id} className="notif-item">
              <strong>{n.title}</strong>
              <div>{n.message}</div>
              <small className="muted">{new Date(n.createdAt).toLocaleString()}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
