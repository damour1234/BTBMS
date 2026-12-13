# 🚌 BTBMS — Bus Ticket Booking and Management System

**Rwanda Express Transport Company** — a web-based system for online bus ticket booking, seat reservation, payments and electronic tickets, with administrator and ticket-officer management tools.

Built with **React.js** (frontend), **Node.js + Express.js** (backend), and **MySQL** (database), developed for a Software Development practical examination.

---

## 1. Features

| Area | What works |
|---|---|
| **Accounts** | Passenger registration (always created as *passenger* — no privilege escalation), login/logout, bcrypt-hashed passwords, JWT sessions, role-based access (admin / officer / passenger), protected pages & APIs |
| **Search** | Public trip search by departure, destination and date; live seat availability per trip |
| **Seat selection** | Visual seat map per schedule. **Duplicate-seat prevention**: app-level check + MySQL `UNIQUE(schedule_id, seat_id)` on `booking_seats`. The same physical seat can be booked on *different* trips |
| **Booking** | Unique booking reference (`BK-…`), one or more seats, total = price × seats, booking history, cancellation of unpaid bookings (frees seats) |
| **Payments** | Simulated Mobile Money / Bank / Cash. Payment is *verified* against the booking total before a ticket is issued; wrong amounts fail and leave the booking pending. Admins/officers can verify/refund |
| **E-tickets** | Generated **only after successful payment**: ticket number, passenger, phone, bus, route, date/time, seat, amount paid + QR code. View / print / download |
| **Admin** | Dashboard (passengers, buses, routes, schedules, bookings, revenue, recent bookings); full CRUD for buses, routes, schedules, users; bookings & payments management; ticket lookup |
| **Ticket officer** | Walk-in passenger booking, seat allocation, cash/Mobile Money recording, ticket printing |
| **Reports** | Daily / weekly / monthly booking reports, revenue (by method & day), tickets sold per bus, passenger report, schedule report, cancelled bookings — filterable by date and exportable to CSV |

## 2. Tech stack

- **Frontend:** React 18, React Router 6, Axios, Vite, custom responsive CSS, `qrcode.react`
- **Backend:** Node.js, Express 4, `mysql2` (parameterized queries), `bcryptjs`, `jsonwebtoken`, `dotenv`, `cors`
- **Database:** MySQL (`bus_ticket_db`) — see `database/bus_ticket_db.sql`
- **Testing:** Node built-in test runner (`backend/tests/api.test.js`, 17 integration tests)

## 3. Project structure

```text
BTBMS/
├── frontend/                 # React (Vite)
│   ├── src/
│   │   ├── pages/            # Public, Passenger, Admin, Officer pages
│   │   ├── components/ui.jsx # Spinner, alerts, badges, modals…
│   │   ├── layouts/          # Public nav, passenger/admin/officer shells
│   │   ├── context/          # Auth provider (JWT in localStorage)
│   │   ├── services/         # axios instance, formatters
│   │   ├── main.jsx          # Routes (role-protected)
│   │   └── index.css
│   └── vite.config.js        # dev proxy /api -> localhost:5000
├── backend/                  # Express API
│   ├── controllers/          # auth, buses, routes, schedules, seats, bookings, payments, reports
│   ├── middleware/auth.js    # protect + restrictTo (RBAC)
│   ├── models/store.js       # MySQL store + file-store fallback (same interface)
│   ├── services/             # helpers, seeder
│   ├── tests/api.test.js
│   ├── app.js / server.js
│   └── .env.example
├── database/
│   └── bus_ticket_db.sql     # schema + seed (9 tables, FKs, unique seat guard)
└── README.md
```

## 4. Quick start

### Prerequisites
- Node.js 18+ (`node -v`)
- MySQL 8 / XAMPP (for the real MySQL mode) — **or run without MySQL** using the built-in file store (see below)

### Option A — No MySQL needed (fastest demo)
The backend automatically falls back to a JSON file store (`backend/data/store.json`, git-ignored) when MySQL is unreachable, and seeds demo data on first run. All screens and flows work identically.

