-- 020_add_gate_terminal.sql
-- Adds nullable terminal column to gate for terminal-level congestion analytics,
-- plus indexes for arrival window, route history, and gate terminal lookups.

BEGIN;

ALTER TABLE gate
  ADD COLUMN IF NOT EXISTS terminal VARCHAR(20);

CREATE INDEX IF NOT EXISTS idx_flight_arrival ON flight(scheduled_arrival);
CREATE INDEX IF NOT EXISTS idx_flight_origin_dest ON flight(origin_id, dest_id);
CREATE INDEX IF NOT EXISTS idx_gate_airport_terminal ON gate(airport_id, terminal);

COMMIT;
