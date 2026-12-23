BEGIN;
CREATE TABLE jourstory.spotify_connections (
 profile_id text PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 token_cipher text NOT NULL,
 consent_version text NOT NULL,
 consent_at bigint NOT NULL,
 expires bigint NOT NULL,
 checked_at bigint NOT NULL DEFAULT 0,
 next_check bigint NOT NULL DEFAULT 0,
 track_id text,
 track_name text,
 artist_name text,
 explicit boolean NOT NULL DEFAULT false,
 CHECK ((track_id IS NULL)=(track_name IS NULL) AND (track_name IS NULL)=(artist_name IS NULL))
);
CREATE TABLE jourstory.spotify_pending (
 profile_id text PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 state_hash text NOT NULL,
 verifier_cipher text NOT NULL,
 expires bigint NOT NULL
);
CREATE TABLE jourstory.spotify_limits (slot integer PRIMARY KEY CHECK(slot=1),retry_at bigint NOT NULL DEFAULT 0,manual_resume boolean NOT NULL DEFAULT false,rate_failures integer NOT NULL DEFAULT 0 CHECK(rate_failures>=0));
INSERT INTO jourstory.spotify_limits(slot) VALUES(1);
ALTER TABLE jourstory.spotify_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.spotify_pending ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.spotify_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.spotify_connections,jourstory.spotify_pending,jourstory.spotify_limits FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.clear_spotify_on_profile_pause() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.privacy_paused_at IS NOT NULL THEN
  DELETE FROM jourstory.spotify_connections WHERE profile_id=NEW.id;
  DELETE FROM jourstory.spotify_pending WHERE profile_id=NEW.id;
 END IF; RETURN NEW;
END;$$;
CREATE TRIGGER spotify_profile_pause AFTER UPDATE OF privacy_paused_at ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.clear_spotify_on_profile_pause();
CREATE FUNCTION jourstory.clear_spotify_on_suspension() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM jourstory.spotify_connections WHERE profile_id=NEW.profile_id;
 DELETE FROM jourstory.spotify_pending WHERE profile_id=NEW.profile_id;
 RETURN NEW;
END;$$;
CREATE TRIGGER spotify_suspension AFTER INSERT ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.clear_spotify_on_suspension();
REVOKE ALL ON FUNCTION jourstory.clear_spotify_on_profile_pause(),jourstory.clear_spotify_on_suspension() FROM PUBLIC,anon,authenticated;
COMMIT;
