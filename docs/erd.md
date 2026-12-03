# Entity-Relationship Diagram

Built directly from SQL migrations `001_initial_schema.sql` through `020_add_gate_terminal.sql` in `code/backend/migrations/`.

- **Total application tables:** **38** (plus `schema_migrations`, created by `scripts/migrate.js` to track applied migrations).

---

## Diagram 1 — Core, Flights, Bookings, Connections, Emergencies & Chat

```mermaid
erDiagram
    AIRPORT ||--o{ GATE : has
    AIRPORT ||--o{ RESOURCE : has
    AIRPORT ||--o{ FLIGHT : "origin / dest"
    AIRPORT ||--o{ CONGESTION_FORECAST : forecasts
    AIRCRAFT_TYPE ||--o{ FLIGHT : "flies as"
    GATE ||--o{ FLIGHT : assigned

    FLIGHT ||--o{ SEAT : has
    FLIGHT ||--o{ RESOURCE_ASSIGNMENT : uses
    RESOURCE ||--o{ RESOURCE_ASSIGNMENT : "assigned to"
    FLIGHT ||--o{ TURNAROUND_CHECKLIST : has
    FLIGHT ||--o{ DELAY_LOG : logs
    DELAY_LOG ||--o{ DELAY_LOG : "caused_by_log_id"
    FLIGHT ||--o{ DELAY_PREDICTION : predicts

    USER ||--o{ DELAY_LOG : logged_by
    USER ||--o{ BOOKING : makes
    FLIGHT ||--o{ BOOKING : "booked on"
    SEAT ||--o{ BOOKING : "reserved by"
    BOOKING ||--o{ PAYMENT : "paid via"
    BOOKING ||--o{ BAGGAGE : checks_in
    BAGGAGE ||--o{ BAGGAGE_SCAN : "scanned in"
    USER ||--o{ BAGGAGE_SCAN : scanned_by
    BOOKING ||--o{ ASSISTANCE_REQUEST : requests
    USER ||--o{ ASSISTANCE_REQUEST : assigned_staff_id

    FLIGHT ||--o{ CONNECTION : "inbound_flight_id"
    FLIGHT ||--o{ CONNECTION : "outbound_flight_id"
    BOOKING ||--o{ CONNECTION : "inbound / outbound"
    USER ||--o{ CONNECTION : passenger_id

    FLIGHT ||--o{ EMERGENCY_EVENT : "declared on"
    GATE ||--o{ EMERGENCY_EVENT : "declared on"
    USER ||--o{ EMERGENCY_EVENT : declared_by
    EMERGENCY_EVENT ||--o{ EMERGENCY_ALERT : triggers
    USER ||--o{ EMERGENCY_ALERT : acknowledged_by
    EMERGENCY_EVENT ||--o{ EMERGENCY_AUDIT : audits
    USER ||--o{ EMERGENCY_AUDIT : actor_user_id

    USER ||--o{ CHAT_SESSION : "user / assigned_agent"
    CHAT_SESSION ||--o{ CHAT_MESSAGE : contains
    USER ||--o{ PASSWORD_CHANGE_CODE : "requests reset"
```

---

## Diagram 2 — Staff HR, Parking, Facilities & Security

```mermaid
erDiagram
    USER ||--o| EMPLOYEE : "profile for"
    EMPLOYEE ||--o{ SHIFT : works
    EMPLOYEE ||--o{ ATTENDANCE : clocks
    SHIFT ||--o{ ATTENDANCE : covers
    EMPLOYEE ||--o{ RESTRICTED_ZONE_ACCESS : logs
    USER ||--o{ RESTRICTED_ZONE_ACCESS : recorded_by

    AIRPORT ||--o{ PARKING_LOT : has
    PARKING_LOT ||--o{ PARKING_SLOT : contains
    USER ||--o{ PARKING_BOOKING : books
    PARKING_SLOT ||--o{ PARKING_BOOKING : "reserved in"

    AIRPORT ||--o{ FACILITY : has

    AIRPORT ||--o{ SECURITY_CHECKPOINT : has
    SECURITY_CHECKPOINT ||--o{ SCREENING_LOG : logs
    USER ||--o{ SCREENING_LOG : "passenger / screened_by"
    BOOKING ||--o{ SCREENING_LOG : "booking_id"
    USER ||--o{ SECURITY_INCIDENT : "reported_by / assigned_to"
    SECURITY_INCIDENT ||--o{ SECURITY_INCIDENT_UPDATE : updates
    USER ||--o{ SECURITY_INCIDENT_UPDATE : actor_user_id
```

