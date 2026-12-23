BEGIN;
CREATE TABLE jourstory.profile_bells (
 subscriber text NOT NULL, publisher text NOT NULL, created bigint NOT NULL,
 PRIMARY KEY(subscriber,publisher), FOREIGN KEY(subscriber,publisher) REFERENCES jourstory.following(actor,target) ON DELETE CASCADE
);
CREATE INDEX profile_bells_publisher ON jourstory.profile_bells(publisher);
ALTER TABLE jourstory.profile_bells ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.profile_bells FROM PUBLIC,anon,authenticated;
ALTER TABLE jourstory.profiles ADD COLUMN in_app_popups boolean NOT NULL DEFAULT true;
ALTER TABLE jourstory.push_devices ADD COLUMN show_types boolean NOT NULL DEFAULT false;
ALTER TABLE jourstory.push_devices DROP CONSTRAINT push_devices_categories_check;
ALTER TABLE jourstory.push_devices ADD CONSTRAINT push_devices_categories_check CHECK(categories <@ ARRAY['messages','comments','reactions','connections','edits','subscriptions']::text[] AND cardinality(categories) BETWEEN 1 AND 6);
ALTER TABLE jourstory.push_events DROP CONSTRAINT push_events_category_check;
ALTER TABLE jourstory.push_events ADD CONSTRAINT push_events_category_check CHECK(category IN ('messages','comments','reactions','connections','edits','subscriptions'));
CREATE UNIQUE INDEX subscribed_post_notice_unique ON jourstory.notices(target,post) WHERE kind='subscribed-post';
CREATE UNIQUE INDEX subscribed_story_notice_unique ON jourstory.notices(target,story) WHERE kind='subscribed-story';
CREATE FUNCTION jourstory.bell_eligible(viewer text,author text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT viewer<>author AND EXISTS(SELECT 1 FROM jourstory.signup_control g JOIN jourstory.profiles p ON p.id=viewer JOIN jourstory.profiles a ON a.id=author WHERE g.slot=1
 AND g.mode='invite' AND NOT g.instant_operated AND NOT g.community_paused
 AND p.age_confirmed=1 AND a.age_confirmed=1 AND p.accepted_version=g.policy_version AND a.accepted_version=g.policy_version
 AND jourstory.approved_viewer(viewer,author) AND jourstory.member_visible(author,viewer))
$$;
CREATE FUNCTION jourstory.bell_notice_visible(viewer text,author text,k text,pid text,sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jourstory.bell_eligible(viewer,author) AND EXISTS(SELECT 1 FROM jourstory.profile_bells b WHERE b.subscriber=viewer AND b.publisher=author)
 AND ((k='subscribed-post' AND EXISTS(SELECT 1 FROM jourstory.posts p WHERE p.id=pid AND p.author=author AND EXISTS(SELECT 1 FROM jourstory.profile_bells b WHERE b.subscriber=viewer AND b.publisher=author AND b.created<=p.created) AND jourstory.post_visible(viewer,p.id)))
 OR (k='subscribed-story' AND EXISTS(SELECT 1 FROM jourstory.stories s WHERE s.id=sid AND s.author=author AND EXISTS(SELECT 1 FROM jourstory.profile_bells b WHERE b.subscriber=viewer AND b.publisher=author AND b.created<=s.created) AND jourstory.story_visible(viewer,s.id))))
$$;
-- Unsubscribing removes queued and visible old notifications, not the underlying content.
CREATE FUNCTION jourstory.bell_remove_notices() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM jourstory.notices n WHERE n.target=OLD.subscriber AND n.actor=OLD.publisher AND n.kind IN ('subscribed-post','subscribed-story');
 DELETE FROM jourstory.push_events e WHERE e.target=OLD.subscriber AND e.actor=OLD.publisher AND e.category='subscriptions';
 RETURN OLD;
END;$$;
CREATE TRIGGER bell_remove_notices AFTER DELETE ON jourstory.profile_bells FOR EACH ROW EXECUTE FUNCTION jourstory.bell_remove_notices();
CREATE FUNCTION jourstory.bell_block() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM jourstory.profile_bells b WHERE (b.subscriber=NEW.actor AND b.publisher=NEW.target) OR (b.subscriber=NEW.target AND b.publisher=NEW.actor);
 RETURN NEW;
END;$$;
CREATE TRIGGER bell_block AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.bell_block();
CREATE FUNCTION jourstory.bell_pause() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE p text;
BEGIN
 IF TG_TABLE_NAME='member_suspensions' THEN p:=NEW.profile_id;
 ELSE
  IF NEW.privacy_paused_at IS NULL AND NEW.age_confirmed=1 AND NEW.accepted_version IS NOT DISTINCT FROM OLD.accepted_version THEN RETURN NEW; END IF;
  p:=NEW.id;
 END IF;
 DELETE FROM jourstory.profile_bells b WHERE b.subscriber=p OR b.publisher=p;
 RETURN NEW;
END;$$;
CREATE TRIGGER bell_pause AFTER UPDATE OF privacy_paused_at,age_confirmed,accepted_version ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.bell_pause();
CREATE TRIGGER bell_suspension AFTER INSERT OR UPDATE ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.bell_pause();
CREATE OR REPLACE FUNCTION jourstory.push_notice_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.kind IN ('like','comment-reaction','story-like','comment','reply','follow-approved','edit-review','subscribed-post','subscribed-story') THEN
  PERFORM jourstory.queue_push_event(NEW.target,NEW.actor,CASE WHEN NEW.kind IN ('subscribed-post','subscribed-story') THEN 'subscriptions' WHEN NEW.kind IN ('like','comment-reaction','story-like') THEN 'reactions' WHEN NEW.kind='follow-approved' THEN 'connections' WHEN NEW.kind='edit-review' THEN 'edits' ELSE 'comments' END,'notice',NEW.id,NEW.created);
 END IF; RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION jourstory.bell_eligible(text,text),jourstory.bell_notice_visible(text,text,text,text,text),jourstory.bell_remove_notices(),jourstory.bell_block(),jourstory.bell_pause() FROM PUBLIC,anon,authenticated;
COMMIT;
