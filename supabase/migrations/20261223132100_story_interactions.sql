BEGIN;
ALTER TABLE jourstory.stories ADD COLUMN highlighted boolean NOT NULL DEFAULT false;
ALTER TABLE jourstory.stories ADD CONSTRAINT story_highlight_limit CHECK(NOT highlighted OR expires=created+172800000);
CREATE TABLE jourstory.story_likes (
 story text NOT NULL REFERENCES jourstory.stories(id) ON DELETE CASCADE,
 actor text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 created bigint NOT NULL, PRIMARY KEY(story,actor)
);
CREATE INDEX story_likes_actor ON jourstory.story_likes(actor);
ALTER TABLE jourstory.story_likes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.story_likes FROM PUBLIC,anon,authenticated;
ALTER TABLE jourstory.notices ADD COLUMN story text REFERENCES jourstory.stories(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX story_like_notice_unique ON jourstory.notices(story,actor) WHERE kind='story-like';
ALTER TABLE jourstory.direct_messages ADD COLUMN story_reply_to text REFERENCES jourstory.stories(id) ON DELETE SET NULL;
ALTER TABLE jourstory.direct_messages ADD COLUMN is_story_reply boolean NOT NULL DEFAULT false;
ALTER TABLE jourstory.direct_messages ADD CONSTRAINT story_reply_reference CHECK(story_reply_to IS NULL OR is_story_reply);
CREATE INDEX dm_story_reply_ref ON jourstory.direct_messages(story_reply_to);
-- A highlighted followers story uses a snapshot of eligible followers, not future followers.
CREATE OR REPLACE FUNCTION jourstory.story_visible(viewer text,sid text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.stories s WHERE s.id=sid AND s.hidden=0
 AND s.expires>(extract(epoch from statement_timestamp())*1000)::bigint
 AND jourstory.approved_viewer(viewer,s.author)
 AND (s.author=viewer OR (s.audience='followers' AND NOT s.highlighted) OR ((s.audience='selected' OR s.highlighted)
 AND jourstory.member_visible(s.author,viewer)
 AND EXISTS(SELECT 1 FROM jourstory.signup_control g JOIN jourstory.profiles v ON v.id=viewer JOIN jourstory.profiles a ON a.id=s.author
 WHERE g.slot=1 AND g.mode<>'public' AND NOT g.instant_operated AND NOT g.community_paused
 AND v.age_confirmed=1 AND a.age_confirmed=1 AND v.accepted_version=g.policy_version AND a.accepted_version=g.policy_version)
 AND EXISTS(SELECT 1 FROM jourstory.story_audience_members m WHERE m.story=s.id AND m.recipient=viewer))))
$$;
-- Delete likes and their activity when the followed creator is unfollowed; a block
-- also covers the reverse direction, even if a follow relationship is already absent.
CREATE FUNCTION jourstory.erase_story_reactions_on_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text; both_directions boolean;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.actor; b:=OLD.target; both_directions:=false; ELSE a:=NEW.actor; b:=NEW.target; both_directions:=true; END IF;
 DELETE FROM jourstory.notices n USING jourstory.stories s WHERE n.kind='story-like' AND n.story=s.id
   AND ((n.actor=a AND s.author=b) OR (both_directions AND n.actor=b AND s.author=a));
 DELETE FROM jourstory.story_likes l USING jourstory.stories s WHERE l.story=s.id
   AND ((l.actor=a AND s.author=b) OR (both_directions AND l.actor=b AND s.author=a));
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER story_likes_unfollow AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.erase_story_reactions_on_revocation();
CREATE TRIGGER story_likes_block AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.erase_story_reactions_on_revocation();
CREATE OR REPLACE FUNCTION jourstory.push_notice_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.kind IN ('like','comment-reaction','story-like','comment','reply','follow-approved','edit-review') THEN
  PERFORM jourstory.queue_push_event(NEW.target,NEW.actor,CASE WHEN NEW.kind IN ('like','comment-reaction','story-like') THEN 'reactions' WHEN NEW.kind='follow-approved' THEN 'connections' WHEN NEW.kind='edit-review' THEN 'edits' ELSE 'comments' END,'notice',NEW.id,NEW.created);
 END IF; RETURN NEW;
END;$$;
CREATE FUNCTION jourstory.story_like_notice_visible(owner text,liker text,sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.story_likes l JOIN jourstory.stories s ON s.id=l.story JOIN jourstory.profiles p ON p.id=liker JOIN jourstory.signup_control g ON g.slot=1
 WHERE l.story=sid AND l.actor=liker AND s.author=owner AND p.age_confirmed=1 AND p.accepted_version=g.policy_version
 AND g.mode<>'public' AND NOT g.instant_operated AND NOT g.community_paused AND jourstory.member_visible(owner,liker) AND jourstory.story_visible(liker,sid) AND jourstory.story_visible(owner,sid))
$$;
REVOKE ALL ON FUNCTION jourstory.story_like_notice_visible(text,text,text),jourstory.erase_story_reactions_on_revocation() FROM PUBLIC,anon,authenticated;
COMMIT;
