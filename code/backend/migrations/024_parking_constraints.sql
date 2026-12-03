-- 024_parking_constraints.sql
-- Batch B: Database constraints for parking_lot and parking_booking.
-- Safe to re-run; runs in a single transaction; fails with a clear message if existing rows violate rules.

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Unique parking lot name per airport (case-insensitive, trimmed)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM parking_lot GROUP BY airport_id, LOWER(BTRIM(name)) HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add uq_parking_lot_airport_name: duplicate lot names exist at the same airport. Run npm run db:reset to re-seed clean data.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_parking_lot_airport_name
  ON parking_lot (airport_id, LOWER(BTRIM(name)));

-- 2. parking_booking entry/exit ordering, non-negative amount_paid, and normalised vehicle_number
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_parking_booking_entry_exit') THEN
    IF EXISTS (
      SELECT 1 FROM parking_booking
      WHERE entry_time IS NOT NULL AND exit_time IS NOT NULL AND exit_time <= entry_time
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_parking_booking_entry_exit: existing rows have exit_time <= entry_time. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE parking_booking
      ADD CONSTRAINT chk_parking_booking_entry_exit
      CHECK (entry_time IS NULL OR exit_time IS NULL OR exit_time > entry_time);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_parking_booking_amount_non_negative') THEN
    IF EXISTS (SELECT 1 FROM parking_booking WHERE amount_paid IS NOT NULL AND amount_paid < 0) THEN
      RAISE EXCEPTION 'Cannot add chk_parking_booking_amount_non_negative: existing rows have amount_paid < 0. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE parking_booking
      ADD CONSTRAINT chk_parking_booking_amount_non_negative
      CHECK (amount_paid IS NULL OR amount_paid >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_parking_booking_vehicle_normalised') THEN
    IF EXISTS (
      SELECT 1 FROM parking_booking
      WHERE vehicle_number <> UPPER(REGEXP_REPLACE(vehicle_number, '[\s-]+', '', 'g'))
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_parking_booking_vehicle_normalised: existing rows have non-normalised vehicle_number. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE parking_booking
      ADD CONSTRAINT chk_parking_booking_vehicle_normalised
      CHECK (vehicle_number = UPPER(REGEXP_REPLACE(vehicle_number, '[\s-]+', '', 'g')));
  END IF;
END $$;

-- 3. Prevent overlapping non-cancelled bookings on the same parking_slot
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'excl_parking_slot_window') THEN
    IF EXISTS (
      SELECT 1
      FROM parking_booking a
      JOIN parking_booking b ON a.id < b.id AND a.slot_id = b.slot_id
      WHERE a.status <> 'cancelled' AND b.status <> 'cancelled'
        AND a.reserved_from IS NOT NULL AND a.reserved_until IS NOT NULL
        AND b.reserved_from IS NOT NULL AND b.reserved_until IS NOT NULL
        AND tstzrange(a.reserved_from, a.reserved_until) && tstzrange(b.reserved_from, b.reserved_until)
    ) THEN
      RAISE EXCEPTION 'Cannot add excl_parking_slot_window: overlapping non-cancelled bookings exist for the same slot. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE parking_booking
      ADD CONSTRAINT excl_parking_slot_window
      EXCLUDE USING gist (
        slot_id WITH =,
        tstzrange(reserved_from, reserved_until) WITH &&
      )
      WHERE (status <> 'cancelled');
  END IF;
END $$;

-- 4. One vehicle can only be actively parked in one place at a time (uses normalised vehicle_number directly)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM parking_booking WHERE status = 'active' GROUP BY vehicle_number HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add uq_parking_active_vehicle: a vehicle is currently active in multiple bookings. Run npm run db:reset to re-seed clean data.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_parking_active_vehicle
  ON parking_booking (vehicle_number)
  WHERE status = 'active';

-- 5. One vehicle cannot have overlapping reserved/active parking windows across any airport
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'excl_parking_vehicle_window') THEN
    IF EXISTS (
      SELECT 1
      FROM parking_booking a
      JOIN parking_booking b ON a.id < b.id AND a.vehicle_number = b.vehicle_number
      WHERE a.status IN ('reserved', 'active') AND b.status IN ('reserved', 'active')
        AND a.reserved_from IS NOT NULL AND a.reserved_until IS NOT NULL
        AND b.reserved_from IS NOT NULL AND b.reserved_until IS NOT NULL
        AND tstzrange(a.reserved_from, a.reserved_until) && tstzrange(b.reserved_from, b.reserved_until)
    ) THEN
      RAISE EXCEPTION 'Cannot add excl_parking_vehicle_window: overlapping reserved/active bookings exist for the same vehicle. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE parking_booking
      ADD CONSTRAINT excl_parking_vehicle_window
      EXCLUDE USING gist (
        vehicle_number WITH =,
        tstzrange(reserved_from, reserved_until) WITH &&
      )
      WHERE (status IN ('reserved', 'active'));
  END IF;
END $$;

COMMIT;
