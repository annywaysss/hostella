import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";

export default function Assistant({ staff }) {
  const [msgs, setMsgs] = useState([
    { from: "bot", text: "Hi! Ask me about hostel rules, mess timings, fees or outpasses." },
  ]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [digest, setDigest] = useState(null);
  const chatRef = useRef(null);

  // Scroll only the chat box, never the whole page
  useEffect(() => {
    const el = chatRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [msgs]);
  useEffect(() => {
    if (staff) api.get("/assistant/weekly-summary").then((d) => setDigest(d.digest)).catch(() => {});
  }, [staff]);

  async function send(e) {
    e.preventDefault();
    const question = q.trim();
    if (!question) return;
    setQ("");
    setMsgs((m) => [...m, { from: "me", text: question }]);
    setBusy(true);
    try {
      // Send recent turns so follow-up questions make sense (must start with a user turn)
      const history = msgs
        .filter((m) => !m.text.startsWith("⚠️"))
        .map((m) => ({ role: m.from === "me" ? "user" : "assistant", content: m.text.slice(0, 2000) }))
        .slice(-8);
      while (history.length && history[0].role !== "user") history.shift();
      const { answer } = await api.post("/assistant/chat", { question, history });
      setMsgs((m) => [...m, { from: "bot", text: answer }]);
    } catch (err) {
      setMsgs((m) => [...m, { from: "bot", text: `⚠️ ${err.message}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      {staff && (
        <div className="card">
          <div className="row between">
            <h3>Weekly digest</h3>
            <button className="ghost" onClick={() => api.post("/assistant/weekly-summary").then((d) => setDigest(d.digest))}>
              Generate now
            </button>
          </div>
          {digest ? (
            <>
              <pre className="digest">{digest.text}</pre>
              <small className="muted">Generated {new Date(digest.generatedAt).toLocaleString()} (also runs every Monday 8 AM)</small>
            </>
          ) : (
            <p className="muted">No digest yet.</p>
          )}
        </div>
      )}

      <div className="card chat" ref={chatRef}>
        {msgs.map((m, i) => (
          <div key={i} className={`bubble ${m.from}`}>{m.text}</div>
        ))}
        {busy && <div className="bubble bot">…</div>}
      </div>
      <form className="row gap" onSubmit={send}>
        <input style={{ flex: 1 }} placeholder="e.g. What time does the gate close?" value={q} onChange={(e) => setQ(e.target.value)} />
        <button disabled={busy}>Ask</button>
      </form>
    </section>
  );
}
