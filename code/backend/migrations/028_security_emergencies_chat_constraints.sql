-- 028_security_emergencies_chat_constraints.sql
-- Batch E2: Database constraints for security_checkpoint, security_incident, and chat_session.
-- Safe to re-run; runs in a single transaction; fails with a clear message if existing rows violate rules.

BEGIN;

-- 1. Unique security checkpoint name per airport (case-insensitive, trimmed)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM security_checkpoint
    GROUP BY airport_id, LOWER(BTRIM(name))
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add uq_security_checkpoint_airport_name: duplicate checkpoint names exist at the same airport. Run npm run db:reset to re-seed clean data.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_security_checkpoint_airport_name
  ON security_checkpoint (airport_id, LOWER(BTRIM(name)));

-- 2. Closed security_incident must have closed_at set
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_security_incident_closed_at') THEN
    IF EXISTS (
      SELECT 1 FROM security_incident WHERE status = 'closed' AND closed_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_security_incident_closed_at: closed security_incident rows have NULL closed_at. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE security_incident
      ADD CONSTRAINT chk_security_incident_closed_at
      CHECK (status <> 'closed' OR closed_at IS NOT NULL);
  END IF;
END $$;

-- 3. Closed chat_session must have closed_at set; assigned chat_session must have assigned_agent_id set
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_chat_session_closed_at') THEN
    IF EXISTS (
      SELECT 1 FROM chat_session WHERE status = 'closed' AND closed_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_chat_session_closed_at: closed chat_session rows have NULL closed_at. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE chat_session
      ADD CONSTRAINT chk_chat_session_closed_at
      CHECK (status <> 'closed' OR closed_at IS NOT NULL);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_chat_session_assigned_agent') THEN
    IF EXISTS (
      SELECT 1 FROM chat_session WHERE status = 'assigned' AND assigned_agent_id IS NULL
    ) THEN
      RAISE EXCEPTION 'Cannot add chk_chat_session_assigned_agent: assigned chat_session rows have NULL assigned_agent_id. Run npm run db:reset to re-seed clean data.';
    END IF;
    ALTER TABLE chat_session
      ADD CONSTRAINT chk_chat_session_assigned_agent
      CHECK (status <> 'assigned' OR assigned_agent_id IS NOT NULL);
  END IF;
END $$;

COMMIT;
