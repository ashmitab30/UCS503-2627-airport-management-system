> **DRAFT: review and edit**

# Week 8 — Support Chat, Hardening, Passenger Registry & UI Rebuilds

**Date:** 2026-11-29 – 2026-12-03  
**Author:** Ashmita Bhatia (`1024240124`) | **Teammate:** Mishthi Goyal (`1024240131`)

## What I Built and Fixed This Week

1. **Support Chatbot & Staff Escalation (`routes/chat.js`, `services/chatService.js`, migration `018`):**
   I built rule-based intent matching over live database data with escalation (`active` → `escalated` → `assigned` → `closed`), staff claim/reply endpoints, per-user message rate limiting (30/min), and Socket.IO chat events, and rebuilt the floating chat widget into modular components.
2. **Booking, Flight & Real-time Hardening (migrations `019`–`020`):**
   - Added `tail_number` on `flight` for aircraft-based delay cascades and `terminal` on `gate`.
   - Prevented duplicate and overlapping bookings per traveller, and added background hold-expiry seat release emitting `seat:released` and `booking:hold_expired`.
   - Scoped Socket.IO events to appropriate user/role/flight rooms, restricted operational endpoints to staff roles, and added a startup pending-migration check in `src/index.js` plus the guarded `npm run db:reset -- --yes` script.
3. **Passenger Registry & Frontend Polish:**
   - Added `routes/passengers.js` (`GET /passengers`, `GET /passengers/:id/bookings`) with search, pagination, and a bookings panel.
   - Enforced check-in before boarding pass access with clear error/retry states, and rebuilt the My Flights, Facilities, Parking, Header, and shared responsive passenger layouts (including fixing Tailwind base variables).
