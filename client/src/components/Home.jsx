import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { PAGES, photo } from "../routes.js";

// Student home screen: a quick summary plus photo tiles that open each screen.
export default function Home({ user }) {
  const [data, setData] = useState({ fees: [], complaints: [], outpasses: [] });

  useEffect(() => {
    Promise.allSettled([api.get("/fees"), api.get("/complaints"), api.get("/outpasses")]).then(([f, c, o]) =>
      setData({
        fees: f.value?.fees || [],
        complaints: c.value?.complaints || [],
        outpasses: o.value?.outpasses || [],
      })
    );
  }, []);

  const due = data.fees.filter((f) => f.status !== "paid");
  const dueAmount = due.reduce((s, f) => s + f.amount, 0);
  const openComplaints = data.complaints.filter((c) => c.status !== "resolved").length;
  const activePass = data.outpasses.find((o) => ["pending", "approved", "out", "overdue"].includes(o.status));

  const summary = [
    { icon: "🛏️", label: "Your room", value: user.room?.number ? `Room ${user.room.number}` : "Not allotted yet" },
    { icon: "💳", label: "Fees due", value: due.length ? `₹${dueAmount}` : "All clear 🎉", tone: due.length ? "warn" : "ok" },
    { icon: "🛠️", label: "Open complaints", value: openComplaints },
    { icon: "🎒", label: "Outpass", value: activePass ? activePass.status : "None active" },
  ];

  return (
    <section>
      <div className="grid">
        {summary.map((s) => (
          <div key={s.label} className={`card stat ${s.tone || ""}`}>
            <div className="stat-icon">{s.icon}</div>
            <div className="stat-value">{s.value}</div>
            <div className="muted">{s.label}</div>
          </div>
        ))}
      </div>

      <h3 className="section-title">Jump to</h3>
      <div className="tiles">
        {PAGES.filter((p) => p.desc).map((p) => (
          <Link
            key={p.path}
            to={p.path}
            className="tile"
            style={{
              backgroundImage: `linear-gradient(180deg, rgba(20,55,120,0.05) 25%, rgba(18,45,105,0.78) 100%), url(${photo(p.photo, 700)})`,
            }}
          >
            <span className="tile-icon">{p.icon}</span>
            <strong>{p.label}</strong>
            <small>{p.desc}</small>
          </Link>
        ))}
      </div>
    </section>
  );
}
