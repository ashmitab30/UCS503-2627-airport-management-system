# Airport Management System — UCS503P Project

**Course / Project:** UCS503P Airport Management System (2026–27 ODD)  
**Author:** Ashmita Bhatia (`1024240124`)  
**Teammate:** Mishthi Goyal (`1024240131`)

A multi-module airport operations platform built on a single shared PostgreSQL operational data layer (`airport`, `gate`, `flight`, `passenger`, `resource`, `user`). Passengers, ground crew, security officers, medical staff, operations managers, and administrators share live state over REST APIs and authenticated Socket.IO rooms.

- **API & Socket.IO Reference:** [docs/api.md](docs/api.md)
- **Entity-Relationship Diagram (38 tables):** [docs/erd.md](docs/erd.md)
- **Week-by-Week Progress:** [docs/progress/README.md](docs/progress/README.md)
- **Engineering Journals:** [journals/1024240124-ashmita-bhatia/index.md](journals/1024240124-ashmita-bhatia/index.md) (mirrored in `docs/journals/1024240124-ashmita-bhatia/` for MkDocs)

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend runtime & framework | Node.js 22 (ESM), Express |
| Database | PostgreSQL (raw SQL via `pg`, numbered migrations `001`–`020`) |
| Real-time | Socket.IO (JWT-authenticated WebSocket rooms) |
| Frontend | React 18, Vite, Tailwind CSS, React Router v6 |
| Validation & security | Zod, JWT (`jsonwebtoken`), `bcryptjs`, `helmet`, `express-rate-limit` |
| Documents & QR | `pdfkit` (boarding pass PDF), `qrcode` + HMAC-SHA256 verification |
| Testing | Jest + Supertest (backend), Vitest + React Testing Library + jsdom (frontend) |

---

## Folder Layout

```text
.
├── code/
│   ├── backend/
│   │   ├── migrations/       # Numbered SQL migrations (001_initial_schema.sql .. 020_add_gate_terminal.sql)
│   │   ├── scripts/          # migrate.js, seed.js, dbReset.js, checkSecrets.js
│   │   ├── src/
│   │   │   ├── constants/    # Roles, state machines, advisory lock domains, baggage/assistance enums
│   │   │   ├── db/           # PostgreSQL pool & pending-migration checker
│   │   │   ├── middleware/   # JWT auth, role guards, Zod request validation
│   │   │   ├── routes/       # 26 Express route modules
│   │   │   ├── services/     # Transactional business logic, cascades, analytics, chat, QR
│   │   │   └── utils/        # Password hashing, helpers
│   │   └── tests/            # Jest + Supertest integration & concurrency tests
│   └── frontend/
│       └── src/
│           ├── components/   # Shared UI, booking components, chat widget, layout guards
│           ├── context/      # AuthContext, SocketContext
│           ├── pages/        # Passenger, Staff, Security, Admin, Analytics, and Verify views
│           └── utils/        # Formatting, navigation, validation helpers + Vitest unit tests
├── docs/                     # MkDocs documentation site (ERD, API, progress, journals)
├── journals/                 # Weekly engineering journals (Ashmita Bhatia, 1024240124)
├── project-proposal/         # LaTeX project proposal
├── project-report-prototype-stage/
└── project-report-final/
```

---

## Prerequisites

- **Node.js 22+** and **npm**
- **PostgreSQL 14+** running locally (or accessible via connection string)

---

## Local Setup & Running

### 1. Environment Files

Copy the example environment files and fill in your local credentials (never commit real secrets or `.env` files):

**Linux / macOS:**
```bash
cp code/backend/.env.example code/backend/.env
cp code/frontend/.env.example code/frontend/.env
```

**Windows (PowerShell):**
```powershell
Copy-Item code\backend\.env.example code\backend\.env
Copy-Item code\frontend\.env.example code\frontend\.env
```

In `code/backend/.env`, set:
- `DATABASE_URL` (e.g. `postgres://postgres:password@localhost:5432/airport_db`)
- `TEST_DATABASE_URL` (separate test database, **must end with `_test`**, e.g. `postgres://postgres:password@localhost:5432/airport_test`)
- `JWT_SECRET` and `QR_SIGNING_SECRET` (non-default secrets required in production)
- `FRONTEND_URL=http://localhost:5173`, `PUBLIC_BASE_URL=http://localhost:5173`, and `APP_URL=http://localhost:5173`
- Mail settings (`MAIL_PROVIDER=console` by default in local dev; see **Staff Invitation Email** below)

#### Staff Invitation Email (`gmail_api` / `smtp` / `console`)

