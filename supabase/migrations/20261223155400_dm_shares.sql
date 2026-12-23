BEGIN;
ALTER TABLE jourstory.direct_messages ADD COLUMN is_post_share boolean NOT NULL DEFAULT false,
 ADD COLUMN shared_post_id text REFERENCES jourstory.posts(id) ON DELETE SET NULL,
 ADD CONSTRAINT dm_share_reference CHECK(shared_post_id IS NULL OR is_post_share),
 ADD CONSTRAINT dm_share_type CHECK(NOT (is_post_share AND is_story_reply));
ALTER TABLE jourstory.direct_messages DROP CONSTRAINT direct_messages_body_check;
ALTER TABLE jourstory.direct_messages ADD CONSTRAINT direct_messages_body_check
 CHECK(length(body)<=1000 AND (length(body)>0 OR gif_id IS NOT NULL OR is_post_share));
CREATE INDEX dm_shared_post_ref ON jourstory.direct_messages(shared_post_id) WHERE shared_post_id IS NOT NULL;
COMMIT;
