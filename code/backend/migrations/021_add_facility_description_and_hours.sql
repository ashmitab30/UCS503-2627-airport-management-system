-- 021_add_facility_description_and_hours.sql
-- Adds nullable description and opening_hours columns to facility.

BEGIN;

ALTER TABLE facility
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS opening_hours VARCHAR(80);

COMMIT;
