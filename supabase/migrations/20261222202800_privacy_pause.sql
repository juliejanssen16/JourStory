BEGIN;
ALTER TABLE jourstory.profiles ADD COLUMN IF NOT EXISTS privacy_paused_at bigint;
CREATE INDEX IF NOT EXISTS profiles_privacy_paused_idx ON jourstory.profiles(id) WHERE privacy_paused_at IS NOT NULL;
ALTER TABLE jourstory.signup_control ADD COLUMN IF NOT EXISTS controller_reviewed_at bigint;
ALTER TABLE jourstory.signup_control ADD COLUMN IF NOT EXISTS controller_review_version text;
UPDATE jourstory.signup_control SET policy_version='2026-12-22-privacy-3',mode='closed' WHERE slot=1;
COMMIT;
