# 🏠 Hostel Management System

A MERN-stack hostel manager with **Redis** (cache, rate limiting, queues, live notifications), **scheduled jobs** (BullMQ) and **AI assistance** (Claude).

## Features

| Area | Students | Warden / Admin |
|---|---|---|
| Rooms | See rooms and free beds | Create rooms, allot / vacate beds |
| Complaints | Raise issues, track status | Triage queue, assign, resolve |
| Outpass | Request, track | Approve / reject, mark left / returned |
| Fees | See own dues | Generate monthly fees, mark paid |
| AI assistant | Ask hostel questions | Weekly AI digest |
| Dashboard | – | Occupancy, open/urgent complaints, overdue returns, fees |
| Notifications | Live push + history | Urgent complaints, new requests, overdue students |

## Where Redis is used

| Use | How |
|---|---|
| Response cache | Room list (120s), dashboard stats (60s), AI answers. Write routes invalidate by key prefix |
| Rate limiting | Fixed-window counters: login/register (10/min), complaints (10/h), AI chat (30/h) |
| Session revocation | Logout puts the token id in a denylist until it expires |
| Job queue | BullMQ stores the schedules and job state in Redis |
| Notifications | Per-user capped list + pub/sub channel, forwarded to the browser via Socket.IO |

## Scheduled jobs (Asia/Kolkata)

| Job | When | What |
|---|---|---|
| `generate-fees` | 1st of month, 00:05 | Creates a fee record per student (idempotent) |
| `fee-reminders` | Daily 09:00 | Marks past-due fees overdue, notifies students (max once/day each) |
| `overdue-outpasses` | Every 15 min | Flags students past their return time, notifies student + wardens once |
| `weekly-summary` | Monday 08:00 | AI digest of the week for wardens |

## AI features

- **Complaint triage**: Claude assigns category + priority + one-line summary (e.g. "sparks from socket" → electricity / urgent). Falls back to keyword rules if the AI call fails or no key is set.
- **Hostel chatbot**: answers from the hostel's rules/timings.
- **Weekly digest**: summarises complaints, overdue returns and fees for the warden.

All AI features work without an API key (using the rule-based fallbacks), so you can run the project immediately.

## Quick start

Requirements: Node 18+, Docker (for Mongo + Redis).

```powershell
# 1. Start MongoDB and Redis
docker compose up -d

# 2. Backend
cd server
copy .env.example .env      # then edit JWT_SECRET (and ANTHROPIC_API_KEY if you have one)
npm install
npm run seed                # demo data (WIPES the "hostel" database)
npm run dev                 # http://localhost:5000

# 3. Frontend (new terminal)
cd client
npm install
npm run dev                 # http://localhost:5173
```

### Demo logins (password `password123`)

- Warden: `warden@hostel.test`
- Admin: `admin@hostel.test`
- Students: `student1@hostel.test` … `student8@hostel.test` (students 1–4 already have rooms)

## Project structure

```
server/src
  config/       env, mongo, redis connections
  models/       User, Room, Complaint, Outpass, Fee
  middleware/   auth (JWT + roles), rateLimit (Redis), validate (zod)
  routes/       auth, rooms, complaints, outpass, fees, dashboard, assistant, notifications
  services/     cache (read-through), ai (Claude + fallbacks), notify (Redis list + pub/sub)
  jobs/         queue (schedules), worker, handlers (the actual job logic)
  socket.js     Redis pub/sub → Socket.IO
client/src      React (Vite) — one component per tab
```

## API overview

All routes are under `/api` and need `Authorization: Bearer <token>` except register/login.

```
POST /auth/register | /auth/login | /auth/logout      GET /auth/me
GET  /rooms?available=true        POST /rooms         POST /rooms/:id/allot | /vacate
POST /complaints                  GET  /complaints    PATCH /complaints/:id
POST /outpasses                   GET  /outpasses     PATCH /outpasses/:id/decision | /out | /return
GET  /fees                        POST /fees/generate PATCH /fees/:id/pay
GET  /dashboard/stats             (staff only)
POST /assistant/chat              GET|POST /assistant/weekly-summary
GET|DELETE /notifications
```

## Ideas for next steps

- Payment gateway (Razorpay) webhook that calls the fee "pay" logic
- Email/SMS delivery in `notifyUser` alongside the in-app push
- Mess menu + meal opt-out, visitor log with OTP (Redis TTL)
- Tests (Vitest/Supertest) and CI
