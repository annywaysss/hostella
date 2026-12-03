import { useEffect, useState, useCallback } from "react";
import { api } from "../api.js";

// Razorpay's checkout script is only loaded when a student actually pays
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = resolve;
    s.onerror = () => reject(new Error("Could not load the payment window"));
    document.body.appendChild(s);
  });
}

export default function Fees({ staff, user }) {
  const [fees, setFees] = useState([]);
  const [status, setStatus] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [online, setOnline] = useState(false);

  const load = useCallback(() => {
    const q = status ? `?status=${status}` : "";
    api.get(`/fees${q}`).then((d) => setFees(d.fees)).catch((e) => setError(e.message));
  }, [status]);
  useEffect(load, [load]);
  useEffect(() => {
    if (!staff) api.get("/payments/config").then((c) => setOnline(c.enabled)).catch(() => {});
  }, [staff]);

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

  async function payOnline(fee) {
    setError("");
    setMsg("");
    try {
      const order = await api.post("/payments/orders", { feeId: fee._id });
      await loadCheckout();
      const rzp = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: "Hostel Manager",
        description: `Hostel fee ${fee.month}`,
        prefill: { name: user?.name, email: user?.email },
        // The webhook marks the fee as paid on the server; we just refresh a few times
        handler: () => {
          setMsg("Payment received. Updating your fee status…");
          [1500, 4000, 8000].forEach((ms) => setTimeout(load, ms));
        },
      });
      rzp.on("payment.failed", (r) => setError(r.error?.description || "Payment failed"));
      rzp.open();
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
            <th />
          </tr>
        </thead>
        <tbody>
          {fees.map((f) => (
            <tr key={f._id}>
              {staff && <td>{f.student?.name} <small className="muted">{f.student?.rollNo}</small></td>}
              <td>{f.month}</td>
              <td>₹{f.amount}</td>
              <td>{new Date(f.dueDate).toLocaleDateString()}</td>
              <td>
                <span className={`pill s-${f.status}`}>{f.status}</span>
                {f.paymentMethod && <small className="muted"> {f.paymentMethod}</small>}
              </td>
              <td>
                {staff && f.status !== "paid" && <button className="ghost" onClick={() => pay(f._id)}>Mark paid (cash)</button>}
                {!staff && online && f.status !== "paid" && <button onClick={() => payOnline(f)}>Pay online</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {fees.length === 0 && <p className="muted">No fee records.</p>}
    </section>
  );
}
