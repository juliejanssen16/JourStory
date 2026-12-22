BEGIN;
-- The selected beta explicitly forbids unrestricted account creation.
-- A future separately reviewed launch must remove this constraint deliberately.
ALTER TABLE jourstory.signup_control ADD CONSTRAINT signup_invite_beta_only CHECK (mode IN ('closed','invite'));
COMMIT;
