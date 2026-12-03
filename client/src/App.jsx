import { useEffect, useState, useCallback } from "react";
import { io } from "socket.io-client";
import { api, getToken, setToken } from "./api.js";
import Login from "./components/Login.jsx";
import Complaints from "./components/Complaints.jsx";
import Outpasses from "./components/Outpasses.jsx";
import Fees from "./components/Fees.jsx";
import Rooms from "./components/Rooms.jsx";
import Assistant from "./components/Assistant.jsx";
import Mess from "./components/Mess.jsx";
import Visitors from "./components/Visitors.jsx";
import Dashboard from "./components/Dashboard.jsx";
import Notifications from "./components/Notifications.jsx";

const isStaff = (u) => u.role === "warden" || u.role === "admin";

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));
  const [tab, setTab] = useState("complaints");
  const [notes, setNotes] = useState([]);
  const [toast, setToast] = useState(null);

  // Restore session on refresh
  useEffect(() => {
    if (!getToken()) return;
    api
      .get("/auth/me")
      .then((d) => setUser(d.user))
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  // Load stored notifications and listen for live ones
  useEffect(() => {
    if (!user) return;
    api.get("/notifications").then((d) => setNotes(d.notifications)).catch(() => {});

    const socket = io({ auth: { token: getToken() } });
    socket.on("notification", (n) => {
      setNotes((prev) => [n, ...prev].slice(0, 50));
      setToast(n);
      setTimeout(() => setToast(null), 4000);
    });
    return () => socket.disconnect();
  }, [user]);

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      /* token may already be invalid */
    }
    setToken(null);
    setUser(null);
    setNotes([]);
  }, []);

  if (loading) return <div className="center">Loading…</div>;
  if (!user) return <Login onLogin={setUser} />;

  const staff = isStaff(user);
  const tabs = [
    ...(staff ? [["dashboard", "Dashboard"]] : []),
    ["complaints", "Complaints"],
    ["outpass", "Outpass"],
    ["fees", "Fees"],
    ["rooms", "Rooms"],
    ["mess", "Mess"],
    ["visitors", "Visitors"],
    ["assistant", "AI Assistant"],
  ];
  const active = tabs.some(([k]) => k === tab) ? tab : tabs[0][0];

  return (
    <div className="app">
      <header className="topbar">
        <h1>🏠 Hostel Manager</h1>
        <div className="topbar-right">
          <Notifications
            notes={notes}
            user={user}
            onUserChange={setUser}
            onClear={() => api.del("/notifications").then(() => setNotes([]))}
          />
          <span className="who">
            {user.name} <em>({user.role})</em>
            {user.room?.number && <> · Room {user.room.number}</>}
          </span>
          <button className="ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      <nav className="tabs">
        {tabs.map(([key, label]) => (
          <button key={key} className={active === key ? "tab active" : "tab"} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>

      <main>
        {active === "dashboard" && <Dashboard />}
        {active === "complaints" && <Complaints user={user} staff={staff} />}
        {active === "outpass" && <Outpasses staff={staff} />}
        {active === "fees" && <Fees staff={staff} user={user} />}
        {active === "rooms" && <Rooms staff={staff} />}
        {active === "mess" && <Mess staff={staff} />}
        {active === "visitors" && <Visitors staff={staff} />}
        {active === "assistant" && <Assistant staff={staff} />}
      </main>

      {toast && (
        <div className="toast">
          <strong>{toast.title}</strong>
          <div>{toast.message}</div>
        </div>
      )}
    </div>
  );
}
