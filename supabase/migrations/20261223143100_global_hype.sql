BEGIN;
CREATE TABLE jourstory.global_hype_votes (
 post text NOT NULL REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 actor text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 revision bigint NOT NULL CHECK(revision>0), vote smallint NOT NULL CHECK(vote IN (-1,1)), changed bigint NOT NULL,
 PRIMARY KEY(post,actor)
);
CREATE INDEX global_hype_actor ON jourstory.global_hype_votes(actor);
ALTER TABLE jourstory.global_hype_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.global_hype_votes FROM PUBLIC,anon,authenticated;
-- The global feed is limited to the approved adult beta. A member can see and vote
-- only on currently eligible Global posts, and private clips are never included.
CREATE FUNCTION jourstory.global_hype_visible(viewer text,pid text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.posts p JOIN jourstory.profiles a ON p.author=a.id
 JOIN jourstory.profiles v ON v.id=viewer JOIN jourstory.signup_control g ON g.slot=1
 WHERE p.id=pid AND p.audience='global' AND p.hidden=0 AND NOT EXISTS(SELECT 1 FROM jourstory.reels r WHERE r.post=pid)
 AND g.mode<>'public' AND NOT g.instant_operated AND NOT g.community_paused
 AND v.age_confirmed=1 AND a.age_confirmed=1 AND v.accepted_version=g.policy_version AND a.accepted_version=g.policy_version
 AND jourstory.member_visible(viewer,viewer) AND jourstory.post_visible(viewer,pid))
$$;
CREATE FUNCTION jourstory.erase_global_hype_post() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.revision IS DISTINCT FROM OLD.revision OR NEW.audience IS DISTINCT FROM OLD.audience OR NEW.hidden<>0 THEN
 DELETE FROM jourstory.global_hype_votes WHERE post=NEW.id;
 END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER global_hype_post AFTER UPDATE OF revision,audience,hidden ON jourstory.posts FOR EACH ROW EXECUTE FUNCTION jourstory.erase_global_hype_post();
CREATE FUNCTION jourstory.erase_global_hype_block() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM jourstory.global_hype_votes v USING jourstory.posts p WHERE p.id=v.post AND
 ((v.actor=NEW.actor AND p.author=NEW.target) OR (v.actor=NEW.target AND p.author=NEW.actor));
 RETURN NEW;
END;$$;
CREATE TRIGGER global_hype_block AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.erase_global_hype_block();
CREATE FUNCTION jourstory.erase_global_hype_profile() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.privacy_paused_at IS NOT NULL OR NEW.age_confirmed<>1 OR NEW.accepted_version IS DISTINCT FROM OLD.accepted_version THEN
 DELETE FROM jourstory.global_hype_votes v USING jourstory.posts p WHERE p.id=v.post AND (v.actor=NEW.id OR p.author=NEW.id);
 END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER global_hype_profile AFTER UPDATE OF privacy_paused_at,age_confirmed,accepted_version ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.erase_global_hype_profile();
CREATE FUNCTION jourstory.erase_global_hype_suspension() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM jourstory.global_hype_votes v USING jourstory.posts p WHERE p.id=v.post AND (v.actor=NEW.profile_id OR p.author=NEW.profile_id);
 RETURN NEW;
END;$$;
CREATE TRIGGER global_hype_suspension AFTER INSERT OR UPDATE ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.erase_global_hype_suspension();
REVOKE ALL ON FUNCTION jourstory.global_hype_visible(text,text),jourstory.erase_global_hype_post(),jourstory.erase_global_hype_block(),jourstory.erase_global_hype_profile(),jourstory.erase_global_hype_suspension() FROM PUBLIC,anon,authenticated;
COMMIT;
