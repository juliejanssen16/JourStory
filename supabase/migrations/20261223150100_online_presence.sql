BEGIN;
-- Default on for people who have seen the notice; never publish an existing
-- account's activity until that member has acknowledged the notice or chosen off.
ALTER TABLE jourstory.profiles ADD COLUMN presence_enabled boolean NOT NULL DEFAULT true,
 ADD COLUMN presence_notice_seen boolean NOT NULL DEFAULT false;
CREATE TABLE jourstory.online_presence (
 profile_id text PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 expires bigint NOT NULL CHECK(expires>0)
);
ALTER TABLE jourstory.online_presence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.online_presence FROM PUBLIC,anon,authenticated;
-- One short lease, with no login/activity history retained. Pausing an account
-- or changing the preference cuts the live lease immediately.
CREATE FUNCTION jourstory.presence_profile_changed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT NEW.presence_enabled OR NOT NEW.presence_notice_seen OR NEW.privacy_paused_at IS NOT NULL OR NEW.age_confirmed<>1 OR NEW.accepted_version IS DISTINCT FROM OLD.accepted_version THEN
  DELETE FROM jourstory.online_presence WHERE profile_id=NEW.id;
 END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER presence_profile_changed AFTER UPDATE OF presence_enabled,presence_notice_seen,privacy_paused_at,age_confirmed,accepted_version ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.presence_profile_changed();
CREATE FUNCTION jourstory.presence_suspended() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM jourstory.online_presence WHERE profile_id=NEW.profile_id;
 RETURN NEW;
END;$$;
CREATE TRIGGER presence_suspended AFTER INSERT OR UPDATE ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.presence_suspended();
REVOKE ALL ON FUNCTION jourstory.presence_profile_changed(),jourstory.presence_suspended() FROM PUBLIC,anon,authenticated;
COMMIT;
