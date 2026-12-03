# 🏠 Hostel Management System

A MERN-stack hostel manager with **Redis** (cache, rate limiting, queues, live notifications, OTPs), **scheduled jobs** (BullMQ), **online payments** (Razorpay), **email/SMS** delivery and **AI assistance** (Claude).

## Architecture

```mermaid
flowchart LR
  UI[React + Vite] -->|REST /api| API[Express API]
  UI <-->|Socket.IO| API
  API --> M[(MongoDB)]
  API <--> R[(Redis)]
  R --- Q[BullMQ queues]
  Q --> W[Worker: schedules and email/SMS]
  API -->|HMAC-verified webhook| P[Razorpay]
  API --> AI[Claude API]
  W --> M
```

Redis does the cache, rate limiting, JWT revocation, OTP expiry, webhook dedupe, live-notification pub/sub and the job queues.

## Features

| Area | Students | Warden / Admin |
|---|---|---|
| Rooms | See rooms and free beds | Create rooms, allot / vacate beds |
| Complaints | Raise issues, track status | Triage queue, assign, resolve |
| Outpass | Request, track | Approve / reject, mark left / returned |
| Fees | See dues, **pay online (Razorpay)** | Generate monthly fees, mark paid (cash) |
| Mess | Weekly menu, **skip a meal** before the cutoff | Edit menu, see today's headcount |
| Visitors | Pre-register a visitor, get a **6-digit OTP** | Check visitors in at the gate with the OTP |
| Events | RSVP to parties and festivals, browse the photo gallery, upload photos of past events | Create and delete events, remove any photo |
| AI assistant | Ask hostel questions | Weekly AI digest |
| Dashboard | – | Occupancy, open/urgent complaints, overdue returns, fees |
| Notifications | Live push + history + email/SMS prefs | Urgent complaints, new requests, overdue students |

## Where Redis is used

| Use | How |
|---|---|
| Response cache | Room list, dashboard stats, mess menu/headcount, AI answers. Write routes invalidate by key prefix |
| Rate limiting | Fixed-window counters: login/register, complaints, AI chat, payment orders, visitor creation |
| Session revocation | Logout puts the token id in a denylist until it expires |
| Visitor OTPs | Only a salted hash is stored, with a **TTL** that ends 2h after the expected arrival. Single use, 5 wrong tries then a 15-min lock |
| Webhook dedupe | `SET NX` on the Razorpay event id so retried deliveries are processed once |
| Job queue | BullMQ stores schedules, retries and job state in Redis |
| Notifications | Per-user capped list + pub/sub channel, forwarded to the browser via Socket.IO |

## Scheduled jobs (Asia/Kolkata)

| Job | When | What |
|---|---|---|
| `generate-fees` | 1st of month, 00:05 | Creates a fee record per student (idempotent) |
| `fee-reminders` | Daily 09:00 | Marks past-due fees overdue, notifies students (max once/day each) |
| `overdue-outpasses` | Every 15 min | Flags students past their return time, notifies student + wardens once |
| `weekly-summary` | Monday 08:00 | AI digest of the week for wardens |
| `mess-reminder` | Daily 18:00 | Tells students tomorrow's menu |
| `expire-visitors` | Every 30 min | Expires visitors who never showed up |
| `event-reminders` | Hourly | Emails RSVP’d students about events starting within 24h (once) |
| `deliver-notification` / `send-sms` | On demand | Email/SMS sending, retried 3× with backoff |

## Online payments (Razorpay)

1. Student clicks **Pay online** → `POST /api/payments/orders` creates a Razorpay order. The **amount comes from the database**, never from the browser.
2. Razorpay Checkout opens in the browser and the student pays.
3. Razorpay calls `POST /api/payments/webhook`. The server verifies the **HMAC signature over the raw body**, ignores duplicate event ids, checks the paid amount equals the billed amount, then runs the same `markFeePaid` logic the warden's cash button uses.

Setup (use **test mode** keys):

1. Put `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and a `RAZORPAY_WEBHOOK_SECRET` of your choice in `server/.env`.
2. In the Razorpay dashboard add a webhook with that same secret, events `payment.captured` and `order.paid`, pointing to `https://<public-url>/api/payments/webhook`. For local development expose port 5000 with a tunnel such as ngrok or cloudflared.

Without keys the "Pay online" button is simply hidden.

## Email and SMS

`notifyUser` always stores the in-app notification, then queues email/SMS jobs for the types listed in `CHANNEL_RULES` (`server/src/services/notify.js`). Fee reminders, outpass decisions and overdue alerts also go by email and SMS; low-value ones such as the mess menu stay in-app.

