BEGIN;
ALTER TABLE jourstory.direct_messages ADD COLUMN has_voice boolean NOT NULL DEFAULT false;
ALTER TABLE jourstory.direct_messages DROP CONSTRAINT direct_messages_body_check;
ALTER TABLE jourstory.direct_messages ADD CONSTRAINT direct_messages_body_check
 CHECK(length(body)<=1000 AND (length(body)>0 OR gif_id IS NOT NULL OR is_post_share OR has_voice));
CREATE FUNCTION jourstory.voice_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='direct_messages' THEN IF NEW.has_voice IS NOT DISTINCT FROM OLD.has_voice THEN RETURN NEW; END IF; END IF;
 RAISE EXCEPTION 'Voice attachments are immutable; delete the original item instead.';
END;$$;
CREATE TRIGGER voice_message_flag_fixed BEFORE UPDATE OF has_voice ON jourstory.direct_messages FOR EACH ROW EXECUTE FUNCTION jourstory.voice_immutable();
REVOKE ALL ON FUNCTION jourstory.voice_immutable() FROM PUBLIC,anon,authenticated;
CREATE TABLE jourstory.voice_control(slot integer PRIMARY KEY CHECK(slot=1),enabled boolean NOT NULL DEFAULT false,reviewed_at bigint);
INSERT INTO jourstory.voice_control(slot) VALUES(1);
CREATE TABLE jourstory.voice_assets(
 id text PRIMARY KEY,owner text REFERENCES jourstory.profiles(id) ON DELETE SET NULL,object_key text UNIQUE NOT NULL,
 bytes bigint NOT NULL CHECK(bytes BETWEEN 46 AND 960044),duration_ms integer NOT NULL CHECK(duration_ms BETWEEN 1 AND 30000),created bigint NOT NULL,
 CHECK(object_key='voice/'||id)
);
CREATE TABLE jourstory.voice_notes(
 asset text PRIMARY KEY REFERENCES jourstory.voice_assets(id) ON DELETE CASCADE,
 post text UNIQUE REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 comment_id text UNIQUE REFERENCES jourstory.comments(id) ON DELETE CASCADE,
 message text UNIQUE REFERENCES jourstory.direct_messages(id) ON DELETE CASCADE,
 CHECK(num_nonnulls(post,comment_id,message)=1)
);
CREATE TRIGGER voice_association_fixed BEFORE UPDATE ON jourstory.voice_notes FOR EACH ROW EXECUTE FUNCTION jourstory.voice_immutable();
CREATE TABLE jourstory.voice_report_evidence(
 report text PRIMARY KEY REFERENCES jourstory.reports(id) ON DELETE CASCADE,
 asset text NOT NULL REFERENCES jourstory.voice_assets(id) ON DELETE CASCADE,expires bigint NOT NULL
);
CREATE INDEX voice_report_asset ON jourstory.voice_report_evidence(asset);
CREATE INDEX voice_assets_owner ON jourstory.voice_assets(owner);
CREATE TABLE jourstory.voice_egress(profile_id text REFERENCES jourstory.profiles(id) ON DELETE CASCADE,month_utc text NOT NULL,bytes bigint NOT NULL CHECK(bytes>=0),PRIMARY KEY(profile_id,month_utc));
-- Keep a separate global counter so account deletion does not reset the cost ceiling.
CREATE TABLE jourstory.voice_egress_total(month_utc text PRIMARY KEY,bytes bigint NOT NULL CHECK(bytes>=0));
ALTER TABLE jourstory.voice_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.voice_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.voice_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.voice_report_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.voice_egress ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.voice_egress_total ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.voice_control,jourstory.voice_assets,jourstory.voice_notes,jourstory.voice_report_evidence,jourstory.voice_egress,jourstory.voice_egress_total FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.voice_release() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM jourstory.voice_notes WHERE asset=OLD.asset) AND NOT EXISTS(SELECT 1 FROM jourstory.voice_report_evidence WHERE asset=OLD.asset)
 THEN DELETE FROM jourstory.voice_assets WHERE id=OLD.asset; END IF;
 RETURN OLD;
END;$$;
CREATE TRIGGER voice_note_removed AFTER DELETE ON jourstory.voice_notes FOR EACH ROW EXECUTE FUNCTION jourstory.voice_release();
CREATE TRIGGER voice_evidence_removed AFTER DELETE ON jourstory.voice_report_evidence FOR EACH ROW EXECUTE FUNCTION jourstory.voice_release();
CREATE FUNCTION jourstory.voice_queue_object() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO jourstory.media_cleanup_queue(object_key,queued) VALUES(OLD.object_key,(extract(epoch from clock_timestamp())*1000)::bigint) ON CONFLICT DO NOTHING;
 RETURN OLD;
END;$$;
CREATE TRIGGER voice_asset_removed AFTER DELETE ON jourstory.voice_assets FOR EACH ROW EXECUTE FUNCTION jourstory.voice_queue_object();
REVOKE ALL ON FUNCTION jourstory.voice_release(),jourstory.voice_queue_object() FROM PUBLIC,anon,authenticated;
-- Keep the existing private bucket and MIME restrictions; allow only canonical
-- audio/wav in addition to the prior list. Fixture environments have no storage schema.
DO $$ BEGIN
 IF to_regclass('storage.buckets') IS NOT NULL THEN
  EXECUTE $q$UPDATE storage.buckets SET allowed_mime_types=array_append(allowed_mime_types,'audio/wav') WHERE id='jourstory-private-media' AND allowed_mime_types IS NOT NULL AND NOT ('audio/wav'=ANY(allowed_mime_types))$q$;
 END IF;
END $$;
COMMIT;