---

## Table Descriptions (All 38 Tables)

| # | Table | Description |
|---|---|---|
| 1 | `airport` | Airports with IATA code, timezone, city (`010`), and `min_connection_minutes` (`005`, `006`). |
| 2 | `gate` | Airport gates with size class, status, and terminal (`020`). |
| 3 | `aircraft_type` | Aircraft models, total seat capacity, and size class (`small`, `medium`, `large`). |
| 4 | `"user"` | Central authentication/identity accounts with role (`passenger`, `ground_crew`, `security`, `medical`, `ops_manager`, `admin`). |
| 5 | `flight` | Scheduled/estimated/actual flight legs, `base_price_cents` (`002`), `tail_number` (`019`), gate, and status. |
| 6 | `seat` | Per-flight seat inventory with cabin class, seat number, and booking flag. |
| 7 | `resource` | Airport ground equipment/crew resources (`fuel_truck`, `baggage_cart`, `crew`, `catering_truck`, `pushback_tug`). |
| 8 | `resource_assignment` | Time-windowed assignments of `resource` to `flight`. |
| 9 | `turnaround_checklist` | Per-flight turnaround steps with `started_at`, `completed_at`, and `actual_duration_seconds` (`004`). |
| 10 | `delay_log` | IATA delay reason audit log with `delay_minutes`, `is_cascade`, and `caused_by_log_id` (`004`, `005`). |
| 11 | `passenger` | Standalone passenger profile records (passport, nationality, DOB, frequent flyer from `001`–`002`). |
| 12 | `booking` | Flight reservations with `booking_ref`, `held_until` (`003`), `price_cents` (`002`), `boarding_group` (`014`), and status. |
| 13 | `payment` | Payment and refund records linked to `booking`. |
| 14 | `baggage` | Checked luggage items linked to `booking` with tag number, weight, and status. |
| 15 | `baggage_scan` | Scan/status transition history for `baggage` (`012`). |
| 16 | `connection` | Inbound/outbound connecting flight pairs, linked bookings (`005`), layover status, and MCT evaluation. |
| 17 | `emergency_event` | Declared airport/flight/gate emergencies with severity and resolution timestamps. |
| 18 | `emergency_alert` | Role-targeted alerts per emergency with `acknowledged_by` (`002`). |
| 19 | `emergency_audit` | Immutable audit trail for emergency declarations, alerts, notes, and resolution (`015`). |
| 20 | `assistance_request` | Accessibility/medical assistance requests on bookings with lifecycle timestamps (`014`). |
| 21 | `employee` | Staff HR profile extending `"user"` (department, role title, status). |
| 22 | `shift` | Scheduled work shifts for `employee`. |
| 23 | `attendance` | Clock-in/clock-out records linked to `employee` and `shift`. |
| 24 | `parking_lot` | Airport parking lots with capacity and hourly rate. |
| 25 | `parking_slot` | Individual parking slots within a `parking_lot`. |
| 26 | `parking_booking` | Time-windowed parking reservations with `booking_ref` and entry/exit timestamps (`013`). |
| 27 | `facility` | Airport terminal facilities (lounges, restaurants, shops, restrooms, prayer rooms, charging stations). |
| 28 | `security_checkpoint` | Security checkpoints per airport with status and reason (`016`). |
| 29 | `screening_log` | Passenger security screening records linked to checkpoint, user, and optional booking (`016`). |
| 30 | `security_incident` | Security incident reports with type, severity, assignee, and resolution notes (`017`). |
| 31 | `security_incident_update` | Timeline notes and status change updates on `security_incident` (`017`). |
| 32 | `restricted_zone` | Catalog of restricted airport zones and their `allowed_roles` (`017`). |
| 33 | `restricted_zone_access` | Audit log of employee restricted-zone access attempts (`017`). |
| 34 | `chat_session` | Support chat sessions with escalation/assignment status and `assigned_agent_id` (`018`). |
| 35 | `chat_message` | Messages (`user`, `bot`, `agent`) within a `chat_session`. |
| 36 | `delay_prediction` | Delay prediction records linked to `flight`. |
| 37 | `congestion_forecast` | Hourly congestion forecast records linked to `airport`. |
| 38 | `password_change_code` | Short-lived 6-digit verification codes for `auth/change-password` (`011`). |
