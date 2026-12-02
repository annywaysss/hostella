import { useEffect, useState, useCallback } from "react";
import { api } from "../api.js";

export default function Rooms({ staff }) {
  const [rooms, setRooms] = useState([]);
  const [students, setStudents] = useState([]);
  const [onlyFree, setOnlyFree] = useState(false);
  const [newRoom, setNewRoom] = useState({ number: "", floor: 1, capacity: 2 });
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api.get(`/rooms?available=${onlyFree}`).then((d) => setRooms(d.rooms)).catch((e) => setError(e.message));
    if (staff) api.get("/rooms/unallotted/students").then((d) => setStudents(d.students)).catch(() => {});
  }, [onlyFree, staff]);
  useEffect(load, [load]);

  const run = (p) => p.then(load).catch((e) => setError(e.message));

  return (
    <section>
      {staff && (
        <form
          className="card row gap"
          onSubmit={(e) => {
            e.preventDefault();
            setError("");
            run(api.post("/rooms", { number: newRoom.number, floor: Number(newRoom.floor), capacity: Number(newRoom.capacity) }));
            setNewRoom({ ...newRoom, number: "" });
          }}
        >
          <input placeholder="Room no" value={newRoom.number} onChange={(e) => setNewRoom({ ...newRoom, number: e.target.value })} required />
          <input type="number" min="0" placeholder="Floor" value={newRoom.floor} onChange={(e) => setNewRoom({ ...newRoom, floor: e.target.value })} />
          <input type="number" min="1" max="6" placeholder="Beds" value={newRoom.capacity} onChange={(e) => setNewRoom({ ...newRoom, capacity: e.target.value })} />
          <button>Add room</button>
        </form>
      )}

      {error && <p className="error">{error}</p>}
      <label className="row gap">
        <input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} /> Only rooms with free beds
      </label>

      <div className="grid">
        {rooms.map((r) => (
          <div key={r._id} className="card">
            <div className="row between">
              <strong>Room {r.number}</strong>
              <span className={`pill ${r.available === 0 ? "urgent" : "low"}`}>{r.occupants.length}/{r.capacity}</span>
            </div>
            <small className="muted">Floor {r.floor} · {r.type}</small>
            <ul>
              {r.occupants.map((o) => (
                <li key={o._id}>
                  {o.name}
                  {staff && (
                    <button className="link" onClick={() => run(api.post(`/rooms/${r._id}/vacate`, { studentId: o._id }))}>
                      remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {staff && r.available > 0 && students.length > 0 && (
              <select defaultValue="" onChange={(e) => e.target.value && run(api.post(`/rooms/${r._id}/allot`, { studentId: e.target.value }))}>
                <option value="">+ Allot student…</option>
                {students.map((s) => (
                  <option key={s._id} value={s._id}>{s.name} ({s.rollNo || "—"})</option>
                ))}
              </select>
            )}
          </div>
        ))}
      </div>
      {rooms.length === 0 && <p className="muted">No rooms.</p>}
    </section>
  );
}
