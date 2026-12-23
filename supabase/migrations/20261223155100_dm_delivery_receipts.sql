BEGIN;
-- Per-current-revision acknowledgement only; no inferred historical delivery or timestamps.
ALTER TABLE jourstory.direct_messages ADD COLUMN delivered boolean NOT NULL DEFAULT false;
COMMIT;
