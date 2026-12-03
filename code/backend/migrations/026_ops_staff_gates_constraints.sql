-- 026_ops_staff_gates_constraints.sql
-- Batch D: Database constraints for shift, resource_assignment, and attendance.
-- Safe to re-run; runs in a single transaction; fails with a clear message if existing rows violate rules.

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Prevent overlapping shifts for the same employee
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'excl_shift_employee_window') THEN
    IF EXISTS (
      SELECT 1
      FROM shift a
      JOIN shift b ON a.id < b.id AND a.employee_id = b.employee_id
      WHERE tstzrange(a.start_time, a.end_time) && tstzrange(b.start_time, b.end_time)
    ) THEN
      RAISE EXCEPTION 'Cannot add excl_shift_employee_window: overlapping shifts exist for the same employee. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE shift
      ADD CONSTRAINT excl_shift_employee_window
      EXCLUDE USING gist (
        employee_id WITH =,
        tstzrange(start_time, end_time) WITH &&
      );
  END IF;
END $$;

-- 2. Prevent overlapping resource assignments for the same resource
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'excl_resource_assignment_window') THEN
    IF EXISTS (
      SELECT 1
      FROM resource_assignment a
      JOIN resource_assignment b ON a.id < b.id AND a.resource_id = b.resource_id
      WHERE tstzrange(a.start_time, a.end_time) && tstzrange(b.start_time, b.end_time)
    ) THEN
      RAISE EXCEPTION 'Cannot add excl_resource_assignment_window: overlapping assignments exist for the same resource. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE resource_assignment
      ADD CONSTRAINT excl_resource_assignment_window
      EXCLUDE USING gist (
        resource_id WITH =,
        tstzrange(start_time, end_time) WITH &&
      );
  END IF;
END $$;

-- 3. Enforce attendance clock_out > clock_in when clock_out is set
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_attendance_clock_out_after_in') THEN
    IF EXISTS (
      SELECT 1
      FROM attendance
      WHERE clock_out IS NOT NULL AND (clock_in IS NULL OR clock_out <= clock_in)
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_attendance_clock_out_after_in: existing attendance rows have clock_out <= clock_in or missing clock_in. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE attendance
      ADD CONSTRAINT chk_attendance_clock_out_after_in
      CHECK (clock_out IS NULL OR (clock_in IS NOT NULL AND clock_out > clock_in));
  END IF;
END $$;

-- 4. Allow at most one open clock-in (clock_out IS NULL) per employee across all shifts
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM attendance
    WHERE clock_out IS NULL
    GROUP BY employee_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add uq_attendance_open_employee: an employee has multiple open clock-ins. Run npm run db:reset to re-seed clean data.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_open_employee
  ON attendance (employee_id)
  WHERE clock_out IS NULL;

COMMIT;
