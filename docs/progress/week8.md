# Week 8 — Support Chat, Hardening, Passenger Registry & UI Polish

**Status:** Done  
**Dates (from `git log`):** 2026-11-29 – 2026-12-03  
**Key Commits:** `c19491b`, `e488fed`, `89989de`, `3dd8e25`, `8d1320e`, `00ac262`, `38c8b40`, `edb7f59`, `9583d22`, `f36ee54`, `19fc333`, `ffe9cfe`, `cd8e2cf`, `2a54fd8`, `fbdc153`

## Summary from Repository & Git History

- **Support Chatbot & Staff Escalation (`018_chat_session_support.sql`, `routes/chat.js`, `services/chatService.js`):**
  - Rule-based intent matching over live PostgreSQL data with escalation (`active` → `escalated` → `assigned` → `closed`), staff claim/reply endpoints, rate limiting (30 msg/min), and Socket.IO chat events.
  - Rebuilt floating chat widget (`ffe9cfe`) into modular components with friendly error states.
- **Flight & Booking Integrity Hardening:**
  - `019_add_flight_tail_number.sql` & `020_add_gate_terminal.sql`: tail-number delay cascade support and gate terminal labels.
  - Duplicate and overlapping booking prevention per traveller (`c19491b`, `8d1320e`).
  - Room-scoped Socket.IO events, staff-only operational endpoints, public flight view (`e488fed`), and background hold-expiry seat release (`89989de`).
  - Startup pending-migration check in `src/index.js` and dev-only `npm run db:reset -- --yes` (`3dd8e25`).
- **Passenger Registry & Frontend Rebuilds:**
  - Dedicated `routes/passengers.js` (`GET /passengers`, `GET /passengers/:id/bookings`) with search, pagination, and bookings panel (`00ac262`).
  - Boarding pass requires check-in with clear error/retry states (`38c8b40`).
  - Rebuilt My Flights (`9583d22`), Facilities (`f36ee54`), Parking (`19fc333`), Header (`cd8e2cf`), and shared responsive passenger layout (`fbdc153`), plus Tailwind base variable fix (`2a54fd8`).
