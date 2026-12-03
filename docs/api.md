# API & Socket.IO Reference

Generated from the Express route modules in `code/backend/src/routes/` and Socket.IO setup in `code/backend/src/index.js`.

**Role groups used below** (from `code/backend/src/constants/index.js` and `routes/security.js`):
- `ALL_ROLES`: `passenger`, `ground_crew`, `security`, `medical`, `ops_manager`, `admin`
- `STAFF_ROLES`: `admin`, `ops_manager`, `ground_crew`, `security`, `medical`
- `ADMIN_OPS_ROLES`: `admin`, `ops_manager`
- `BAGGAGE_STAFF_ROLES`: `ground_crew`, `ops_manager`, `admin`
- `ASSISTANCE_STAFF_ROLES`: `admin`, `ops_manager`, `ground_crew`, `medical`
- `FACILITY_STAFF_ROLES`: `admin`, `ops_manager`, `ground_crew`
- `SUPPORT_AGENT_ROLES`: `ground_crew`, `ops_manager`, `admin`
- `SECURITY_STAFF_ROLES`: `security`, `ops_manager`, `admin`

---

## REST Endpoints

### System & Health
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `GET` | `/` | Public | API metadata, version, and mounted module list |
| `GET` | `/health` | Public | Service health check and PostgreSQL connectivity status |

### Authentication (`/auth`)
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Register a new `passenger` account (rate-limited) |
| `POST` | `/auth/login` | Public | Authenticate user and issue JWT (rate-limited; refuses non-activated invited accounts with `403`) |
| `POST` | `/auth/accept-invite` | Public | Validate single-use staff invitation token, set password (8–128 chars), and activate account (rate-limited) |
| `GET` | `/auth/me` | Authenticated (`ALL_ROLES`) | Return current authenticated user profile |
| `POST` | `/auth/change-password/request` | Authenticated (`ALL_ROLES`) | Issue 6-digit verification code for password change |
| `POST` | `/auth/change-password` | Authenticated (`ALL_ROLES`) | Verify code + current password and update password (rate-limited) |

### Airports, Aircraft Types & Gates
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `GET` | `/airports` | Public | List all airports with codes, timezones, cities, and MCT |
| `POST` | `/airports` | `admin` | Create an airport |
| `PATCH` | `/airports/:id/mct` | `admin` | Update an airport's Minimum Connection Time (`min_connection_minutes`) |
| `GET` | `/aircraft-types` | Public | List all aircraft types and seat capacities |
| `POST` | `/aircraft-types` | `admin` | Create an aircraft type |
| `GET` | `/gates` | `STAFF_ROLES` | List gates (optional `airport_id` filter) |
| `POST` | `/gates` | `ADMIN_OPS_ROLES` | Create a gate at an airport |
| `PATCH` | `/gates/:id/status` | `ADMIN_OPS_ROLES` | Update gate status (`available`, `occupied`, `maintenance`) |

### Flights, Delays & Tracking
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `GET` | `/flights` | Public | List flights with optional status, origin, destination, pagination |
| `GET` | `/flights/:id` | Authenticated (`ALL_ROLES`) | Get single flight details (staff see extra operational fields) |
| `POST` | `/flights` | `ADMIN_OPS_ROLES` | Create flight (`scheduled_departure` must be in future, `scheduled_arrival > scheduled_departure`, `origin_id != dest_id`, no overlapping `tail_number` on scheduled times); returns `400` or `409` on violation |
| `PATCH` | `/flights/:id` | `ADMIN_OPS_ROLES` | Update flight metadata (`tail_number` 2–20 chars, normalized uppercase; `409` if overlapping scheduled times) |
| `PATCH` | `/flights/:id/gate` | `ADMIN_OPS_ROLES` | Reassign flight gate (`409` if gate not `available`, incompatible size, occupied, or flight `cancelled`/departed) |
| `PATCH` | `/flights/:id/status` | `ADMIN_OPS_ROLES` | Transition flight status; cancellation cascades to gate/resources/bookings |
| `POST` | `/flights/:id/delay` | `ADMIN_OPS_ROLES` | Log IATA delay (`delay_minutes` 1–1440; `400` if out of range) and cascade bleedthrough to downstream flights |
| `GET` | `/flights/:id/delays` | `STAFF_ROLES` | List delay audit log for a flight |
| `GET` | `/flights/:id/boarding-queue` | `ground_crew`, `ops_manager`, `admin` | Get priority-ordered boarding queue (Group 1 then Group 2) |
| `GET` | `/tracking/:flightId` | Authenticated (`ALL_ROLES`) | Get live flight status, gate, and estimated/actual timestamps |