```bash
# terminal 1 — backend
cd backend
npm install
cp .env.example .env        # optional; defaults already work
npm start                   # http://localhost:5000

# terminal 2 — frontend
cd frontend
npm install
npm run dev                 # http://localhost:5173  (proxies /api to the backend)
```

Open **http://localhost:5173**, log in with a demo account (below), and book a trip.

> To reset demo data: stop the backend, delete `backend/data/store.json`, start again.

### Option B — Real MySQL (exam-exact setup)
1. Start MySQL (e.g. XAMPP → MySQL).
2. Create & import the database — either:
   - `mysql -u root -p < database/bus_ticket_db.sql`, or
   - phpMyAdmin → Import → choose `database/bus_ticket_db.sql`.
3. Configure the backend:
   ```bash
   cd backend
   cp .env.example .env
   # edit .env: DB_MODE=mysql, DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME=bus_ticket_db, JWT_SECRET=…
   npm install
   npm start
   ```
   The schema is also auto-created by the app (`CREATE TABLE IF NOT EXISTS`) and demo data is seeded idempotently; importing the SQL file additionally loads sample routes/schedules and bus seats.
4. Frontend as above (`npm run dev`), or `npm run build` + `npm run preview`.

**Production frontend → backend:** set `VITE_API_URL` in `frontend/.env` (see `frontend/.env.example`); it must point at the deployed backend origin.

## 5. Demo accounts (password `123456` for all)

| Role | Email |
|---|---|
| Administrator | `admin@btbms.rw` |
| Ticket Officer | `officer@btbms.rw` |
| Passenger | `passenger@btbms.rw` |

New passengers can also self-register from the **Register** page.

## 6. How to demo it (5 minutes)

1. **Passenger:** Register → Search buses (e.g. Kigali → Musanze) → Select seats → Pay exact amount → E-ticket with QR appears.
2. **Duplicate-seat proof:** open the same trip in a second browser/incognito (different account), try to book the same seat → rejected with “already booked for this trip”. Book the same *seat number* on a *different date* → allowed.
3. **Payment guard:** pay a wrong amount → payment fails, no ticket, booking stays pending.
4. **Officer:** log in as officer → New walk-in booking → enter passenger name → record Cash payment → Print ticket.
5. **Admin:** dashboard totals update; Reports → Revenue / Daily → Export CSV.

## 7. API reference

