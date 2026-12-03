import { NavLink, Outlet, useLocation } from "react-router-dom";
import { PAGES, pagesFor, photo, hasBanner } from "../routes.js";
import Notifications from "./Notifications.jsx";

const initials = (name = "") =>
  name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();

export default function Layout({ user, staff, notes, onClearNotes, onUserChange, onLogout }) {
  const { pathname } = useLocation();
  const page = PAGES.find((p) => pathname.startsWith(p.path));
  const first = user.name.split(" ")[0];
  const banner = hasBanner(page);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="shell">
      <aside className="sidebar glass">
        <div className="brand">
          <span className="brand-logo">🏠</span>
          <div>
            <strong>Hostella</strong>
            <small>Hostel Manager</small>
          </div>
        </div>

        <nav className="nav">
          {pagesFor(staff).map((p) => (
            <NavLink key={p.path} to={p.path} className={({ isActive }) => (isActive ? "nav-item active" : "nav-item")}>
              <span className="nav-icon">{p.icon}</span>
              {p.label}
            </NavLink>
          ))}
        </nav>

        <div className="user-chip">
          <span className="avatar">{initials(user.name)}</span>
          <div className="user-meta">
            <strong>{user.name}</strong>
            <small>
              {user.role}
              {user.room?.number && ` · Room ${user.room.number}`}
            </small>
          </div>
          <button className="ghost small-btn" onClick={onLogout} title="Log out">
            ⎋
          </button>
        </div>
      </aside>

      <div className="content">
        {/* Slim header on every screen. The big greeting banner below is for the home screens only. */}
        <header className="page-head">
          {banner ? (
            <span className="crumb">{page?.label}</span>
          ) : (
            <div className="page-head-text">
              <span className="page-head-icon">{page?.icon}</span>
              <div>
                <h1>{page?.title}</h1>
                <p>{page?.subtitle}</p>
              </div>
            </div>
          )}
          <Notifications notes={notes} user={user} onUserChange={onUserChange} onClear={onClearNotes} />
        </header>

        {banner && (
          <section
            key={`banner-${page.path}`}
            className="banner"
            style={{
              backgroundImage: `linear-gradient(105deg, rgba(18,52,110,0.82) 0%, rgba(60,120,230,0.45) 55%, rgba(120,180,255,0.15) 100%), url(${photo(page.photo)})`,
            }}
          >
            <div className="banner-text">
              <h1>{`${greeting}, ${first}`}</h1>
              <p>{page.subtitle}</p>
            </div>
          </section>
        )}

        <main className="page" key={`page-${pathname}`}>
          <Outlet />
        </main>
        <footer className="footnote">
          Photos by <a href="https://unsplash.com" target="_blank" rel="noreferrer">Unsplash</a> contributors
        </footer>
      </div>
    </div>
  );
}
