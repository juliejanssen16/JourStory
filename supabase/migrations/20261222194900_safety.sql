BEGIN;
CREATE TABLE IF NOT EXISTS jourstory.member_suspensions (
 profile_id text PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 basis text NOT NULL, reason text NOT NULL, created bigint NOT NULL
);
ALTER TABLE jourstory.member_suspensions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.member_suspensions FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS reports_reporter_created ON jourstory.reports(reporter, created);
CREATE INDEX IF NOT EXISTS legal_notices_email_created ON jourstory.legal_notices(lower(email), created);
ALTER TABLE jourstory.legal_notices ADD COLUMN IF NOT EXISTS receipt_sent_at bigint;
ALTER TABLE jourstory.legal_notices ADD COLUMN IF NOT EXISTS decision_sent_at bigint;
COMMIT;
