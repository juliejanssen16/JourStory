BEGIN;
ALTER TABLE jourstory.legal_notices ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'illegal-content' CHECK(kind IN ('illegal-content','privacy','support','appeal','accessibility'));
CREATE INDEX IF NOT EXISTS legal_notices_kind_status ON jourstory.legal_notices(kind,status,created DESC);
COMMIT;
