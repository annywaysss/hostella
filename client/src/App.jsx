import { useEffect, useState, useCallback } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { io } from "socket.io-client";
import { api, getToken, setToken } from "./api.js";
import { homePath } from "./routes.js";
import Bubbles from "./components/Bubbles.jsx";
import Layout from "./components/Layout.jsx";
import Login from "./components/Login.jsx";
import Home from "./components/Home.jsx";
import Dashboard from "./components/Dashboard.jsx";
import Complaints from "./components/Complaints.jsx";
import Outpasses from "./components/Outpasses.jsx";
import Fees from "./components/Fees.jsx";
import Rooms from "./components/Rooms.jsx";
import Mess from "./components/Mess.jsx";
import Visitors from "./components/Visitors.jsx";
import Events from "./components/Events.jsx";
import Assistant from "./components/Assistant.jsx";

const isStaff = (u) => u.role === "warden" || u.role === "admin";

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));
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
  }, [user?._id]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const staff = user ? isStaff(user) : false;

  return (
    <BrowserRouter>
      <Bubbles />
      <div className="app-layer">
        {loading ? (
          <div className="center">Loading…</div>
        ) : !user ? (
          <Login onLogin={setUser} />
        ) : (
          <Routes>
            <Route
              element={
                <Layout
                  user={user}
                  staff={staff}
                  notes={notes}
                  onUserChange={setUser}
                  onClearNotes={() => api.del("/notifications").then(() => setNotes([]))}
                  onLogout={logout}
                />
              }
            >
              <Route path="/home" element={staff ? <Navigate to="/dashboard" replace /> : <Home user={user} />} />
              <Route path="/dashboard" element={staff ? <Dashboard /> : <Navigate to="/home" replace />} />
              <Route path="/complaints" element={<Complaints staff={staff} />} />
              <Route path="/outpass" element={<Outpasses staff={staff} />} />
              <Route path="/fees" element={<Fees staff={staff} user={user} />} />
              <Route path="/rooms" element={<Rooms staff={staff} />} />
              <Route path="/mess" element={<Mess staff={staff} />} />
              <Route path="/visitors" element={<Visitors staff={staff} />} />
              <Route path="/events" element={<Events staff={staff} />} />
              <Route path="/assistant" element={<Assistant staff={staff} />} />
              <Route path="*" element={<Navigate to={homePath(staff)} replace />} />
            </Route>
          </Routes>
        )}

        {toast && (
          <div className="toast">
            <strong>{toast.title}</strong>
            <div>{toast.message}</div>
          </div>
        )}
      </div>
    </BrowserRouter>
  );
}