### Turnaround & Ground Resources
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `GET` | `/turnaround` | `STAFF_ROLES` | List turnaround checklist items (filter by `flight_id` or `active`) |
| `PATCH` | `/turnaround/:id/status` | `ground_crew`, `ops_manager`, `admin` | Update turnaround step status (`400` if `actual_duration_minutes` not 1–1440, `409` if flight `cancelled`) |
| `GET` | `/resources` | `STAFF_ROLES` | List airport ground resources |
| `POST` | `/resources` | `ADMIN_OPS_ROLES` | Create a ground resource |
| `PATCH` | `/resources/:id/status` | `ADMIN_OPS_ROLES` | Update resource status |
| `GET` | `/resource-assignments` | `STAFF_ROLES` | List resource-to-flight assignments |
| `POST` | `/resource-assignments` | `ADMIN_OPS_ROLES` | Assign resource to flight with advisory-locked overlap check |
| `DELETE` | `/resource-assignments/:id` | `ADMIN_OPS_ROLES` | Remove a resource assignment |

### Bookings, Seat Holds, Assistance & Boarding Pass
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `GET` | `/bookings/search-flights` | Authenticated (`ALL_ROLES`) | Search flights by origin, destination, date, and cabin class with fares |
| `GET` | `/bookings/flights/:flightId/seats` | Authenticated (`ALL_ROLES`) | Get full seat map and deterministic per-seat prices for a flight |
| `POST` | `/bookings/hold` | `passenger`, `admin` | Create a 10-minute advisory-locked seat hold (`400` on invalid passenger details/DOB; `409` on seat/passenger conflict or cancelled flight) |
| `POST` | `/bookings/:id/confirm-payment` | Authenticated (owner or `admin`) | Confirm held booking with mock payment snapshot |
| `POST` | `/bookings` | `passenger`, `admin` | Direct booking creation (`400` on invalid passenger details/DOB; `409` on seat/passenger conflict) |
| `POST` | `/bookings/:id/check-in` | Authenticated (owner or `admin`) | Web check-in (within 24h–60m window; `400 CHECK_IN_NOT_OPEN` or `CHECK_IN_CLOSED` outside window) with optional seat swap |
| `POST` | `/bookings/:id/cancel` | Authenticated (owner or `admin`) | Cancel booking (2h cutoff for passengers; `409` after departure for all roles including `admin`) and create refund record |
| `POST` | `/bookings/flights/:flightId/flag-no-shows` | `ADMIN_OPS_ROLES` | Mark `checked_in` bookings on departed flight as `no_show` |
| `GET` | `/bookings/:id/boarding-pass` | Authenticated (owner or `admin`) | Return boarding pass JSON and signed QR data URL (requires check-in) |
| `GET` | `/bookings/:id/boarding-pass.pdf` | Authenticated (owner or `admin`) | Stream PDF boarding pass via `pdfkit` |
| `GET` | `/bookings/mine` | Authenticated (`ALL_ROLES`) | List authenticated user's bookings |
| `GET` | `/bookings/:id` | Authenticated (owner or `STAFF_ROLES`) | Get single booking details |
| `POST` | `/bookings/:id/assistance` | Authenticated (owner or `admin`) | Create special assistance request on a booking |
| `POST` | `/bookings/assistance/:id/cancel` | Authenticated (owner or `admin`) | Cancel an open assistance request |
| `DELETE` | `/bookings/assistance/:id` | Authenticated (owner or `admin`) | Cancel an open assistance request (alias) |
| `GET` | `/bookings/:id/assistance` | Authenticated (owner or `ASSISTANCE_STAFF_ROLES`) | List assistance requests for a booking |
| `GET` | `/bookings/assistance/all` | `ASSISTANCE_STAFF_ROLES` | List all assistance requests with filters |
| `PATCH` | `/bookings/assistance/:id/status` | `ASSISTANCE_STAFF_ROLES` | Transition assistance request status |
| `PATCH` | `/bookings/assistance/:id/reassign` | `ADMIN_OPS_ROLES` | Reassign assistance request to another staff user |
| `GET` | `/bookings` | `ADMIN_OPS_ROLES` | List all bookings (admin/ops view with filters) |
| `GET` | `/bookings/passengers/all` | `ADMIN_OPS_ROLES` | List passengers via bookings route |
| `POST` | `/bookings/:id/baggage` | `BAGGAGE_STAFF_ROLES` | Register checked baggage against a booking |
| `GET` | `/bookings/:id/baggage` | Authenticated (owner or `BAGGAGE_STAFF_ROLES`) | List baggage and scan history for a booking |

