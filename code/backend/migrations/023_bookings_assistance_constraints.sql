-- 023_bookings_assistance_constraints.sql
-- Batch A2: Database constraints for booking and assistance_request.
-- Safe to re-run; runs in a single transaction; fails with a clear message if existing rows violate rules.

BEGIN;

-- 1. Prevent the same seat from having more than one active booking/hold
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM booking
    WHERE seat_id IS NOT NULL
      AND status IN ('held', 'confirmed', 'checked_in', 'boarded')
    GROUP BY seat_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add uq_booking_active_seat: duplicate active bookings exist for the same seat_id. Run npm run db:reset to re-seed clean data.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_active_seat
  ON booking (seat_id)
  WHERE seat_id IS NOT NULL AND status IN ('held', 'confirmed', 'checked_in', 'boarded');

-- 2. Enforce valid boarding_group values (1 = Priority, 2 = General)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_booking_boarding_group') THEN
    IF EXISTS (
      SELECT 1 FROM booking WHERE boarding_group IS NOT NULL AND boarding_group NOT IN (1, 2)
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_booking_boarding_group: existing booking rows have invalid boarding_group. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE booking
      ADD CONSTRAINT chk_booking_boarding_group
      CHECK (boarding_group IS NULL OR boarding_group IN (1, 2));
  END IF;
END $$;

-- 3. At most one open assistance request per (booking_id, type)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM assistance_request
    WHERE status IN ('requested', 'assigned', 'in_progress')
    GROUP BY booking_id, type
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add uq_assistance_open_booking_type: duplicate open assistance requests exist for the same booking and type. Run npm run db:reset to re-seed clean data.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_assistance_open_booking_type
  ON assistance_request (booking_id, type)
  WHERE status IN ('requested', 'assigned', 'in_progress');

COMMIT;
