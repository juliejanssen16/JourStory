BEGIN;
ALTER TABLE jourstory.profiles ADD COLUMN sensitive_profile boolean NOT NULL DEFAULT false;
-- Marking an adult profile must immediately withdraw all teen-facing approvals.
-- Unmarking it does not restore prior approvals; the owner reviews again.
CREATE FUNCTION jourstory.revoke_sensitive_profile_reviews() RETURNS trigger
LANGUAGE plpgsql SET search_path=jourstory,public AS $$
BEGIN
 IF NEW.sensitive_profile AND NOT OLD.sensitive_profile THEN
  UPDATE protected_safe_posts SET status='revoked' WHERE post IN (SELECT id FROM posts WHERE author=NEW.id) AND status IN ('pending','approved');
  UPDATE protected_safe_profiles SET requested=false WHERE owner=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sensitive_profile_revoke AFTER UPDATE OF sensitive_profile ON jourstory.profiles
FOR EACH ROW EXECUTE FUNCTION jourstory.revoke_sensitive_profile_reviews();
CREATE OR REPLACE FUNCTION jourstory.prevent_sensitive_teen_snapshot() RETURNS trigger
LANGUAGE plpgsql SET search_path=jourstory,public AS $$
DECLARE flagged boolean;
BEGIN
 IF NEW.status IN ('pending','approved') THEN
   SELECT p.sensitive OR u.sensitive_profile INTO flagged
   FROM posts p JOIN profiles u ON u.id=p.author WHERE p.id=NEW.post FOR SHARE OF u;
   IF flagged THEN RAISE EXCEPTION 'Sensitive posts cannot be reviewed for teen exposure'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION jourstory.prevent_sensitive_teen_profile() RETURNS trigger
LANGUAGE plpgsql SET search_path=jourstory,public AS $$
DECLARE flagged boolean;
BEGIN
 IF NEW.requested THEN
   SELECT p.sensitive_profile INTO flagged FROM profiles p WHERE p.id=NEW.owner FOR SHARE;
   IF flagged THEN RAISE EXCEPTION 'Sensitive profiles cannot opt into teen review'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sensitive_profile_review_guard BEFORE INSERT OR UPDATE ON jourstory.protected_safe_profiles
FOR EACH ROW EXECUTE FUNCTION jourstory.prevent_sensitive_teen_profile();
COMMIT;