### QR Verification & Gate Boarding
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `GET` | `/verify/:ref` | Public | Verify boarding pass reference and HMAC-SHA256 signature (`?sig=`) |
| `POST` | `/gate/board` | `ground_crew`, `ops_manager`, `admin` | Scan/verify boarding pass QR or ref and mark passenger boarded |

### Connecting Flights (`/connections`)
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `POST` | `/connections` | `ADMIN_OPS_ROLES` | Create a connecting itinerary (validates hub geometry & MCT) |
| `DELETE` | `/connections/:id` | `ADMIN_OPS_ROLES` | Delete a connection |
| `GET` | `/connections/mine` | Authenticated (`ALL_ROLES`) | List authenticated passenger's connecting itineraries |
| `POST` | `/connections/mine` | Authenticated (`ALL_ROLES`) | Link two of the passenger's own bookings as a connection |
| `DELETE` | `/connections/mine/:id` | Authenticated (`ALL_ROLES`) | Unlink a passenger's own connection |
| `GET` | `/connections/admin/at-risk` | `ADMIN_OPS_ROLES` | List monitored/at-risk/missed connections and KPI counts |
| `GET` | `/connections/:id` | Authenticated (owner or `ADMIN_OPS_ROLES`) | Get connection details |
| `GET` | `/connections/:id/rebooking-options` | Authenticated (owner or `ADMIN_OPS_ROLES`) | Find up to 3 viable alternative outbound flights after hub MCT |
| `POST` | `/connections/:id/rebook` | Authenticated (owner or `ADMIN_OPS_ROLES`) | Atomically rebook missed/at-risk outbound leg at ₹0 IRROPS fee |

### Baggage (`/baggage`)
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `GET` | `/baggage` | `BAGGAGE_STAFF_ROLES` | List baggage with status, flight, tag, and booking_ref filters |
| `GET` | `/baggage/booking-lookup` | `BAGGAGE_STAFF_ROLES` | Look up booking details by reference for bag registration |
| `GET` | `/baggage/:tag` | `BAGGAGE_STAFF_ROLES` | Look up bag and scan history by tag number |
| `PATCH` | `/baggage/:id/status` | `BAGGAGE_STAFF_ROLES` | Transition bag status and append `baggage_scan` entry |