Base URL: `http://localhost:5000/api` · Auth: `Authorization: Bearer <JWT>` (from login/register).

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register` | public | Register passenger |
| POST | `/auth/login` | public | Log in |
| GET / PUT | `/auth/me` | logged in | View / update own profile |
| GET / POST / PUT / DELETE | `/users`, `/users/:id` | admin | Manage users & roles |
| GET / POST / PUT / DELETE | `/buses`, `/buses/:id` | public read · admin write | Bus fleet (seats auto-generated from capacity) |
| GET | `/buses/:id/seats` | public | Physical seats of a bus |
| GET / POST / PUT / DELETE | `/routes`, `/routes/:id` | public read · admin write | Routes & prices |
| GET | `/schedules?departure=&destination=&date=&from=&to=&routeId=&busId=&status=` | public | Search trips (with availability) |
| POST / PUT / DELETE | `/schedules`, `/schedules/:id` | admin | Create/update/delete trips |
| POST | `/schedules/:id/cancel` | admin | Cancel a trip |
| GET | `/schedules/:id/seats` | public | Seat map for a trip (available/booked) |
| POST | `/bookings` `{scheduleId, seatIds[]}` | logged in | Create booking (staff may add `passengerId`/`passengerName`) |
| GET | `/bookings`, `/bookings/my`, `/bookings/:id` | scoped by role/ownership | List / own history / detail |
| POST | `/bookings/:id/cancel` | owner/staff | Cancel unpaid booking (frees seats) |
| POST | `/payments` `{bookingId, amount, method, phone?}` | owner/staff | Pay (simulated verification) → ticket on success |
| GET | `/payments`, `/payments/:id` | scoped | Payment records |
| POST | `/payments/:id/verify` | staff | Verify / refund a payment |
| GET | `/tickets`, `/tickets/:id`, `/tickets/booking/:bookingId` | scoped | E-tickets |
| GET | `/reports/dashboard` | staff | KPI stats + recent bookings |
| GET | `/reports/daily`, `/weekly`, `/monthly` | staff | Period reports (`?from=&to=`) |
| GET | `/reports/revenue`, `/per-bus`, `/passengers`, `/schedules`, `/cancelled` | staff/admin | Revenue & operational reports |
| GET | `/health` | public | `{status, dbMode}` |

## 8. Database design (`bus_ticket_db`)

```mermaid
erDiagram
    users ||--o{ bookings : "passenger_id"
    buses ||--o{ schedules : "bus_id"
    routes ||--o{ schedules : "route_id"
    buses ||--o{ seats : "bus_id"
    schedules ||--o{ bookings : "schedule_id"
    bookings ||--o{ booking_seats : "booking_id"
    schedules ||--o{ booking_seats : "schedule_id"
    seats ||--o{ booking_seats : "seat_id"
    bookings ||--o{ payments : "booking_id"
    bookings ||--|| tickets : "one ticket per paid booking"
    users {
        int id PK
        string full_name
        string email UK
        string phone
        string password_hash
        enum role "admin|passenger|officer"
        string status
    }
    buses {
        int id PK
        string registration_number UK
        string name_model
        string bus_type
        int seating_capacity
        string status
    }
    routes {
        int id PK
        string departure
        string destination
        decimal distance_km
        decimal ticket_price
        string status
    }
    schedules {
        int id PK
        int bus_id FK
        int route_id FK
        date travel_date
        string departure_time
        string arrival_time
        decimal ticket_price
        string status
    }
    seats {
        int id PK
        int bus_id FK
        string seat_number "UNIQUE(bus_id, seat_number)"
    }
    bookings {
        int id PK
        string booking_ref UK
        int passenger_id FK
        int schedule_id FK
        date travel_date
        decimal total_amount
        string status "pending|paid|cancelled"
    }
    booking_seats {
        int id PK
        int booking_id FK
        int schedule_id FK
        int seat_id FK
        string seat_number "UNIQUE(schedule_id, seat_id) = no double booking"
    }
    payments {
        int id PK
        int booking_id FK
        decimal amount
        string method "Mobile Money|Bank|Cash"
        string transaction_ref UK
        string status "pending|successful|failed|refunded"
    }
    tickets {
        int id PK
        string ticket_number UK
        int booking_id UK FK
        int passenger_id
        int schedule_id
        string seat_number
        decimal amount_paid
        string status
    }
```

## 9. Use-case summary

```mermaid
flowchart LR
    P[Passenger] -->|register / login| A[BTBMS]
    P -->|search trips, pick seats| A
    P -->|pay Mobile Money/Bank| A
    A -->|issues e-ticket + QR| P
    P -->|view bookings/tickets, cancel unpaid| A
    O[Ticket Officer] -->|login| A
    O -->|walk-in booking + seat allocation| A
    O -->|record Cash/Mobile Money payment| A
    A -->|printable ticket| O
    Ad[Administrator] -->|login| A
    Ad -->|manage buses, routes, schedules, users| A
    Ad -->|manage bookings, verify payments| A
    Ad -->|dashboard + reports + CSV export| A
```

## 10. Security notes

- Passwords hashed with **bcrypt**; never stored or returned in plaintext (`passwordHash` stripped from API responses).
- **JWT** auth; protected routes via `protect` middleware; role checks via `restrictTo` on every admin/staff endpoint; booking/payment/ticket ownership enforced per user.
- Self-registration cannot choose a role (always `passenger`).
- **Parameterized SQL** everywhere (mysql2 placeholders); table/column whitelists in the store layer.
- Secrets via `.env` (git-ignored; only `.env.example` is committed).
- Payments are **simulated** for the prototype: verification = exact amount match (+ phone format for Mobile Money). Real MTN/Airtel integration requires authorized payment APIs and callback verification — the seam is `verifySimulatedPayment()` in `backend/controllers/paymentController.js`.

## 11. Testing

```bash
cd backend
npm test   # 17 integration tests: auth/RBAC, registration, search,
           # seat booking, duplicate-seat 409, per-trip reuse,
           # payment→ticket, ownership 403s, admin CRUD, officer flow,
           # cancellation frees seats, reports consistency
cd ../frontend
npm run build   # production build check
```

Verified during development: 17/17 API tests pass; frontend production build succeeds; live smoke test of `/api/health`, login and schedule search against a running server.

For Postman: import the endpoints from §7 with `{{base}} = http://localhost:5000/api`, log in first and paste the returned token into the Authorization header.

## 12. Notes & limitations

- Sample routes/fares/schedules are demonstration data ("Kigali → Musanze", etc.), not official Rwanda Express schedules.
- The file-store fallback (`DB_MODE=auto` when MySQL is unreachable) exists so the demo/tests run anywhere; set `DB_MODE=mysql` + import `database/bus_ticket_db.sql` for the MySQL deployment. Both stores share one interface in `backend/models/store.js`.
- Password reset via email is not implemented (not required); admins can reset a user's password from the Users page.
- Booking holds are created immediately; unpaid bookings can be cancelled by the passenger (paid bookings need office refund handling).

## 13. Troubleshooting

| Symptom | Fix |
|---|---|
| Frontend shows “Could not load trips” | Start the backend (`cd backend && npm start`) — dev server proxies `/api` to port 5000 |
| `ER_BAD_DB_ERROR: Unknown database 'bus_ticket_db'` | Import `database/bus_ticket_db.sql` in MySQL, or ignore it: the app falls back to the demo file store |
| Login always fails | Use a demo email above with password `123456`, or register a fresh passenger account |
| Port already in use | Change `PORT` in `backend/.env` (and the Vite proxy target if you also change it) |
| Stale demo data | Stop backend, delete `backend/data/store.json`, restart (reseeds) |

## 14. Deploying to production

The repo now deploys as a **single service**: Express serves the built
frontend (`frontend/dist`) and the `/api` routes from one process, so
React Router deep links (`/login`, `/search`, `/admin/...`) work via an
SPA fallback. No separate static host or `VITE_API_URL` is needed.

**Default platform flow (works everywhere):** the root `package.json` has a
`postinstall` that installs `backend/` + `frontend/` and builds the frontend,
and `start` runs `node backend/server.js` directly. So even a host that only
runs `npm install` + `npm start` at the repo root (ignoring `render.yaml`)
deploys correctly. If you set custom commands anyway, use:
Build `npm install` · Start `npm start`.

### Option A — Render (recommended, uses `render.yaml`)

1. Push this repo to GitHub.
2. Render → **New + → Web Service** → connect the repo. Render reads
   `render.yaml` automatically:
   - Build: `npm install` (postinstall builds everything)
   - Start: `npm start` · Health check: `/api/health`
   - Env: `NODE_ENV=production`, `DB_MODE=file`, auto-generated `JWT_SECRET`
3. Deploy. Open the service URL — log in with a demo account
   (`admin@btbms.rw` / password `123456`).

> Render's free tier has an ephemeral filesystem: demo data in the file
> store is reseeded on restart/redeploy. Fine for a demo; use MySQL
> (`DB_MODE=mysql` + hosted MySQL env vars) for persistent production data.

### Option B — Railway / any Node host

`railway.json` (and `Procfile` for Heroku-style hosts) are included. For a
manual setup (root directory = repo root):

- Build: `npm install` (or `npm run install:all && npm run build`)
- Start: `npm start`
- Env: `NODE_ENV=production`, `DB_MODE=file`, `JWT_SECRET=<long random string>`
  (the host injects `PORT`; the server binds `0.0.0.0:$PORT`)

### Option C — Vercel (frontend only)

`vercel.json` builds `frontend/dist` with an SPA rewrite. The backend must
be hosted separately (Option A/B) and the frontend built with
`VITE_API_URL=https://<your-backend-origin>` so API calls reach it.

### Verify a deployment

```bash
curl https://<your-service>/api/health   # {"success":true,"status":"ok",...}
# then open https://<your-service>/ in a browser and log in as admin
```
