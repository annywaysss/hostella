import { useEffect, useState, useCallback } from "react";
import { api } from "../api.js";

const MEALS = ["breakfast", "lunch", "snacks", "dinner"];
const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const dayLabel = (d) =>
  new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

export default function Mess({ staff }) {
  const [menu, setMenu] = useState([]);
  const [optOuts, setOptOuts] = useState([]);
  const [cutoff, setCutoff] = useState(3);
  const [counts, setCounts] = useState(null);
  const [editing, setEditing] = useState(null); // date being edited
  const [draft, setDraft] = useState({});
  const [error, setError] = useState("");

  const from = istToday();

  const load = useCallback(() => {
    api.get(`/mess/menu?from=${from}&days=7`).then((d) => setMenu(d.menu)).catch((e) => setError(e.message));
    if (staff) api.get(`/mess/counts?date=${from}`).then((d) => setCounts(d.counts)).catch(() => {});
    else
      api.get("/mess/optouts").then((d) => {
        setOptOuts(d.optOuts);
        setCutoff(d.cutoffHours);
      }).catch(() => {});
  }, [from, staff]);
  useEffect(load, [load]);

  const skipped = (date, meal) => optOuts.some((o) => o.date === date && o.meal === meal);

  async function toggle(date, meal) {
    setError("");
    try {
      if (skipped(date, meal)) await api.del(`/mess/optouts/${date}/${meal}`);
      else await api.post("/mess/optouts", { date, meal });
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  function startEdit(day) {
    setEditing(day.date);
    setDraft(Object.fromEntries(MEALS.map((m) => [m, day[m].join(", ")])));
  }

  async function saveMenu() {
    setError("");
    const body = Object.fromEntries(
      MEALS.map((m) => [m, draft[m].split(",").map((x) => x.trim()).filter(Boolean)])
    );
    try {
      await api.put(`/mess/menu/${editing}`, body);
      setEditing(null);
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <section>
      {error && <p className="error">{error}</p>}

      {staff && counts && (
        <div className="card">
          <h3>Today's headcount ({counts.totalStudents} students)</h3>
          <div className="grid">
            {counts.meals.map((m) => (
              <div key={m.meal} className="stat">
                <div className="stat-value">{m.expected}</div>
                <div className="muted">{m.meal} · {m.skipped} skipping</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!staff && (
        <p className="muted small">
          Not eating? Tap <strong>Skip</strong> at least {cutoff}h before the meal so the kitchen cooks less.
        </p>
      )}

      {menu.map((day) => (
        <div key={day.date} className="card">
          <div className="row between">
            <strong>{dayLabel(day.date)}{day.date === from && " (today)"}</strong>
            {staff && editing !== day.date && (
              <button className="ghost" onClick={() => startEdit(day)}>Edit menu</button>
            )}
          </div>

          {editing === day.date ? (
            <>
              {MEALS.map((m) => (
                <label key={m}>
                  {m} (comma separated)
                  <input value={draft[m]} onChange={(e) => setDraft({ ...draft, [m]: e.target.value })} />
                </label>
              ))}
              <div className="row gap">
                <button onClick={saveMenu}>Save</button>
                <button className="ghost" onClick={() => setEditing(null)}>Cancel</button>
              </div>
            </>
          ) : (
            <table>
              <tbody>
                {MEALS.map((m) => (
                  <tr key={m}>
                    <td style={{ width: 100 }}><strong>{m}</strong></td>
                    <td>{day[m].length ? day[m].join(", ") : <span className="muted">—</span>}</td>
                    {!staff && (
                      <td style={{ width: 90 }}>
                        <button className={skipped(day.date, m) ? "ghost" : "danger"} onClick={() => toggle(day.date, m)}>
                          {skipped(day.date, m) ? "Undo" : "Skip"}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
    </section>
  );
}