### Parking (`/parking`)
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `GET` | `/parking/lots` | Authenticated (`ALL_ROLES`) | List parking lots for an airport with free slot counts & cost estimate |
| `GET` | `/parking/bookings/mine` | Authenticated (`ALL_ROLES`) | List user's parking reservations |
| `POST` | `/parking/bookings` | Authenticated (`ALL_ROLES`) | Reserve a parking slot (`400` if start in past, <15m, or >30d; `409` if slot full or vehicle has overlapping reservation across any airport) |
| `POST` | `/parking/bookings/:id/cancel` | Authenticated (owner or `ADMIN_OPS_ROLES`) | Cancel parking reservation and record refund |
| `GET` | `/parking/bookings` | `ADMIN_OPS_ROLES` | List all parking reservations with filters |
| `GET` | `/parking/lots/:id/occupancy` | `ADMIN_OPS_ROLES` | Get per-slot occupancy for a parking lot |
| `POST` | `/parking/bookings/:id/entry` | `ADMIN_OPS_ROLES` | Record vehicle gate entry (`409` if vehicle is already actively parked elsewhere) |
| `POST` | `/parking/bookings/:id/exit` | `ADMIN_OPS_ROLES` | Record vehicle gate exit |

### Facilities (`/facilities`)
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `GET` | `/facilities` | Authenticated (`ALL_ROLES`) | Search/filter airport facilities |
| `GET` | `/facilities/:id` | Authenticated (`ALL_ROLES`) | Get single facility details |
| `POST` | `/facilities` | `ADMIN_OPS_ROLES` | Create a facility |
| `PATCH` | `/facilities/:id` | `ADMIN_OPS_ROLES` | Update facility details |
| `PATCH` | `/facilities/:id/status` | `FACILITY_STAFF_ROLES` | Toggle facility status (`open` / `closed`) |
| `DELETE` | `/facilities/:id` | `ADMIN_OPS_ROLES` | Delete a facility |

### Security (`/security`)
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `GET` | `/security/checkpoints` | `SECURITY_STAFF_ROLES` | List security checkpoints |
| `POST` | `/security/checkpoints` | `ADMIN_OPS_ROLES` | Create a security checkpoint |
| `PATCH` | `/security/checkpoints/:id/status` | `SECURITY_STAFF_ROLES` | Update checkpoint status and reason |
| `GET` | `/security/lookup-booking` | `SECURITY_STAFF_ROLES` | Look up passenger booking by reference at checkpoint |
| `POST` | `/security/screenings` | `SECURITY_STAFF_ROLES` | Record passenger screening log (`clear`, `secondary`, `denied`) |
| `GET` | `/security/screenings` | `SECURITY_STAFF_ROLES` | List screening logs with filters |
| `GET` | `/security/stats` | `SECURITY_STAFF_ROLES` | Get screening and security KPI counts |
| `GET` | `/security/incidents/summary` | `SECURITY_STAFF_ROLES` | Get incident counts by status/severity |
| `POST` | `/security/incidents` | `SECURITY_STAFF_ROLES` | Report a security incident |
| `GET` | `/security/incidents` | `SECURITY_STAFF_ROLES` | List security incidents with filters and pagination |
| `GET` | `/security/incidents/:id` | `SECURITY_STAFF_ROLES` | Get incident details and update timeline |
| `PATCH` | `/security/incidents/:id/status` | `SECURITY_STAFF_ROLES` | Update incident status and resolution notes |
| `POST` | `/security/incidents/:id/assign` | `SECURITY_STAFF_ROLES` | Assign incident to a security/ops/admin user |
| `POST` | `/security/incidents/:id/notes` | `SECURITY_STAFF_ROLES` | Append note to incident timeline |
| `GET` | `/security/zones` | `SECURITY_STAFF_ROLES` | List restricted zones and allowed roles |
| `POST` | `/security/zone-access` | `SECURITY_STAFF_ROLES` | Verify/log employee restricted zone access (denies & creates incident if unauthorized) |
| `GET` | `/security/zone-access` | `SECURITY_STAFF_ROLES` | List restricted zone access logs |

