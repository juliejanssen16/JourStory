BEGIN;
ALTER TABLE jourstory.profiles ADD COLUMN receipt_consent_at bigint;
ALTER TABLE jourstory.profiles ADD COLUMN receipt_consent_version text;
ALTER TABLE jourstory.profiles ADD CONSTRAINT receipt_consent_pair CHECK((receipt_consent_at IS NULL)=(receipt_consent_version IS NULL));
CREATE TABLE jourstory.post_view_receipts(post text NOT NULL REFERENCES jourstory.posts(id) ON DELETE CASCADE,viewer text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,viewed_at bigint NOT NULL,PRIMARY KEY(post,viewer));
CREATE INDEX post_view_receipts_viewer ON jourstory.post_view_receipts(viewer);
CREATE INDEX post_view_receipts_expiry ON jourstory.post_view_receipts(viewed_at);
CREATE TABLE jourstory.story_view_receipts(story text NOT NULL REFERENCES jourstory.stories(id) ON DELETE CASCADE,viewer text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,viewed_at bigint NOT NULL,PRIMARY KEY(story,viewer));
CREATE INDEX story_view_receipts_viewer ON jourstory.story_view_receipts(viewer);
ALTER TABLE jourstory.post_view_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.story_view_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.post_view_receipts,jourstory.story_view_receipts FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.erase_view_receipts_on_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text;
BEGIN
 IF TG_TABLE_NAME='following' THEN a=OLD.actor;b=OLD.target;ELSE a=NEW.actor;b=NEW.target;END IF;
 DELETE FROM jourstory.post_view_receipts r USING jourstory.posts p WHERE p.id=r.post AND ((r.viewer=a AND p.author=b) OR (r.viewer=b AND p.author=a));
 DELETE FROM jourstory.story_view_receipts r USING jourstory.stories s WHERE s.id=r.story AND ((r.viewer=a AND s.author=b) OR (r.viewer=b AND s.author=a));
 RETURN NULL;
END;$$;
CREATE TRIGGER erase_receipts_after_unfollow AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.erase_view_receipts_on_revocation();
CREATE TRIGGER erase_receipts_after_block AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.erase_view_receipts_on_revocation();
REVOKE ALL ON FUNCTION jourstory.erase_view_receipts_on_revocation() FROM PUBLIC,anon,authenticated;
COMMIT;
