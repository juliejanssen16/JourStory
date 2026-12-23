BEGIN;
ALTER TABLE jourstory.reels ADD COLUMN repost_allowed boolean NOT NULL DEFAULT false;
CREATE TABLE jourstory.reel_reposts(
 post text NOT NULL REFERENCES jourstory.reels(post) ON DELETE CASCADE,
 actor text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 revision bigint NOT NULL CHECK(revision>0), created bigint NOT NULL,
 PRIMARY KEY(post,actor)
);
CREATE INDEX reel_reposts_actor ON jourstory.reel_reposts(actor,created DESC);
ALTER TABLE jourstory.reel_reposts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.reel_reposts FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.reel_repost_visible(viewer text,sharer text,pid text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.reel_reposts s JOIN jourstory.reels r ON r.post=s.post JOIN jourstory.posts p ON p.id=s.post
 WHERE s.post=pid AND s.actor=sharer AND r.repost_allowed AND s.revision=p.revision AND s.actor<>p.author
 AND jourstory.approved_viewer(viewer,sharer) AND jourstory.member_visible(sharer,viewer)
 AND jourstory.post_visible(viewer,pid) AND jourstory.post_visible(sharer,pid))
$$;
CREATE FUNCTION jourstory.erase_reel_reposts_pair() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.actor; b:=OLD.target; ELSE a:=NEW.actor; b:=NEW.target; END IF;
 DELETE FROM jourstory.reel_reposts s USING jourstory.posts p WHERE p.id=s.post AND
 ((s.actor=a AND p.author=b) OR (TG_OP='INSERT' AND s.actor=b AND p.author=a));
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER reel_reposts_unfollow AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.erase_reel_reposts_pair();
CREATE TRIGGER reel_reposts_block AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.erase_reel_reposts_pair();
CREATE FUNCTION jourstory.erase_reel_reposts_edit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.revision IS DISTINCT FROM OLD.revision THEN DELETE FROM jourstory.reel_reposts WHERE post=NEW.id; END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER reel_reposts_edit AFTER UPDATE OF revision ON jourstory.posts FOR EACH ROW EXECUTE FUNCTION jourstory.erase_reel_reposts_edit();
CREATE FUNCTION jourstory.erase_reel_reposts_permission() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT NEW.repost_allowed THEN DELETE FROM jourstory.reel_reposts WHERE post=NEW.post; END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER reel_reposts_permission AFTER UPDATE OF repost_allowed ON jourstory.reels FOR EACH ROW EXECUTE FUNCTION jourstory.erase_reel_reposts_permission();
REVOKE ALL ON FUNCTION jourstory.reel_repost_visible(text,text,text),jourstory.erase_reel_reposts_pair(),jourstory.erase_reel_reposts_edit(),jourstory.erase_reel_reposts_permission() FROM PUBLIC,anon,authenticated;
COMMIT;
