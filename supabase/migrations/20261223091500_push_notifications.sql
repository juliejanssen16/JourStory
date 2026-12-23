BEGIN;
CREATE TABLE jourstory.push_devices (
 id text PRIMARY KEY, profile_id text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 endpoint_hash text NOT NULL UNIQUE, subscription_cipher text NOT NULL,
 categories text[] NOT NULL CHECK(categories <@ ARRAY['messages','comments','reactions','connections']::text[] AND cardinality(categories) BETWEEN 1 AND 4),
 consent_version text NOT NULL, consent_at bigint NOT NULL, expires bigint NOT NULL, last_sent bigint NOT NULL DEFAULT 0, last_test bigint NOT NULL DEFAULT 0,
 day_start bigint NOT NULL DEFAULT 0, day_count integer NOT NULL DEFAULT 0 CHECK(day_count>=0),
 CHECK(expires>consent_at)
);
CREATE INDEX push_devices_owner ON jourstory.push_devices(profile_id);
CREATE TABLE jourstory.push_events (
 target text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 actor text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 category text NOT NULL CHECK(category IN ('messages','comments','reactions','connections')),
 source text NOT NULL CHECK(source IN ('notice','message','follow','dm-reaction','test')),
 ref text NOT NULL, created bigint NOT NULL, PRIMARY KEY(target,category)
);
ALTER TABLE jourstory.push_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.push_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.push_devices,jourstory.push_events FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.queue_push_event(t text,a text,c text,s text,r text,ts bigint) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF t<>a AND EXISTS(SELECT 1 FROM jourstory.push_devices d WHERE d.profile_id=t AND d.expires>ts AND c=ANY(d.categories)) THEN
  INSERT INTO jourstory.push_events(target,actor,category,source,ref,created) VALUES(t,a,c,s,r,ts)
  ON CONFLICT(target,category) DO UPDATE SET actor=EXCLUDED.actor,source=EXCLUDED.source,ref=EXCLUDED.ref,created=EXCLUDED.created;
 END IF;
END;$$;
CREATE FUNCTION jourstory.push_notice_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.kind IN ('like','comment-reaction','comment','reply','follow-approved') THEN
  PERFORM jourstory.queue_push_event(NEW.target,NEW.actor,CASE WHEN NEW.kind IN ('like','comment-reaction') THEN 'reactions' WHEN NEW.kind='follow-approved' THEN 'connections' ELSE 'comments' END,'notice',NEW.id,NEW.created);
 END IF; RETURN NEW;
END;$$;
CREATE FUNCTION jourstory.push_message_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN PERFORM jourstory.queue_push_event(NEW.recipient,NEW.author,'messages','message',NEW.id,NEW.created);RETURN NEW;END;$$;
CREATE FUNCTION jourstory.push_follow_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN PERFORM jourstory.queue_push_event(NEW.target,NEW.actor,'connections','follow',NEW.actor,NEW.created);RETURN NEW;END;$$;
CREATE FUNCTION jourstory.push_dm_reaction_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t text;
BEGIN
 SELECT CASE WHEN m.author=NEW.actor THEN m.recipient ELSE m.author END INTO t FROM jourstory.direct_messages m WHERE m.id=NEW.message AND (m.author=NEW.actor OR m.recipient=NEW.actor);
 IF t IS NOT NULL THEN PERFORM jourstory.queue_push_event(t,NEW.actor,'reactions','dm-reaction',NEW.message,NEW.created);END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER push_notice AFTER INSERT ON jourstory.notices FOR EACH ROW EXECUTE FUNCTION jourstory.push_notice_trigger();
CREATE TRIGGER push_message AFTER INSERT ON jourstory.direct_messages FOR EACH ROW EXECUTE FUNCTION jourstory.push_message_trigger();
CREATE TRIGGER push_follow AFTER INSERT ON jourstory.follow_requests FOR EACH ROW EXECUTE FUNCTION jourstory.push_follow_trigger();
CREATE TRIGGER push_dm_reaction AFTER INSERT ON jourstory.dm_reactions FOR EACH ROW EXECUTE FUNCTION jourstory.push_dm_reaction_trigger();
CREATE FUNCTION jourstory.clear_push_on_pause() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.privacy_paused_at IS NOT NULL THEN
  DELETE FROM jourstory.push_devices WHERE profile_id=NEW.id;
  DELETE FROM jourstory.push_events WHERE target=NEW.id OR actor=NEW.id;
 END IF;RETURN NEW;
END;$$;
CREATE FUNCTION jourstory.clear_push_on_suspension() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM jourstory.push_devices WHERE profile_id=NEW.profile_id;
 DELETE FROM jourstory.push_events WHERE target=NEW.profile_id OR actor=NEW.profile_id;
 RETURN NEW;
END;$$;
CREATE TRIGGER push_profile_pause AFTER UPDATE OF privacy_paused_at ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.clear_push_on_pause();
CREATE TRIGGER push_suspension AFTER INSERT ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.clear_push_on_suspension();
REVOKE ALL ON FUNCTION jourstory.queue_push_event(text,text,text,text,text,bigint),jourstory.push_notice_trigger(),jourstory.push_message_trigger(),jourstory.push_follow_trigger(),jourstory.push_dm_reaction_trigger(),jourstory.clear_push_on_pause(),jourstory.clear_push_on_suspension() FROM PUBLIC,anon,authenticated;
COMMIT;
