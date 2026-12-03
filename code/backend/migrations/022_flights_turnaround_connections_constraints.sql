-- 022_flights_turnaround_connections_constraints.sql
-- Batch A1: Database constraints for flights, turnaround_checklist, delay_log, and connections.
-- Safe to re-run; runs in a single transaction; fails with a clear message if existing rows violate rules.

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Flight estimated & actual time ordering
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_flight_estimated_times') THEN
    IF EXISTS (
      SELECT 1 FROM flight
      WHERE estimated_departure IS NOT NULL AND estimated_arrival IS NOT NULL
        AND estimated_arrival <= estimated_departure
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_flight_estimated_times: existing flight rows have estimated_arrival <= estimated_departure. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE flight
      ADD CONSTRAINT chk_flight_estimated_times
      CHECK (estimated_departure IS NULL OR estimated_arrival IS NULL OR estimated_arrival > estimated_departure);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_flight_actual_times') THEN
    IF EXISTS (
      SELECT 1 FROM flight
      WHERE actual_departure IS NOT NULL AND actual_arrival IS NOT NULL
        AND actual_arrival <= actual_departure
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_flight_actual_times: existing flight rows have actual_arrival <= actual_departure. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE flight
      ADD CONSTRAINT chk_flight_actual_times
      CHECK (actual_departure IS NULL OR actual_arrival IS NULL OR actual_arrival > actual_departure);
  END IF;

  -- 2. Prevent same aircraft (tail_number) from overlapping on SCHEDULED times
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'excl_flight_tail_schedule') THEN
    IF EXISTS (
      SELECT 1
      FROM flight f1
      JOIN flight f2 ON f1.id < f2.id
        AND f1.tail_number IS NOT NULL
        AND f2.tail_number IS NOT NULL
        AND UPPER(BTRIM(f1.tail_number)) = UPPER(BTRIM(f2.tail_number))
      WHERE f1.status <> 'cancelled'
        AND f2.status <> 'cancelled'
        AND tstzrange(f1.scheduled_departure, f1.scheduled_arrival) && tstzrange(f2.scheduled_departure, f2.scheduled_arrival)
    ) THEN
      RAISE EXCEPTION 'Cannot add excl_flight_tail_schedule: existing non-cancelled flights share a tail_number with overlapping scheduled times. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE flight
      ADD CONSTRAINT excl_flight_tail_schedule
      EXCLUDE USING gist (
        UPPER(BTRIM(tail_number)) WITH =,
        tstzrange(scheduled_departure, scheduled_arrival) WITH &&
      )
      WHERE (tail_number IS NOT NULL AND status <> 'cancelled');
  END IF;
END $$;

-- 3. delay_log.delay_minutes bounds (1..1440)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_delay_log_delay_minutes_range') THEN
    IF EXISTS (SELECT 1 FROM delay_log WHERE delay_minutes <= 0 OR delay_minutes > 1440) THEN
      RAISE EXCEPTION 'Cannot add chk_delay_log_delay_minutes_range: existing delay_log rows have delay_minutes outside 1..1440. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE delay_log
      ADD CONSTRAINT chk_delay_log_delay_minutes_range
      CHECK (delay_minutes > 0 AND delay_minutes <= 1440);
  END IF;
END $$;

-- 4. turnaround_checklist unique step per flight
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_turnaround_checklist_flight_step') THEN
    IF EXISTS (
      SELECT 1 FROM turnaround_checklist GROUP BY flight_id, step HAVING COUNT(*) > 1
    ) THEN
      RAISE EXCEPTION 'Cannot add uq_turnaround_checklist_flight_step: duplicate (flight_id, step) rows exist. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE turnaround_checklist
      ADD CONSTRAINT uq_turnaround_checklist_flight_step UNIQUE (flight_id, step);
  END IF;
END $$;

-- 5. connection integrity & uniqueness
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_connection_actual_minutes_positive') THEN
    IF EXISTS (SELECT 1 FROM connection WHERE actual_connection_minutes IS NOT NULL AND actual_connection_minutes <= 0) THEN
      RAISE EXCEPTION 'Cannot add chk_connection_actual_minutes_positive: existing connection rows have actual_connection_minutes <= 0. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE connection
      ADD CONSTRAINT chk_connection_actual_minutes_positive
      CHECK (actual_connection_minutes IS NULL OR actual_connection_minutes > 0);
  END IF;

  IF EXISTS (
    SELECT 1
    FROM connection c
    JOIN flight inf ON inf.id = c.inbound_flight_id
    JOIN flight outf ON outf.id = c.outbound_flight_id
    WHERE outf.scheduled_departure <= inf.scheduled_arrival
  ) THEN
    RAISE EXCEPTION 'Existing connection rows have outbound scheduled_departure <= inbound scheduled_arrival. Run npm run db:reset to re-seed clean data.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM connection GROUP BY inbound_flight_id, outbound_flight_id, passenger_id HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add uq_connection_flight_passenger: duplicate connections exist. Run npm run db:reset to re-seed clean data.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_connection_flight_passenger
  ON connection (inbound_flight_id, outbound_flight_id, passenger_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_connection_bookings
  ON connection (inbound_booking_id, outbound_booking_id)
  WHERE inbound_booking_id IS NOT NULL AND outbound_booking_id IS NOT NULL;

COMMIT;