Staff accounts created via `POST /employees` are invited via a 48-hour single-use link (`{APP_URL}/set-password?token=...`). Supported `MAIL_PROVIDER` values:
- `console` *(default when unconfigured)*: prints the invitation link to the backend console only when `NODE_ENV !== 'production'` (never logs tokens in production).
- `smtp`: uses `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` (or `SMTP_FROM`) for local testing only.
- `gmail_api`: sends via the Gmail REST API over HTTPS (port 443), so it works on hosts that block outbound SMTP ports.

To configure `gmail_api`:
1. In Google Cloud Console, create or select a project and enable the **Gmail API**.
2. Configure the OAuth consent screen (External, add your sender Gmail address as a Test User while in Testing mode) and create an **OAuth 2.0 Client ID** (Web application, adding `https://developers.google.com/oauthplayground` as an authorized redirect URI).
3. Open [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground), click the gear icon, enable **Use your own OAuth credentials**, and enter your Client ID and Client Secret.
4. Select scope `https://www.googleapis.com/auth/gmail.send`, authorize with your sender Gmail account, and exchange the authorization code for a **Refresh Token**.
5. Set `MAIL_PROVIDER=gmail_api`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `MAIL_FROM`, and `APP_URL` in your environment (never commit real credentials).

### 2. Create Databases

Create both the development database and the separate test database:

**Linux / macOS:**
```bash
createdb airport_db
createdb airport_test
```

**Windows (PowerShell):**
```powershell
psql -U postgres -c "CREATE DATABASE airport_db;"
psql -U postgres -c "CREATE DATABASE airport_test;"
```

### 3. Install Dependencies, Migrate, and Seed

```bash
cd code/backend
npm install
npm run migrate
npm run seed
```

> **Startup Migration Guard:** The backend server checks `schema_migrations` on startup and **refuses to start while any migrations are pending** (`Database is out of date. Run: npm run migrate`).

#### Resetting the Local Dev Database (`db:reset`)

To drop, recreate, migrate, and re-seed your local development database in one command:

```bash
cd code/backend
npm run db:reset -- --yes
```

`scripts/dbReset.js` enforces strict safety checks and will abort if:
- `NODE_ENV === 'production'`
- The `--yes` confirmation flag is omitted
- The target database name in `DATABASE_URL` ends with `_test`
- The database host is not `localhost` or `127.0.0.1`

### 4. Start Backend & Frontend

