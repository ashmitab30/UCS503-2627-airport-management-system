-- 025_baggage_constraints.sql
-- Batch C: Database constraints for baggage and baggage_scan.
-- Safe to re-run; runs in a single transaction; fails with a clear message if existing rows violate rules.

BEGIN;

-- 1. Enforce baggage weight between 0.1 and 32.0 kg
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_baggage_weight_range') THEN
    IF EXISTS (
      SELECT 1 FROM baggage WHERE weight < 0.1 OR weight > 32.0
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_baggage_weight_range: existing baggage rows have weight outside [0.1, 32.0] kg. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE baggage
      ADD CONSTRAINT chk_baggage_weight_range
      CHECK (weight >= 0.1 AND weight <= 32.0);
  END IF;
END $$;

-- 2. Enforce valid status values and non-empty location on baggage_scan
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_baggage_scan_status') THEN
    IF EXISTS (
      SELECT 1 FROM baggage_scan
      WHERE status NOT IN ('checked_in', 'loaded', 'in_transit', 'arrived', 'lost')
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_baggage_scan_status: existing baggage_scan rows have invalid status. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE baggage_scan
      ADD CONSTRAINT chk_baggage_scan_status
      CHECK (status IN ('checked_in', 'loaded', 'in_transit', 'arrived', 'lost'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_baggage_scan_location_non_empty') THEN
    IF EXISTS (
      SELECT 1 FROM baggage_scan WHERE BTRIM(location) = ''
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_baggage_scan_location_non_empty: existing baggage_scan rows have blank location. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE baggage_scan
      ADD CONSTRAINT chk_baggage_scan_location_non_empty
      CHECK (BTRIM(location) <> '');
  END IF;
END $$;

COMMIT;
