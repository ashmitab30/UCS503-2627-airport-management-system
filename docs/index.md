![Tiet Logo](assets/tiet-logo.svg){ .tiet-logo }

**UCS503: Software Engineering (Project)**  
**TIET Patiala**

# Airport Management System

**Author:** Ashmita Bhatia (`1024240124`)  
**Teammate:** Mishthi Goyal (`1024240131`)

A multi-module airport operations platform built on one shared PostgreSQL operational data layer (`airport`, `gate`, `flight`, `passenger`, `resource`, `user`). It serves passengers, ground crew, security officers, medical staff, operations managers, and administrators through REST APIs and authenticated Socket.IO real-time rooms.

- [API & Socket.IO Reference](api.md)
- [Entity-Relationship Diagram (38 tables)](erd.md)
- [Week-by-Week Progress](progress/README.md)
- [Engineering Journals](journals/1024240124-ashmita-bhatia/index.md)

## Tech Stack

| Layer | Choice |
|---|---|
| Backend | Node.js 22 (ESM) + Express |
| Database | PostgreSQL (numbered SQL migrations `001`–`020`) |
| Real-time | Socket.IO (JWT-authenticated WebSockets) |
| Frontend | React 18, Vite, Tailwind CSS, React Router v6 |
| Auth & Validation | JWT, `bcryptjs`, Zod, `helmet`, `express-rate-limit` |
| Testing | Jest + Supertest (backend), Vitest + React Testing Library (frontend) |

## Installation & Setup

### 1. Environment Files

Copy the example files (never commit `.env` or real secrets):

- Linux/macOS: `cp code/backend/.env.example code/backend/.env` and `cp code/frontend/.env.example code/frontend/.env`
- Windows PowerShell: `Copy-Item code\backend\.env.example code\backend\.env` and `Copy-Item code\frontend\.env.example code\frontend\.env`

Configure `DATABASE_URL` (dev) and `TEST_DATABASE_URL` (separate test DB ending in `_test`).

### 2. Databases, Migrations & Seed

```bash
# Create both dev and test databases
createdb airport_db
createdb airport_test

# Install backend dependencies, run migrations, and seed demo data
cd code/backend
npm install
npm run migrate
npm run seed
```

> The backend server verifies `schema_migrations` on startup and **refuses to start while migrations are pending**.  
> To reset a local dev database safely: `npm run db:reset -- --yes` (blocked in `production`, blocked on `_test` DBs, and blocked on non-local hosts).

### 3. Run & Test

```bash
# Terminal 1 — Backend (http://localhost:4000)
cd code/backend
npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd code/frontend
npm install
npm run dev
```

Run verification suites:
- Backend: `cd code/backend && npm test`
- Frontend: `cd code/frontend && npm test && npm run build`

### 4. Deployment & Docker

- **Local Docker:** run `docker compose up --build` from the repository root (starts PostgreSQL 16, the backend via `npm run start:prod` with automatic migrations, and the nginx-served frontend with SPA routing).
- **Render + Neon Postgres:** `render.yaml` defines the free-tier backend web service (`code/backend`, `npm run start:prod`, `/health`) and static frontend site (`code/frontend`, `dist`, `/*` → `/index.html` rewrite). See the **Deployment** section in the repository `README.md` for all required environment variables, remote seeding (`ALLOW_REMOTE_SEED=yes`), and free-tier caveats.

## Roles & Demo Accounts

> **Demo data only; never use in production.**

| Role | Email | Password |
|---|---|---|
| `passenger` | `passenger@meridian.com` | `passenger123` |
| `ground_crew` | `staff@meridian.com` | `staff123` |
| `security` | `security@meridian.com` | `security123` |
| `medical` | `medical@meridian.com` | `medical123` |
| `ops_manager` | `ops@meridian.com` | `opsmanager123` |
| `admin` | `admin@meridian.com` | `admin123` |

## Progress Summary

Weeks 1–9 are complete and Week 10 (documentation, polish, and final report preparation) is in progress. See [Week-by-Week Progress](progress/README.md) and [Engineering Journals](journals/1024240124-ashmita-bhatia/index.md) for details.
