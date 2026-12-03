# Week 7 — Tier-2 Operational Modules & Airport Expansion

**Status:** Done  
**Dates (from `git log`):** 2026-11-29 – 2026-12-01  
**Key Commits:** `3b93c26`, `7374241`, `3b54d14`, `ad5fb3e`

## Summary from Repository & Git History

- **Database Migrations (`010`–`017`):**
  - `010_airport_city.sql`: added `city` to `airport` (seeded 11 Indian airports in `scripts/seed.js`).
  - `011_password_change_code.sql`: added `password_change_code` table for 6-digit email-verified password changes (`/auth/change-password/request`, `/auth/change-password`).
  - `012_baggage_scan.sql`: added `baggage_scan` table for per-bag scan audit history.
  - `013_parking_booking.sql`: added `booking_ref`, `reserved_from`, `reserved_until`, `status`, and `created_at` to `parking_booking`.
  - `014_priority_boarding_and_assistance.sql`: added `booking.boarding_group` and lifecycle timestamps (`created_at`, `assigned_at`, `started_at`, `completed_at`) to `assistance_request`.
  - `015_emergency_audit.sql`: added `emergency_audit` table for emergency timeline logging.
  - `016_security_checkpoint_and_screening.sql` & `017_security_incidents_and_zones.sql`: added checkpoint status/reason, screening `booking_id`/`screened_by`, `security_incident_update`, `restricted_zone`, and `restricted_zone_access` extensions.
- **Backend & Frontend Modules:**
  - **Baggage (`routes/baggage.js`, `services/baggageService.js`):** staff booking lookup (`GET /baggage/booking-lookup`), bag registration (max 3 bags, 0.1–32.0 kg), status transitions, scan history, and live `baggage_updated` Socket.IO events.
  - **Parking (`routes/parking.js`, `services/parkingService.js`):** lot availability, advisory-locked slot reservations (`ADVISORY_LOCK_DOMAINS.PARKING_SLOT`), cancellation refunds, and admin/ops entry/exit tracking.
  - **Facilities (`routes/facilities.js`):** searchable directory (`lounge`, `restaurant`, `shop`, `restroom`, `prayer_room`, `charging_station`) with admin/ops CRUD and staff `open`/`closed` toggle.
  - **Security (`routes/security.js`):** checkpoints, passenger screening logs, security incident workflow & timeline notes, and restricted zone access verification.
  - **Priority Boarding & Gate Scan (`routes/gate.js`, `routes/verify.js`, `routes/flights.js`):** HMAC-signed QR verification (`/verify/:ref`), gate boarding (`POST /gate/board`), and priority boarding queue (`GET /flights/:id/boarding-queue`).
