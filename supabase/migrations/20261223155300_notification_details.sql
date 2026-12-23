BEGIN;
ALTER TABLE jourstory.push_devices ADD COLUMN interaction_preview_at bigint;
CREATE INDEX dm_reactions_recent ON jourstory.dm_reactions(created DESC);
CREATE INDEX group_reactions_recent ON jourstory.chat_group_reactions(created DESC);
ALTER TABLE jourstory.push_events DROP CONSTRAINT push_events_source_check;
ALTER TABLE jourstory.push_events ADD CONSTRAINT push_events_source_check CHECK(source IN ('notice','message','follow','dm-reaction','test','group-message','group-reaction'));
CREATE OR REPLACE FUNCTION jourstory.push_dm_reaction_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t text;
BEGIN
 IF TG_OP='UPDATE' AND OLD.emoji=NEW.emoji THEN RETURN NEW; END IF;
 SELECT m.author INTO t FROM jourstory.direct_messages m WHERE m.id=NEW.message AND m.recipient=NEW.actor AND m.author<>NEW.actor;
 IF t IS NOT NULL THEN PERFORM jourstory.queue_push_event(t,NEW.actor,'reactions','dm-reaction',NEW.message,NEW.created); END IF;
 RETURN NEW;
END;$$;
DROP TRIGGER push_dm_reaction ON jourstory.dm_reactions;
CREATE TRIGGER push_dm_reaction AFTER INSERT OR UPDATE OF emoji ON jourstory.dm_reactions FOR EACH ROW EXECUTE FUNCTION jourstory.push_dm_reaction_trigger();
CREATE FUNCTION jourstory.push_group_reaction_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t text;
BEGIN
 IF TG_OP='UPDATE' AND OLD.emoji=NEW.emoji THEN RETURN NEW; END IF;
 SELECT m.author INTO t FROM jourstory.chat_group_messages m WHERE m.id=NEW.message AND m.group_id=NEW.group_id AND m.author<>NEW.actor;
 IF t IS NOT NULL THEN PERFORM jourstory.queue_push_event(t,NEW.actor,'reactions','group-reaction',NEW.message,NEW.created); END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER push_group_reaction AFTER INSERT OR UPDATE OF emoji ON jourstory.chat_group_reactions FOR EACH ROW EXECUTE FUNCTION jourstory.push_group_reaction_trigger();
REVOKE ALL ON FUNCTION jourstory.push_group_reaction_trigger() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.push_changed_comment_reaction() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.kind='comment-reaction' AND NEW.created IS DISTINCT FROM OLD.created THEN
  PERFORM jourstory.queue_push_event(NEW.target,NEW.actor,'reactions','notice',NEW.id,NEW.created);
 END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER push_changed_comment_reaction AFTER UPDATE OF created ON jourstory.notices FOR EACH ROW EXECUTE FUNCTION jourstory.push_changed_comment_reaction();
REVOKE ALL ON FUNCTION jourstory.push_changed_comment_reaction() FROM PUBLIC,anon,authenticated;
COMMIT;
