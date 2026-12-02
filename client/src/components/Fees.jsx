import { useEffect, useState, useCallback } from "react";
import { api } from "../api.js";

export default function Fees({ staff }) {
  const [fees, setFees] = useState([]);
  const [status, setStatus] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    const q = status ? `?status=${status}` : "";
    api.get(`/fees${q}`).then((d) => setFees(d.fees)).catch((e) => setError(e.message));
  }, [status]);
  useEffect(load, [load]);

  async function generate() {
    setError("");
    try {
      const r = await api.post("/fees/generate", {});
      setMsg(`Generated ${r.created} new fee records for ${r.month}`);
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  const pay = (id) => api.patch(`/fees/${id}/pay`).then(load).catch((e) => setError(e.message));

  const total = fees.filter((f) => f.status !== "paid").reduce((s, f) => s + f.amount, 0);

  return (
    <section>
      <div className="row between">
        <h3>{staff ? "Hostel fees" : "My fees"}</h3>
        <div className="row gap">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            <option value="pending">Pending</option>
            <option value="overdue">Overdue</option>
            <option value="paid">Paid</option>
          </select>
          {staff && <button onClick={generate}>Generate this month</button>}
        </div>
      </div>
      {msg && <p className="muted">{msg}</p>}
      {error && <p className="error">{error}</p>}
      <p className="muted">Outstanding in this view: <strong>₹{total}</strong></p>

      <table className="card">
        <thead>
          <tr>
            {staff && <th>Student</th>}
            <th>Month</th>
            <th>Amount</th>
            <th>Due</th>
            <th>Status</th>
            {staff && <th />}
          </tr>
        </thead>
        <tbody>
          {fees.map((f) => (
            <tr key={f._id}>
              {staff && <td>{f.student?.name} <small className="muted">{f.student?.rollNo}</small></td>}
              <td>{f.month}</td>
              <td>₹{f.amount}</td>
              <td>{new Date(f.dueDate).toLocaleDateString()}</td>
              <td><span className={`pill s-${f.status}`}>{f.status}</span></td>
              {staff && <td>{f.status !== "paid" && <button className="ghost" onClick={() => pay(f._id)}>Mark paid</button>}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {fees.length === 0 && <p className="muted">No fee records.</p>}
    </section>
  );
}