**Terminal 1 — Backend (http://localhost:4000):**
```bash
cd code/backend
npm run dev
```
Verify with `curl http://localhost:4000/health` (expect `"status": "ok"` and `"db": { "connected": true }`).

**Terminal 2 — Frontend (http://localhost:5173):**
```bash
cd code/frontend
npm install
npm run dev
```

### 5. Running Tests & Production Build

Backend tests run against `TEST_DATABASE_URL` (a separate database whose name must end with `_test` so dev data is untouched):

```bash
# Backend tests (Jest + Supertest)
cd code/backend
npm test

# Frontend tests & production build (Vitest + Vite)
cd code/frontend
npm test && npm run build
```

---

## Roles & Demo Accounts

> **Demo data only; never use in production.**

The system defines 6 roles (`passenger`, `ground_crew`, `security`, `medical`, `ops_manager`, `admin`). Running `npm run seed` creates the following demo accounts in `code/backend/scripts/seed.js`:

| Role | Name | Email | Password |
|---|---|---|---|
| `passenger` | Priya Sharma | `passenger@meridian.com` | `passenger123` |
| `ground_crew` | Ramesh Kumar | `staff@meridian.com` | `staff123` |
| `security` | Vikram Singh | `security@meridian.com` | `security123` |
| `medical` | Dr. Neha Patel | `medical@meridian.com` | `medical123` |
| `ops_manager` | Ananya Roy | `ops@meridian.com` | `opsmanager123` |
| `admin` | System Admin | `admin@meridian.com` | `admin123` |

---

## Modules & Features (from Current Code)

1. **Flights & Gates (`flights.js`, `gates.js`, `airports.js`, `aircraftTypes.js`, `tracking.js`):**
   Flight creation pre-generates aircraft-accurate seats inside a transaction; enforces an explicit status state machine (`scheduled` → `boarding`/`delayed`/`cancelled` → `departed`/`in_air`/`diverted`/`landed`), releases gates/resources and refunds active bookings on cancellation, and supports advisory-locked gate reassignment and terminal/size-class compatibility checks.
2. **Delays & Cascading Recalculation (`flights.js`, `delayCascadeService.js`):**
   Logs IATA delay reason codes (`WX`, `TECH`, `ATC`, `LATE_INBOUND`, `GROUND`, `SEC`, `CREW`), advances `estimated_departure`/`estimated_arrival`, and cascades bleedthrough delays forward to downstream flights sharing the same `tail_number` or `gate_id` within the turnaround window, emitting `flight:delayed` and `delay:cascade` events.
3. **Bookings, Seat Holds & Assistance (`bookings.js`, `bookingService.js`):**
   Flight search with per-class deterministic fares, full seat map, 10-minute timed seat holds protected by `pg_advisory_xact_lock` (domains `SEAT` and `PASSENGER_BOOKING`) with background expiry cleanup, mock payment confirmation (`mock_card`), web check-in (24h window + optional seat swap), 2h passenger cancellation with refund, no-show flagging, and priority boarding groups (Group 1 for Business/First or active assistance requests; Group 2 otherwise).
4. **Boarding Pass & QR Verification (`bookings.js`, `verify.js`, `gate.js`):**
   Generates JSON + QR data URLs and streamed `pdfkit` PDF boarding passes with HMAC-SHA256 signed verification URLs, a public `GET /verify/:ref` check, and staff gate boarding (`POST /gate/board`).
5. **Connecting Flights & IRROPS Rebooking (`connections.js`, `connectionService.js`):**
   Links inbound/outbound legs with route geometry validation (`inbound.dest_id === outbound.origin_id`), per-airport Minimum Connection Times (e.g., DEL 60m, BOM 45m, BLR 40m), automatic re-evaluation on inbound delays (`on_track` / `at_risk` / `missed`), alternative flight search, and atomic ₹0 IRROPS rebooking with advisory seat locks.
6. **Turnaround & Ground Resources (`turnaround.js`, `resources.js`, `resourceAssignments.js`):**
   Per-aircraft-size turnaround checklists with server-authoritative `started_at`, `completed_at`, and `actual_duration_seconds`, plus advisory-locked ground resource assignments (`fuel_truck`, `baggage_cart`, `crew`, `catering_truck`, `pushback_tug`).
7. **Baggage Handling (`baggage.js`, `bookings.js`, `baggageService.js`):**
   Staff booking lookup, up to 3 bags per booking (0.1–32.0 kg), unique tag generation, state machine (`checked_in` → `loaded` → `in_transit` → `arrived`, or `lost`), scan audit history (`baggage_scan`), and live `baggage_updated` Socket.IO broadcasts.
8. **Parking (`parking.js`, `parkingService.js`):**
   Lot availability with time-windowed overlap checks and cost estimates, concurrency-safe slot reservation (`pg_advisory_xact_lock` domain `PARKING_SLOT`), cancellation with refund, and admin/ops gate entry/exit tracking.
9. **Facilities Directory (`facilities.js`):**
   Searchable airport facilities directory (`lounge`, `restaurant`, `shop`, `restroom`, `prayer_room`, `charging_station`) with admin/ops CRUD and staff operational status updates (`open`, `closed`).
10. **Security (`security.js`):**
    Checkpoint management, passenger screening logs via booking reference lookup, security incident reporting/assignment/notes/lifecycle (`open` → `investigating` → `resolved`/`closed`), and restricted zone access verification (`security_incident_update`, `restricted_zone`, `restricted_zone_access`).
11. **Support Chatbot & Staff Escalation (`chat.js`, `chatService.js`):**
    Rule-based intent matching over live DB data (flight status, gate, baggage, booking, connections, facilities, parking) with human-agent escalation (`escalated` → `assigned` → `closed`), staff claim/reply endpoints, and Socket.IO chat rooms.
12. **Passengers Registry & Staff HR (`passengers.js`, `employees.js`, `shifts.js`, `attendance.js`):**
    Admin/ops passenger account directory with search, pagination, and booking history; employee onboarding, overlap-checked shift scheduling, attendance clock-in/clock-out, and email-code password change (`auth.js`).
13. **Emergencies (`emergencies.js`):**
    Role-targeted emergency declaration (`medical`, `security`, `weather`, `technical`, `fire`), acknowledgement tracking, audit notes (`emergency_audit`), and role-gated resolution.
14. **Analytics & Delay-Risk Predictions (`analytics.js`, `predictions.js`, `analyticsService.js`):**
    Operations KPI summary (total flights, on-time %, avg delay, active emergencies, turnaround avg), IATA delay reason breakdown, daily delay trend, terminal congestion forecast, and **rule-based** delay-risk scoring (`low` / `medium` / `high` based on historical route/carrier/turnaround/gate factors — labelled heuristic/rule-based, not an ML model).
