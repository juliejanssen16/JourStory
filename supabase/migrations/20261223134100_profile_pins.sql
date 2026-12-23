BEGIN;
CREATE TABLE jourstory.profile_pins (
 owner text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 post text PRIMARY KEY REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 slot integer NOT NULL CHECK(slot BETWEEN 1 AND 3),
 created bigint NOT NULL,
 UNIQUE(owner,slot)
);
ALTER TABLE jourstory.profile_pins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.profile_pins FROM PUBLIC,anon,authenticated;
-- The post must belong to this profile, regardless of the app route used.
CREATE FUNCTION jourstory.check_profile_pin_owner() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM jourstory.posts p WHERE p.id=NEW.post AND p.author=NEW.owner AND p.hidden=0) THEN
  RAISE EXCEPTION 'Pinned post must be an available post owned by the profile' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER check_profile_pin_owner BEFORE INSERT OR UPDATE ON jourstory.profile_pins FOR EACH ROW EXECUTE FUNCTION jourstory.check_profile_pin_owner();
-- Moderation removes the highlight without restoring it automatically.
CREATE FUNCTION jourstory.remove_hidden_profile_pin() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.hidden<>0 THEN DELETE FROM jourstory.profile_pins WHERE post=NEW.id; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER remove_hidden_profile_pin AFTER UPDATE OF hidden ON jourstory.posts FOR EACH ROW EXECUTE FUNCTION jourstory.remove_hidden_profile_pin();
REVOKE ALL ON FUNCTION jourstory.check_profile_pin_owner(),jourstory.remove_hidden_profile_pin() FROM PUBLIC,anon,authenticated;
COMMIT;
