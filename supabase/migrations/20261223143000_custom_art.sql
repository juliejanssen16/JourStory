BEGIN;
CREATE TABLE jourstory.custom_art_control(slot integer PRIMARY KEY CHECK(slot=1),enabled boolean NOT NULL DEFAULT false,reviewed_at bigint);
INSERT INTO jourstory.custom_art_control(slot) VALUES(1);
CREATE TABLE jourstory.custom_art(
 id text PRIMARY KEY,owner text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('e','s')),format text NOT NULL CHECK(format IN ('p','g')),
 label text NOT NULL CHECK(char_length(label) BETWEEN 1 AND 48),
 object_key text NOT NULL UNIQUE CHECK(object_key='art/'||id),
 bytes integer NOT NULL CHECK(bytes>0 AND bytes<=524288),
 width integer NOT NULL CHECK(width BETWEEN 1 AND 256),height integer NOT NULL CHECK(height BETWEEN 1 AND 256),
 frames integer NOT NULL CHECK(frames BETWEEN 1 AND 40),created bigint NOT NULL
);
CREATE INDEX custom_art_owner ON jourstory.custom_art(owner,created DESC);
CREATE TABLE jourstory.custom_art_reports(
 report text PRIMARY KEY REFERENCES jourstory.reports(id) ON DELETE CASCADE,
 asset text NOT NULL,marker text NOT NULL,object_key text NOT NULL CHECK(object_key='art/'||asset),
 format text NOT NULL CHECK(format IN ('p','g')),expires bigint NOT NULL
);
CREATE INDEX custom_art_report_expiry ON jourstory.custom_art_reports(expires);
CREATE INDEX custom_art_report_object ON jourstory.custom_art_reports(object_key);
CREATE TABLE jourstory.custom_art_egress(month_utc text PRIMARY KEY CHECK(month_utc ~ '^[0-9]{4}-[0-9]{2}$'),bytes bigint NOT NULL CHECK(bytes BETWEEN 0 AND 536870912));
ALTER TABLE jourstory.custom_art_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.custom_art ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.custom_art_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.custom_art_egress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.custom_art_control,jourstory.custom_art,jourstory.custom_art_reports,jourstory.custom_art_egress FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.custom_art_ready() RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.custom_art_control c CROSS JOIN jourstory.signup_control g WHERE c.slot=1 AND c.enabled AND c.reviewed_at IS NOT NULL AND g.slot=1 AND g.mode='invite' AND NOT g.instant_operated AND NOT g.community_paused AND g.controller_reviewed_at IS NOT NULL AND g.controller_review_version=g.policy_version AND g.safety_checked_at>(extract(epoch from clock_timestamp())*1000)::bigint-86400000)
$$;
CREATE FUNCTION jourstory.queue_removed_art() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO jourstory.media_cleanup_queue(object_key,queued) VALUES(OLD.object_key,(extract(epoch from clock_timestamp())*1000)::bigint) ON CONFLICT DO NOTHING;
 RETURN NULL;
END;
$$;
CREATE TRIGGER queue_deleted_art AFTER DELETE ON jourstory.custom_art FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_art();
CREATE TRIGGER queue_deleted_art_evidence AFTER DELETE ON jourstory.custom_art_reports FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_art();
-- Native catalogue IDs remain allowed exactly as before. Custom attachment
-- identifiers are syntax checked here and owned/gated by authenticated API.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['posts','comments','direct_messages','dm_report_evidence'] LOOP
  EXECUTE format('ALTER TABLE jourstory.%I DROP CONSTRAINT %I',t,t||'_gif_id_check');
  EXECUTE format('ALTER TABLE jourstory.%I ADD CONSTRAINT %I CHECK(gif_id IN (''heart'',''hug'',''hello'',''good-morning'',''good-night'',''thank-you'',''proud'',''you-got-this'',''yay'',''laugh'',''wow'',''sad'',''thinking'',''sleepy'',''coffee'',''flowers'',''rainbow'',''sparkle'',''okay'',''celebrate'') OR gif_id ~ ''^art:[es]:[pg]:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'')',t,t||'_gif_id_check');
 END LOOP;
END $$;
CREATE INDEX custom_art_posts ON jourstory.posts(gif_id) WHERE gif_id LIKE 'art:%';
CREATE INDEX custom_art_comments ON jourstory.comments(gif_id) WHERE gif_id LIKE 'art:%';
CREATE INDEX custom_art_dms ON jourstory.direct_messages(gif_id) WHERE gif_id LIKE 'art:%';
CREATE INDEX custom_art_group ON jourstory.chat_group_messages(gif_id) WHERE gif_id LIKE 'art:%';
REVOKE ALL ON FUNCTION jourstory.custom_art_ready(),jourstory.queue_removed_art() FROM PUBLIC,anon,authenticated;
COMMIT;
