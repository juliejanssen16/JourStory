BEGIN;
CREATE SCHEMA IF NOT EXISTS jourstory;
REVOKE ALL ON SCHEMA jourstory FROM PUBLIC, anon, authenticated;
SET LOCAL search_path TO jourstory, public;
CREATE TABLE profiles (id TEXT PRIMARY KEY, auth_id TEXT NOT NULL UNIQUE, handle TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT 'rose', created BIGINT NOT NULL);
CREATE TABLE posts (id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, body TEXT NOT NULL, image_key TEXT, alt TEXT NOT NULL DEFAULT '', created BIGINT NOT NULL, hidden BIGINT NOT NULL DEFAULT 0);
CREATE INDEX posts_time ON posts(created DESC);
CREATE INDEX posts_author ON posts(author,created DESC);
CREATE TABLE likes (post TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, actor TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, created BIGINT NOT NULL, PRIMARY KEY(post,actor));
CREATE TABLE comments (id TEXT PRIMARY KEY, post TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, author TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, body TEXT NOT NULL, created BIGINT NOT NULL, hidden BIGINT NOT NULL DEFAULT 0);
CREATE INDEX comments_post ON comments(post,created);
CREATE TABLE following (actor TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, target TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, created BIGINT NOT NULL, PRIMARY KEY(actor,target), CHECK(actor<>target));
CREATE TABLE bookmarks (actor TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, post TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, created BIGINT NOT NULL, PRIMARY KEY(actor,post));
CREATE TABLE blocks (actor TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, target TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, PRIMARY KEY(actor,target), CHECK(actor<>target));
CREATE TABLE reports (id TEXT PRIMARY KEY, reporter TEXT REFERENCES profiles(id) ON DELETE SET NULL, target_type TEXT NOT NULL, target_id TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created BIGINT NOT NULL);
CREATE TABLE site_admin (slot BIGINT PRIMARY KEY CHECK(slot=1), auth_id TEXT NOT NULL);
CREATE TABLE notices (id TEXT PRIMARY KEY, target TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, actor TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, kind TEXT NOT NULL, post TEXT REFERENCES posts(id) ON DELETE CASCADE, created BIGINT NOT NULL, seen BIGINT NOT NULL DEFAULT 0);
CREATE INDEX notices_target ON notices(target,created DESC);

ALTER TABLE profiles ADD COLUMN avatar_key TEXT;
ALTER TABLE profiles ADD COLUMN accepted_version TEXT;
ALTER TABLE profiles ADD COLUMN accepted_at BIGINT;
ALTER TABLE profiles ADD COLUMN age_confirmed BIGINT NOT NULL DEFAULT 0;
CREATE TABLE stories (id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, body TEXT NOT NULL, image_key TEXT, alt TEXT NOT NULL DEFAULT '', created BIGINT NOT NULL, expires BIGINT NOT NULL, hidden BIGINT NOT NULL DEFAULT 0);
CREATE INDEX stories_expiry ON stories(expires);
CREATE TABLE moderation_actions (id TEXT PRIMARY KEY, recipient TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, target_type TEXT NOT NULL, target_id TEXT NOT NULL, reason TEXT NOT NULL, basis TEXT NOT NULL, action TEXT NOT NULL, created BIGINT NOT NULL, appeal TEXT, appeal_status TEXT);
CREATE INDEX moderation_recipient ON moderation_actions(recipient,created DESC);
CREATE TABLE legal_notices (id TEXT PRIMARY KEY, reporter TEXT REFERENCES profiles(id) ON DELETE SET NULL, name TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', location TEXT NOT NULL, explanation TEXT NOT NULL, anonymous_exception BIGINT NOT NULL DEFAULT 0, good_faith BIGINT NOT NULL, created BIGINT NOT NULL, status TEXT NOT NULL DEFAULT 'open', resolution TEXT, reviewed BIGINT);
CREATE INDEX legal_notice_status ON legal_notices(status,created DESC);

CREATE TABLE media_cleanup_queue (object_key TEXT PRIMARY KEY, queued BIGINT NOT NULL);
CREATE TABLE retention_state (slot BIGINT PRIMARY KEY CHECK(slot=1), last_run BIGINT, last_success BIGINT, orphan_cursor TEXT, stories_removed BIGINT NOT NULL DEFAULT 0, objects_removed BIGINT NOT NULL DEFAULT 0, errors BIGINT NOT NULL DEFAULT 0, lease_until BIGINT NOT NULL DEFAULT 0, last_source TEXT);
CREATE FUNCTION jourstory.queue_removed_media() RETURNS trigger LANGUAGE plpgsql SET search_path = jourstory, pg_catalog AS $$
DECLARE old_key text;
BEGIN
  IF TG_TABLE_NAME = 'profiles' THEN
    old_key := OLD.avatar_key;
    IF TG_OP='UPDATE' AND NEW.avatar_key IS NOT DISTINCT FROM OLD.avatar_key THEN RETURN NEW; END IF;
  ELSE
    old_key := OLD.image_key;
  END IF;
  IF old_key IS NOT NULL THEN
    INSERT INTO jourstory.media_cleanup_queue(object_key,queued) VALUES(old_key,(extract(epoch from clock_timestamp())*1000)::bigint) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER queue_deleted_post_photo AFTER DELETE ON posts FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_media();
CREATE TRIGGER queue_deleted_story_photo AFTER DELETE ON stories FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_media();
CREATE TRIGGER queue_deleted_profile_photo AFTER DELETE ON profiles FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_media();
CREATE TRIGGER queue_replaced_profile_photo AFTER UPDATE OF avatar_key ON profiles FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_media();

-- Defense in depth: no anonymous/authenticated client API access to application tables.
DO $$ DECLARE t record;
BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='jourstory'
 LOOP
   EXECUTE format('ALTER TABLE jourstory.%I ENABLE ROW LEVEL SECURITY',t.tablename);
   EXECUTE format('REVOKE ALL ON TABLE jourstory.%I FROM PUBLIC, anon, authenticated',t.tablename);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION jourstory.queue_removed_media() FROM PUBLIC, anon, authenticated;
COMMIT;
