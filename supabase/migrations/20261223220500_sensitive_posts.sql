BEGIN;
ALTER TABLE jourstory.posts ADD COLUMN sensitive boolean NOT NULL DEFAULT false;
-- Even if an older API erroneously tries to submit or approve one, a sensitive
-- post can never be entered into the reviewed teen-facing snapshot set.
CREATE FUNCTION jourstory.prevent_sensitive_teen_snapshot() RETURNS trigger
LANGUAGE plpgsql SET search_path=jourstory,public AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM posts p WHERE p.id=NEW.post AND p.sensitive)
    AND NEW.status IN ('pending','approved') THEN
   RAISE EXCEPTION 'Sensitive posts cannot be reviewed for teen exposure';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sensitive_snapshot_guard BEFORE INSERT OR UPDATE ON jourstory.protected_safe_posts
FOR EACH ROW EXECUTE FUNCTION jourstory.prevent_sensitive_teen_snapshot();
COMMIT;