- **Email**: set `SMTP_HOST` (+ `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`). Any SMTP provider works (Gmail app password, Mailtrap, SES…).
- **SMS**: set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`. Visitor OTPs are also texted to the visitor.
- Users choose channels from the 🔔 panel (email on by default, SMS off until they opt in and add a number).
- Unconfigured channels are skipped silently, so nothing needs setting up to run the app.

## Mess and visitors

- **Mess**: wardens enter a menu per day. Students can skip a meal until `MEAL_CUTOFF_HOURS` (default 3) before it starts; the kitchen sees *students − skipped* per meal.
- **Visitors**: students register a visitor for 4:00–7:00 PM (hostel rule) up to 7 days ahead and get an OTP shown once. At the gate the warden enters it. Wrong codes are counted, the OTP is single-use and expires on its own.

## AI features

- **Complaint triage**: Claude assigns category + priority + one-line summary (e.g. "sparks from socket" → electricity / urgent). Falls back to keyword rules if the AI call fails or no key is set.
- **AI assistant**: with an `ANTHROPIC_API_KEY` it answers any question (studies, coding, careers, wellbeing, everyday life), remembers the last few turns, and uses the hostel's rules for hostel questions. Without a key it answers hostel questions from keyword rules and says so for everything else. Limited to 30 questions per user per hour.
- **Weekly digest**: summarises complaints, overdue returns and fees for the warden.

Triage and the digest work without an API key (rule-based fallbacks); open-ended answers need the key.

## Screens and design

Every feature has its own screen and URL (React Router): `/home` (students) or `/dashboard` (staff), `/complaints`, `/outpass`, `/fees`, `/rooms`, `/mess`, `/visitors`, `/events`, `/assistant`. A sidebar switches between them (a scrollable menu on phones). Only the home/dashboard screen has the big greeting banner; every other screen has a slim header.

The look is a soft blue theme with frosted-glass cards and floating bubbles behind every screen (`Bubbles.jsx`, pure CSS, disabled automatically for people who prefer reduced motion). Screen titles, icons and banner photos are defined in one place: `client/src/routes.js`.

Photos come from [Unsplash](https://unsplash.com/license) and are linked directly (nothing is stored in the repo). To swap one, change its id in `PHOTOS` in `routes.js`. If a photo fails to load, the blue gradient behind it still looks fine.

## Quick start

Requirements: Node 22+, Docker (for Mongo + Redis).

```powershell
# 1. Start MongoDB and Redis
docker compose up -d

# 2. Backend
cd server
copy .env.example .env      # then edit JWT_SECRET (and any optional keys)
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

## Tests

Vitest + Supertest, running against a **real** MongoDB and Redis (the same ones from `docker compose up -d`).

```powershell
cd server
npm test
```

- Uses database `hostel_test` and Redis db `1`, so your dev data is never touched. The setup file **refuses to run** against any database whose name doesn't end in `_test` or against Redis db 0. Override with `TEST_MONGO_URI` / `TEST_REDIS_URL`.
- Razorpay and Twilio/SMTP are never called: HTTP is stubbed and the channel layer is mocked.
- CI (`.github/workflows/ci.yml`) runs the same suite on every push and pull request with Mongo and Redis service containers, and also builds the client.

What is covered: auth and RBAC, room allotment races, complaint triage, the outpass lifecycle and overdue job, fee generation and reminders, Razorpay order + webhook (bad/tampered signatures, replays, amount mismatch, unknown orders), email/SMS routing and preferences, mess cutoffs and headcounts, and the visitor OTP flow (expiry, lockout, single use).

## Project structure

```
server/src
  config/       env, mongo, redis connections
  models/       User, Room, Complaint, Outpass, Fee, MessMenu, MealOptOut, Visitor
  middleware/   auth (JWT + roles), rateLimit (Redis), validate (zod)
  routes/       auth, rooms, complaints, outpass, fees, payments, mess, visitors,
                dashboard, assistant, notifications
  services/     cache, ai, notify, channels (email/SMS), razorpay, fees
  jobs/         queue (schedules), worker, handlers (the actual job logic)
  utils/        IST time helpers
  socket.js     Redis pub/sub → Socket.IO
server/test     Vitest + Supertest suites
client/src      React (Vite) — one component per tab
```

## API overview

All routes are under `/api` and need `Authorization: Bearer <token>` except register/login and the Razorpay webhook.

```
POST /auth/register | /auth/login | /auth/logout      GET /auth/me      PATCH /auth/me/prefs
GET  /rooms?available=true        POST /rooms         POST /rooms/:id/allot | /vacate
POST /complaints                  GET  /complaints    PATCH /complaints/:id
POST /outpasses                   GET  /outpasses     PATCH /outpasses/:id/decision | /out | /return
GET  /fees                        POST /fees/generate PATCH /fees/:id/pay
GET  /payments/config             POST /payments/orders       POST /payments/webhook (Razorpay)
GET  /mess/menu                   PUT  /mess/menu/:date       GET /mess/counts
GET|POST /mess/optouts            DELETE /mess/optouts/:date/:meal
POST /visitors                    GET  /visitors      POST /visitors/:id/otp | /check-in
PATCH /visitors/:id/check-out     DELETE /visitors/:id
GET  /dashboard/stats             (staff only)
POST /assistant/chat              GET|POST /assistant/weekly-summary
GET|DELETE /notifications
```

## Ideas for next steps

- Refunds and payment receipts (PDF) for Razorpay payments
- Push notifications (web push / FCM) as another channel
- Browser end-to-end tests (Playwright) for the React UI
- Deploy: container image + managed Mongo/Redis

## Events and gallery

Staff create events (party, festival, cultural, sports, movie...) with an optional capacity; students RSVP (capacity is enforced atomically, so the last spot can't be double-booked). Past events appear in the **Gallery**, where students (once the event has started) and staff upload photos, up to 6 per request, 5 MB each (`MAX_UPLOAD_MB`). Uploads are verified by their real file signature (JPG/PNG/GIF/WebP), stored under random names in `UPLOAD_DIR` (default `server/uploads`, git-ignored) and served from `/uploads`. Only the uploader or staff can delete a photo. API: `GET /events?when=upcoming|past`, `GET /events/gallery`, `POST/PATCH/DELETE /events`, `POST/DELETE /events/:id/rsvp`, `POST /events/:id/photos`, `DELETE /events/photos/:photoId`.
