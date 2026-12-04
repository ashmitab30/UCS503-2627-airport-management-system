-- 029_staff_invitations.sql
-- Stores SHA-256 hashes of single-use staff invitation tokens (never plaintext).
-- Safe to re-run; runs in a single transaction.

BEGIN;

CREATE TABLE IF NOT EXISTS staff_invitation (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_invitation_user_id
  ON staff_invitation (user_id);

CREATE INDEX IF NOT EXISTS idx_staff_invitation_token_hash
  ON staff_invitation (token_hash);

COMMIT;
