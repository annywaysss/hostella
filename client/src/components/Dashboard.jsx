import { useEffect, useState } from "react";
import { api } from "../api.js";

function Stat({ label, value, tone }) {
  return (
    <div className={`card stat ${tone || ""}`}>
      <div className="stat-value">{value}</div>
      <div className="muted">{label}</div>
    </div>
  );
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
        <Stat label="Students" value={s.students} />
        <Stat label="Occupancy" value={`${s.occupancyPct}% (${s.occupied}/${s.beds})`} />
        <Stat label="Open complaints" value={s.complaints.open} />
        <Stat label="Urgent complaints" value={s.complaints.urgent} tone={s.complaints.urgent ? "bad" : ""} />
        <Stat label="Pending outpasses" value={s.outpasses.pending || 0} />
        <Stat label="Overdue returns" value={overdueOut} tone={overdueOut ? "bad" : ""} />
        <Stat label="Fees pending" value={`${(s.fees.pending?.count || 0) + (s.fees.overdue?.count || 0)}`} />
        <Stat label="Fees overdue (₹)" value={s.fees.overdue?.amount || 0} tone={s.fees.overdue ? "bad" : ""} />
      </div>
      <p className="muted small">Stats are cached in Redis for 60s and refreshed automatically when data changes.</p>
    </section>
  );
}
