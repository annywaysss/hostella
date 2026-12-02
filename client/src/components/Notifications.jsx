import { useState } from "react";

export default function Notifications({ notes, onClear }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="notif">
      <button className="ghost" onClick={() => setOpen(!open)}>
        🔔 {notes.length > 0 && <span className="badge">{notes.length}</span>}
      </button>
      {open && (
        <div className="notif-panel card">
          <div className="row between">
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
