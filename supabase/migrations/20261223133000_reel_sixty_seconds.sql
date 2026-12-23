BEGIN;
-- Existing clips satisfy the larger, still bounded limits.
ALTER TABLE jourstory.reels DROP CONSTRAINT reels_bytes_check;
ALTER TABLE jourstory.reels DROP CONSTRAINT reels_seconds_check;
ALTER TABLE jourstory.reels ADD CONSTRAINT reels_bytes_check CHECK(bytes>0 AND bytes<=12582912);
ALTER TABLE jourstory.reels ADD CONSTRAINT reels_seconds_check CHECK(seconds>0 AND seconds<=60);
COMMIT;
