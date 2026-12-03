> **DRAFT: review and edit**

# Week 7 — Baggage, Parking, Facilities, Security & Priority Boarding

**Date:** 2026-11-29 – 2026-12-01  
**Author:** Ashmita Bhatia (`1024240124`) | **Teammate:** Mishthi Goyal (`1024240131`)

## What I Built This Week

This week I implemented the Tier-2 operational modules and supporting database migrations (`010`–`017`) on top of the shared core schema:

1. **Baggage Management (`routes/baggage.js`, `services/baggageService.js`, migration `012`):**
   I added staff booking-reference lookup (`GET /baggage/booking-lookup`), bag registration (up to 3 bags per booking, 0.1–32.0 kg), tag generation, status transitions (`checked_in` → `loaded` → `in_transit` → `arrived`, or `lost`), per-scan audit history in `baggage_scan`, and live `baggage_updated` Socket.IO broadcasts.
2. **Parking Reservations (`routes/parking.js`, `services/parkingService.js`, migration `013`):**
   I built lot availability queries with time-windowed overlap checks, advisory-locked slot booking (`pg_advisory_xact_lock` on domain `PARKING_SLOT`), cancellation with refund, and admin/ops gate entry and exit tracking.
3. **Facilities Directory (`routes/facilities.js`):**
   I added searchable airport facilities (`lounge`, `restaurant`, `shop`, `restroom`, `prayer_room`, `charging_station`) with admin/ops CRUD and staff `open`/`closed` status updates.
4. **Security Operations (`routes/security.js`, migrations `016`–`017`):**
   I implemented checkpoint management, passenger screening logs via booking lookup, security incident reporting/assignment/notes (`security_incident_update`), and restricted zone access verification (`restricted_zone`, `restricted_zone_access`).
5. **Priority Boarding, Emergency Audit & Airport Expansion (migrations `010`, `011`, `014`, `015`):**
   I added `boarding_group` (Group 1 priority vs Group 2 general) and `GET /flights/:id/boarding-queue`, HMAC-signed QR verification (`GET /verify/:ref`, `POST /gate/board`), `emergency_audit` timeline logging, `password_change_code` verification, and expanded the seeded airports with `city` across 11 Indian airports.