### Support Chatbot & Escalations (`/chat`)
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `POST` | `/chat/sessions` | Authenticated (`ALL_ROLES`) | Create or resume user's open chat session |
| `GET` | `/chat/sessions/mine` | Authenticated (`ALL_ROLES`) | Get user's latest chat session and messages |
| `POST` | `/chat/sessions/:id/messages` | Authenticated (session owner) | Send user message; bot replies via live DB intent matching or escalates (rate-limited) |
| `GET` | `/chat/escalations` | `SUPPORT_AGENT_ROLES` | List escalated/assigned/closed support sessions |
| `GET` | `/chat/sessions/:id` | `SUPPORT_AGENT_ROLES` | View escalated session and messages |
| `POST` | `/chat/sessions/:id/claim` | `SUPPORT_AGENT_ROLES` | Claim an escalated session |
| `POST` | `/chat/sessions/:id/agent-message` | `SUPPORT_AGENT_ROLES` | Send human support agent reply |
| `POST` | `/chat/sessions/:id/close` | Authenticated (owner or `SUPPORT_AGENT_ROLES`) | Close a chat session |

### Staff HR, Passengers & Emergencies
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `POST` | `/employees` | `admin` | Create employee + invited user account, store SHA-256 hashed 48h token, send invitation email, and return `email_sent` (never returns password or token) |
| `POST` | `/employees/:id/resend-invite` | `admin` | Invalidate previous invitation tokens for an invited employee and send a new 48h invitation email |
| `POST` | `/employees/:id/resend-credentials` | `admin` | Legacy alias for `POST /employees/:id/resend-invite` |
| `GET` | `/employees` | `ADMIN_OPS_ROLES` | List employees with `account_status` (`invited`/`active`) and optional `department`, `status` filters |
| `GET` | `/employees/:id` | `ADMIN_OPS_ROLES` | Get employee details |
| `PATCH` | `/employees/:id/status` | `admin` | Update employee status (`active` / `on_leave`) |
| `POST` | `/shifts` | `ADMIN_OPS_ROLES` | Schedule shift with advisory-locked overlap prevention |
| `GET` | `/shifts` | `ADMIN_OPS_ROLES` | List shifts |
| `GET` | `/shifts/mine` | Authenticated (`ALL_ROLES`) | List authenticated employee's own shifts |
| `DELETE` | `/shifts/:id` | `admin` | Delete a shift |
| `POST` | `/attendance/clock-in` | Authenticated (`ALL_ROLES`) | Clock in for an assigned shift |
| `POST` | `/attendance/clock-out` | Authenticated (`ALL_ROLES`) | Clock out of an attendance record |
| `GET` | `/attendance` | `ADMIN_OPS_ROLES` | List attendance records |
| `GET` | `/attendance/mine` | Authenticated (`ALL_ROLES`) | List authenticated employee's attendance history |
| `GET` | `/passengers` | `ADMIN_OPS_ROLES` | List passenger accounts with search and pagination |
| `GET` | `/passengers/:id/bookings` | `ADMIN_OPS_ROLES` | List bookings for a specific passenger account |
| `POST` | `/emergencies` | `STAFF_ROLES` | Declare emergency and dispatch role-targeted alerts |
| `GET` | `/emergencies/active-for-me` | `STAFF_ROLES` | List active emergencies targeting the caller's role |
| `GET` | `/emergencies` | `STAFF_ROLES` | List emergencies |
| `GET` | `/emergencies/:id/audit` | `STAFF_ROLES` | Get emergency audit trail |
| `POST` | `/emergencies/:id/notes` | `STAFF_ROLES` | Append audit note to an emergency |
| `PATCH` | `/emergencies/:id/acknowledge` | `STAFF_ROLES` | Acknowledge an emergency alert |
| `PATCH` | `/emergencies/:id/resolve` | `STAFF_ROLES` (alerted roles, `ops_manager`, `admin`) | Resolve an emergency |

