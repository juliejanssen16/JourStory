BEGIN;
CREATE TABLE jourstory.quote_reposts (
 post text PRIMARY KEY REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 source text NOT NULL REFERENCES jourstory.posts(id) ON DELETE RESTRICT,
 source_revision bigint NOT NULL CHECK(source_revision>0),
 CHECK(post<>source)
);
CREATE INDEX quote_reposts_source_idx ON jourstory.quote_reposts(source);
ALTER TABLE jourstory.quote_reposts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.quote_reposts FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.quote_base_visible(viewer text,pid text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(
 SELECT 1 FROM jourstory.posts p
 WHERE p.id=pid AND p.hidden=0 AND jourstory.member_visible(viewer,p.author)
 AND (NOT EXISTS(SELECT 1 FROM jourstory.reels r WHERE r.post=p.id)
 OR (jourstory.reels_ready() AND p.audience='followers'
 AND EXISTS(SELECT 1 FROM jourstory.signup_control g JOIN jourstory.profiles v ON v.id=viewer JOIN jourstory.profiles a ON a.id=p.author
 WHERE g.slot=1 AND v.age_confirmed=1 AND a.age_confirmed=1 AND v.accepted_version=g.policy_version AND a.accepted_version=g.policy_version)))
 AND (p.author=viewer
 OR (p.audience='followers' AND jourstory.approved_viewer(viewer,p.author))
 OR (p.audience IN ('global','selected')
 AND EXISTS(SELECT 1 FROM jourstory.signup_control g JOIN jourstory.profiles v ON v.id=viewer JOIN jourstory.profiles a ON a.id=p.author
 WHERE g.slot=1 AND g.mode<>'public' AND NOT g.instant_operated AND NOT g.community_paused
 AND v.age_confirmed=1 AND a.age_confirmed=1 AND v.accepted_version=g.policy_version AND a.accepted_version=g.policy_version)
 AND jourstory.member_visible(p.author,viewer)
 AND (p.audience='global' OR (jourstory.approved_viewer(viewer,p.author) AND EXISTS(SELECT 1 FROM jourstory.post_audience_members m WHERE m.post=p.id AND m.recipient=viewer)))))
 )
$$;

-- Keep all pre-existing post visibility logic and additionally enforce both
-- the quote author's permission and every viewer's permission to the source.
CREATE OR REPLACE FUNCTION jourstory.post_visible(viewer text,pid text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jourstory.quote_base_visible(viewer,pid) AND NOT EXISTS(
  SELECT 1 FROM jourstory.quote_reposts q JOIN jourstory.posts c ON c.id=q.post
  WHERE q.post=pid AND NOT EXISTS(
   SELECT 1 FROM jourstory.posts s WHERE s.id=q.source AND s.revision=q.source_revision
    AND c.audience='followers' AND NOT EXISTS(SELECT 1 FROM jourstory.quote_reposts r WHERE r.post=s.id)
    AND jourstory.quote_base_visible(viewer,s.id) AND jourstory.quote_base_visible(c.author,s.id)
  )
 )
$$;
-- No nested quotes or copied content. The UI/API use one ordinary follower-only
-- post containing commentary plus one reference to the original post revision.
CREATE FUNCTION jourstory.quote_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM jourstory.posts c JOIN jourstory.posts s ON s.id=NEW.source
   WHERE c.id=NEW.post AND c.author<>s.author AND c.audience='followers'
   AND c.image_key IS NULL AND c.gif_id IS NULL AND s.revision=NEW.source_revision
   AND s.hidden=0 AND NOT EXISTS(SELECT 1 FROM jourstory.reels v WHERE v.post=s.id)
   AND NOT EXISTS(SELECT 1 FROM jourstory.quote_reposts q WHERE q.post=s.id OR q.source=c.id)
   AND jourstory.quote_base_visible(c.author,s.id)) THEN
   RAISE EXCEPTION 'Invalid quote source'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER quote_guard BEFORE INSERT OR UPDATE ON jourstory.quote_reposts FOR EACH ROW EXECUTE FUNCTION jourstory.quote_guard();
-- Remove the quote post and all ordinary interactions on source change.
CREATE FUNCTION jourstory.quote_erase_source() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  DELETE FROM jourstory.posts WHERE id IN (SELECT post FROM jourstory.quote_reposts WHERE source=OLD.id);
  RETURN OLD;
 END IF;
 IF ROW(NEW.revision,NEW.hidden,NEW.audience,NEW.body,NEW.image_key,NEW.alt,NEW.gif_id) IS DISTINCT FROM ROW(OLD.revision,OLD.hidden,OLD.audience,OLD.body,OLD.image_key,OLD.alt,OLD.gif_id) THEN
  DELETE FROM jourstory.posts WHERE id IN (SELECT post FROM jourstory.quote_reposts WHERE source=OLD.id);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER quote_erase_source_delete BEFORE DELETE ON jourstory.posts FOR EACH ROW EXECUTE FUNCTION jourstory.quote_erase_source();
CREATE TRIGGER quote_erase_source_change AFTER UPDATE OF revision,hidden,audience,body,image_key,alt,gif_id ON jourstory.posts FOR EACH ROW EXECUTE FUNCTION jourstory.quote_erase_source();
CREATE FUNCTION jourstory.quote_erase_pair() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text;
BEGIN
 IF TG_OP='DELETE' THEN a=OLD.actor; b=OLD.target; ELSE a=NEW.actor; b=NEW.target; END IF;
 DELETE FROM jourstory.posts WHERE id IN (SELECT q.post FROM jourstory.quote_reposts q JOIN jourstory.posts c ON c.id=q.post JOIN jourstory.posts s ON s.id=q.source
 WHERE ((c.author=a AND s.author=b) OR (TG_OP='INSERT' AND c.author=b AND s.author=a)));
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER quote_erase_unfollow AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.quote_erase_pair();
CREATE TRIGGER quote_erase_block AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.quote_erase_pair();
CREATE FUNCTION jourstory.quote_erase_selected() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM jourstory.posts WHERE id IN (SELECT q.post FROM jourstory.quote_reposts q JOIN jourstory.posts c ON c.id=q.post WHERE q.source=OLD.post AND c.author=OLD.recipient);
 RETURN OLD;
END $$;
CREATE TRIGGER quote_erase_selected AFTER DELETE ON jourstory.post_audience_members FOR EACH ROW EXECUTE FUNCTION jourstory.quote_erase_selected();
REVOKE ALL ON FUNCTION jourstory.quote_base_visible(text,text),jourstory.post_visible(text,text),jourstory.quote_guard(),jourstory.quote_erase_source(),jourstory.quote_erase_pair(),jourstory.quote_erase_selected() FROM PUBLIC,anon,authenticated;
COMMIT;
