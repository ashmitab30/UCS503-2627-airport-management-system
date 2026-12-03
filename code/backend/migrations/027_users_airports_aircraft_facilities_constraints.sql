-- 027_users_airports_aircraft_facilities_constraints.sql
-- Batch E1: Database constraints for user, passenger, facility, airport, and aircraft_type.
-- Safe to re-run; runs in a single transaction; fails with a clear message if existing rows violate rules.

BEGIN;

-- 1. Case-insensitive, trimmed unique email on "user"
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "user"
    GROUP BY LOWER(BTRIM(email))
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add uq_user_email_lower: duplicate user emails exist (case-insensitive). Run npm run db:reset to re-seed clean data.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_email_lower
  ON "user" (LOWER(BTRIM(email)));

-- 2. Reasonable date_of_birth bounds on passenger
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_passenger_dob') THEN
    IF EXISTS (
      SELECT 1
      FROM passenger
      WHERE date_of_birth IS NOT NULL
        AND (date_of_birth < DATE '1900-01-01' OR date_of_birth > CURRENT_DATE)
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_passenger_dob: existing passenger rows have out-of-range date_of_birth. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE passenger
      ADD CONSTRAINT chk_passenger_dob
      CHECK (date_of_birth IS NULL OR (date_of_birth >= DATE '1900-01-01' AND date_of_birth <= CURRENT_DATE));
  END IF;
END $$;

-- 3. Unique facility per (airport_id, name, terminal) case-insensitive & trimmed
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM facility
    GROUP BY airport_id, LOWER(BTRIM(name)), COALESCE(LOWER(BTRIM(location_terminal)), '')
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add uq_facility_airport_name_terminal: duplicate facilities exist for the same airport, name, and terminal. Run npm run db:reset to re-seed clean data.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_facility_airport_name_terminal
  ON facility (airport_id, LOWER(BTRIM(name)), COALESCE(LOWER(BTRIM(location_terminal)), ''));

-- 4. Airport IATA code format (^[A-Z]{3}$) and MCT bounds (15..240)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_airport_code_format') THEN
    IF EXISTS (
      SELECT 1 FROM airport WHERE code !~ '^[A-Z]{3}$'
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_airport_code_format: existing airport rows have invalid 3-letter code. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE airport
      ADD CONSTRAINT chk_airport_code_format
      CHECK (code ~ '^[A-Z]{3}$');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_airport_mct_range') THEN
    IF EXISTS (
      SELECT 1 FROM airport WHERE min_connection_minutes < 15 OR min_connection_minutes > 240
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_airport_mct_range: existing airport rows have min_connection_minutes outside [15, 240]. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE airport
      ADD CONSTRAINT chk_airport_mct_range
      CHECK (min_connection_minutes BETWEEN 15 AND 240);
  END IF;
END $$;

-- 5. Aircraft type capacity bounds (1..1000) and case-insensitive unique model
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_aircraft_type_capacity_range') THEN
    IF EXISTS (
      SELECT 1 FROM aircraft_type WHERE capacity < 1 OR capacity > 1000
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_aircraft_type_capacity_range: existing aircraft_type rows have capacity outside [1, 1000]. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE aircraft_type
      ADD CONSTRAINT chk_aircraft_type_capacity_range
      CHECK (capacity BETWEEN 1 AND 1000);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_aircraft_type_model_lower
  ON aircraft_type (LOWER(BTRIM(model)));

COMMIT;
