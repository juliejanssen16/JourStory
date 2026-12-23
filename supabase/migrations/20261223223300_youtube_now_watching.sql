BEGIN;
ALTER TABLE jourstory.profiles ADD COLUMN youtube_share_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE jourstory.profiles ADD COLUMN youtube_consent_at bigint;
CREATE TABLE jourstory.youtube_now (
 profile_id text PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 video_id text NOT NULL CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
 title text NOT NULL CHECK (char_length(title)<=100),
 created bigint NOT NULL,
 expires bigint NOT NULL CHECK (expires>created AND expires<=created+3600000)
);
ALTER TABLE jourstory.youtube_now ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.youtube_now FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.youtube_clear_on_profile_change() RETURNS trigger LANGUAGE plpgsql SET search_path=jourstory,public AS $$
BEGIN
 IF NOT NEW.youtube_share_enabled OR NEW.privacy_paused_at IS NOT NULL OR (NEW.sensitive_profile AND NOT OLD.sensitive_profile) THEN
  DELETE FROM youtube_now WHERE profile_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER youtube_clear_profile AFTER UPDATE OF youtube_share_enabled,privacy_paused_at,sensitive_profile ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.youtube_clear_on_profile_change();
CREATE FUNCTION jourstory.youtube_clear_on_suspension() RETURNS trigger LANGUAGE plpgsql SET search_path=jourstory,public AS $$
BEGIN
 DELETE FROM youtube_now WHERE profile_id=NEW.profile_id;
 RETURN NEW;
END $$;
CREATE TRIGGER youtube_clear_suspended AFTER INSERT ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.youtube_clear_on_suspension();
REVOKE ALL ON FUNCTION jourstory.youtube_clear_on_profile_change(),jourstory.youtube_clear_on_suspension() FROM PUBLIC,anon,authenticated;
COMMIT;