### Analytics & Predictions
| Method | Path | Roles Allowed | Purpose |
|---|---|---|---|
| `GET` | `/analytics/summary` | `ADMIN_OPS_ROLES` | Operations KPIs, IATA delay reason breakdown, and daily delay trend |
| `GET` | `/analytics/congestion` | `ADMIN_OPS_ROLES` | Hourly terminal departure/arrival congestion forecast |
| `GET` | `/predictions/delay-risk` | `ADMIN_OPS_ROLES` | Rule-based delay-risk scores (`low`/`medium`/`high`) for upcoming flights |

---

## Socket.IO Rooms & Events

### Authentication & Rooms
- Clients connect with a JWT in `socket.handshake.auth.token`; invalid/missing tokens are rejected with `unauthorized`.
- On connection, each socket automatically joins:
  - `user:<userId>`
  - `role:<role>`
  - `ops_feed` (automatically joined for `ops_manager`, `admin`, `ground_crew`, `security`, `medical`)
- Client-emitted events:
  - `subscribe_flight` (`flightId`): joins `flight:<flightId>` if `flightId` is a valid existing flight ID (emits `subscribe_error` on invalid input).
  - `unsubscribe_flight` (`flightId`): leaves `flight:<flightId>`.

### Server-Emitted Events
| Event | Target Rooms | Trigger |
|---|---|---|
| `flight:created` | `ops_feed` | New flight created |
| `flight:gate_reassigned`, `flight:gate_changed` | `ops_feed`, `flight:<flightId>` | Gate reassigned |
| `flight:status_updated`, `flight:cancelled` | `ops_feed`, `flight:<flightId>` | Flight status changed / cancelled |
| `flight:delayed`, `delay:cascade` | `ops_feed`, `flight:<flightId>` | Delay logged / cascaded downstream |
| `turnaround:step_updated` | `role:ground_crew`, `ops_feed` | Turnaround checklist step updated |
| `seat:held`, `seat:released` | `flight:<flightId>` | Seat held or expired hold released |
| `booking:hold_expired` | `user:<userId>` | Held booking expired in background sweep |
| `booking:created`, `booking:confirmed`, `booking:checked_in`, `booking:cancelled` | `user:<userId>`, booking staff/flight rooms | Booking lifecycle transitions |
| `assistance:created`, `assistance:updated`, `assistance:cancelled` | `role:<ASSISTANCE_STAFF_ROLES>`, `ops_feed`, `user:<userId>` | Assistance request lifecycle |
| `connection:status_changed`, `connection:updated` | `ops_feed` / `role:ops_manager`, `user:<passengerId>` | Connection re-evaluated or rebooked |
| `baggage_updated` | `ops_feed`, `role:ground_crew`, `role:ops_manager`, `role:admin`, `user:<userId>`, `flight:<flightId>` | Baggage registered or status scanned |
| `parking:updated` | `ops_feed` | Parking booking created, cancelled, entered, or exited |
| `parking:booking_created`, `parking:cancelled` | `user:<userId>` | Passenger parking confirmation/cancellation |
| `facility:created`, `facility:updated`, `facility:status_updated`, `facility:deleted` | `ops_feed` | Facility CRUD or status toggle |
| `security:checkpoint_created`, `security:checkpoint_status` | `role:security`, `role:ops_manager`, `role:admin` | Checkpoint created or status changed |
| `security:screening` | `role:security`, `role:ops_manager`, `role:admin` | Passenger screening recorded |
| `security:incident`, `security:incident_updated` | `role:security`, `role:ops_manager`, `role:admin` (+ `ops_feed` on new incident) | Security incident reported or updated |
| `security:zone_denied` | `role:security`, `role:ops_manager`, `role:admin` | Unauthorized restricted zone access attempt |
| `chat:user_message`, `chat:escalated`, `chat:agent_message`, `chat:claimed`, `chat:message`, `chat:closed` | `user:<userId>` and `role:ground_crew`, `role:ops_manager`, `role:admin`, `ops_feed` | Support chat & escalation lifecycle |
| `emergency:declared`, `emergency:acknowledged`, `emergency:note`, `emergency:resolved` | Alerted role rooms + `ops_feed` | Emergency lifecycle |
