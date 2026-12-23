BEGIN;
ALTER TABLE jourstory.comments ADD COLUMN sensitive boolean NOT NULL DEFAULT false;
ALTER TABLE jourstory.stories ADD COLUMN sensitive boolean NOT NULL DEFAULT false;
ALTER TABLE jourstory.profile_statuses ADD COLUMN sensitive boolean NOT NULL DEFAULT false;
COMMIT;
