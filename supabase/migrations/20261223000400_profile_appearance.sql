BEGIN;
ALTER TABLE jourstory.profiles ADD COLUMN profile_gradient text NOT NULL DEFAULT '' CHECK(profile_gradient='' OR profile_gradient ~ '^#[0-9a-f]{6},#[0-9a-f]{6}(,#[0-9a-f]{6})?$');
ALTER TABLE jourstory.profiles ADD COLUMN banner_key text;
ALTER TABLE jourstory.profiles ADD COLUMN banner_alt text NOT NULL DEFAULT '' CHECK(char_length(banner_alt)<=220);
CREATE FUNCTION jourstory.queue_removed_banner() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.banner_key IS NOT DISTINCT FROM OLD.banner_key THEN RETURN NULL; END IF;
 IF OLD.banner_key IS NOT NULL THEN
  INSERT INTO jourstory.media_cleanup_queue(object_key,queued) VALUES(OLD.banner_key,(extract(epoch from clock_timestamp())*1000)::bigint) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NULL;
END;
$$;
CREATE TRIGGER queue_deleted_profile_banner AFTER DELETE ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_banner();
CREATE TRIGGER queue_replaced_profile_banner AFTER UPDATE OF banner_key ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_banner();
REVOKE ALL ON FUNCTION jourstory.queue_removed_banner() FROM PUBLIC,anon,authenticated;
COMMIT;
