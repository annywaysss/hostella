import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";

function Stat({ icon, label, value, tone, to }) {
  const body = (
    <div className={`card stat ${tone || ""}`}>
      <div className="stat-icon">{icon}</div>
      <div className="stat-value">{value}</div>
      <div className="muted">{label}</div>
    </div>
  );
  return to ? <Link to={to} className="plain-link">{body}</Link> : body;
}

export default function Dashboard() {
  const [s, setS] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = () => api.get("/dashboard/stats").then((d) => setS(d.stats)).catch((e) => setError(e.message));
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (!s) return <p className="muted">Loading…</p>;

  const overdueOut = s.outpasses.overdue || 0;
  return (
    <section>
      <div className="grid">
        <Stat icon="🎓" label="Students" value={s.students} to="/rooms" />
        <Stat icon="🛏️" label="Occupancy" value={`${s.occupancyPct}%`} to="/rooms" />
        <Stat icon="🛠️" label="Open complaints" value={s.complaints.open} to="/complaints" />
        <Stat icon="🚨" label="Urgent complaints" value={s.complaints.urgent} tone={s.complaints.urgent ? "bad" : ""} to="/complaints" />
        <Stat icon="📝" label="Pending outpasses" value={s.outpasses.pending || 0} to="/outpass" />
        <Stat icon="⏰" label="Overdue returns" value={overdueOut} tone={overdueOut ? "bad" : ""} to="/outpass" />
        <Stat icon="💳" label="Fees pending" value={(s.fees.pending?.count || 0) + (s.fees.overdue?.count || 0)} to="/fees" />
        <Stat icon="💸" label="Overdue amount (₹)" value={s.fees.overdue?.amount || 0} tone={s.fees.overdue ? "bad" : ""} to="/fees" />
      </div>
      <p className="muted small">{s.occupied}/{s.beds} beds occupied · stats are cached in Redis for 60s and refresh when data changes.</p>
    </section>
  );
}
