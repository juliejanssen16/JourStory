BEGIN;
CREATE TABLE jourstory.scrapbook_albums(
 id text PRIMARY KEY, owner text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 1 AND 48),
 created bigint NOT NULL, invite_expires bigint NOT NULL, activated_at bigint,
 roster_size integer NOT NULL CHECK(roster_size BETWEEN 2 AND 6),
 CHECK(invite_expires=created+604800000)
);
CREATE TABLE jourstory.scrapbook_members(
 album text NOT NULL REFERENCES jourstory.scrapbook_albums(id) ON DELETE CASCADE,
 member text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 accepted_at bigint, PRIMARY KEY(album,member)
);
CREATE INDEX scrapbook_member_index ON jourstory.scrapbook_members(member);
CREATE TABLE jourstory.scrapbook_memories(
 id text PRIMARY KEY, album text NOT NULL REFERENCES jourstory.scrapbook_albums(id) ON DELETE CASCADE,
 author text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 caption text NOT NULL CHECK(char_length(caption)<=300),
 alt text NOT NULL CHECK(char_length(btrim(alt)) BETWEEN 1 AND 220),
 image_key text NOT NULL UNIQUE, bytes integer NOT NULL CHECK(bytes BETWEEN 12 AND 512000),
 mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp')),
 hidden bigint NOT NULL DEFAULT 0, created bigint NOT NULL
);
CREATE INDEX scrapbook_memory_album ON jourstory.scrapbook_memories(album,created);
CREATE TABLE jourstory.scrapbook_report_evidence(
 report text PRIMARY KEY REFERENCES jourstory.reports(id) ON DELETE CASCADE,
 author text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 reporter text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 content text NOT NULL, image_key text, bytes integer, mime text, expires bigint NOT NULL,
 CHECK((image_key IS NULL AND bytes IS NULL AND mime IS NULL) OR
 (image_key IS NOT NULL AND bytes BETWEEN 12 AND 512000 AND mime IN ('image/jpeg','image/png','image/webp')))
);
CREATE INDEX scrapbook_report_expiry ON jourstory.scrapbook_report_evidence(expires);
CREATE TABLE jourstory.scrapbook_egress(month_utc text PRIMARY KEY, bytes bigint NOT NULL CHECK(bytes>=0));
ALTER TABLE jourstory.scrapbook_albums ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.scrapbook_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.scrapbook_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.scrapbook_report_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.scrapbook_egress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.scrapbook_albums,jourstory.scrapbook_members,jourstory.scrapbook_memories,jourstory.scrapbook_report_evidence,jourstory.scrapbook_egress FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.scrapbook_open() RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.signup_control g WHERE g.slot=1 AND g.mode='invite' AND NOT g.instant_operated AND NOT g.community_paused AND g.controller_reviewed_at IS NOT NULL AND g.controller_review_version=g.policy_version AND g.safety_checked_at>(extract(epoch from statement_timestamp())*1000)::bigint-86400000)
$$;
CREATE FUNCTION jourstory.scrapbook_roster_eligible(aid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jourstory.scrapbook_open() AND EXISTS(SELECT 1 FROM jourstory.scrapbook_albums a WHERE a.id=aid
 AND (a.activated_at IS NOT NULL OR a.invite_expires>(extract(epoch from statement_timestamp())*1000)::bigint)
 AND (SELECT count(*) FROM jourstory.scrapbook_members m WHERE m.album=a.id)=a.roster_size
 AND EXISTS(SELECT 1 FROM jourstory.scrapbook_members m WHERE m.album=a.id AND m.member=a.owner AND m.accepted_at IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM jourstory.scrapbook_members m JOIN jourstory.profiles p ON p.id=m.member WHERE m.album=a.id
 AND (p.age_confirmed<>1 OR p.accepted_version IS DISTINCT FROM (SELECT policy_version FROM jourstory.signup_control WHERE slot=1) OR NOT jourstory.member_visible(p.id,p.id) OR NOT jourstory.approved_viewer(a.owner,p.id) OR NOT jourstory.approved_viewer(p.id,a.owner)))
 AND NOT EXISTS(SELECT 1 FROM jourstory.scrapbook_members m JOIN jourstory.scrapbook_members n ON m.album=n.album WHERE m.album=a.id AND NOT jourstory.member_visible(m.member,n.member)))
$$;
CREATE FUNCTION jourstory.scrapbook_visible(viewer text,aid text,active_only boolean) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jourstory.scrapbook_roster_eligible(aid)
 AND EXISTS(SELECT 1 FROM jourstory.scrapbook_albums a JOIN jourstory.scrapbook_members m ON a.id=m.album
 WHERE a.id=aid AND m.member=viewer AND (NOT active_only OR (a.activated_at IS NOT NULL AND m.accepted_at IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM jourstory.scrapbook_members n WHERE n.album=aid AND n.accepted_at IS NULL))))
$$;
-- Closing an immutable roster removes ordinary content; report evidence is independent.
CREATE FUNCTION jourstory.scrapbook_revoke_pair() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.actor; b:=OLD.target; ELSE a:=NEW.actor; b:=NEW.target; END IF;
 DELETE FROM jourstory.scrapbook_albums al USING jourstory.scrapbook_members x,jourstory.scrapbook_members y
 WHERE x.album=al.id AND y.album=al.id AND x.member=a AND y.member=b
 AND (TG_TABLE_NAME='blocks' OR al.owner IN (a,b));
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER scrapbook_unfollow AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.scrapbook_revoke_pair();
CREATE TRIGGER scrapbook_block AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.scrapbook_revoke_pair();
CREATE FUNCTION jourstory.scrapbook_revoke_profile() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE p text;
BEGIN
 IF TG_TABLE_NAME='member_suspensions' THEN p:=NEW.profile_id;
 ELSIF TG_OP='DELETE' THEN p:=OLD.id;
 ELSE
  IF NEW.privacy_paused_at IS NULL AND NEW.age_confirmed=1 AND NEW.accepted_version IS NOT DISTINCT FROM OLD.accepted_version THEN RETURN NEW; END IF;
  p:=NEW.id;
 END IF;
 DELETE FROM jourstory.scrapbook_albums a USING jourstory.scrapbook_members m WHERE a.id=m.album AND m.member=p;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER scrapbook_profile_delete BEFORE DELETE ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.scrapbook_revoke_profile();
CREATE TRIGGER scrapbook_profile_pause AFTER UPDATE OF privacy_paused_at,age_confirmed,accepted_version ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.scrapbook_revoke_profile();
CREATE TRIGGER scrapbook_suspend AFTER INSERT OR UPDATE ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.scrapbook_revoke_profile();
-- Retained report images stay referenced until their evidence expires.
CREATE TRIGGER scrapbook_memory_cleanup AFTER DELETE ON jourstory.scrapbook_memories FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_media();
CREATE TRIGGER scrapbook_evidence_cleanup AFTER DELETE ON jourstory.scrapbook_report_evidence FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_media();
REVOKE ALL ON FUNCTION jourstory.scrapbook_open(),jourstory.scrapbook_roster_eligible(text),jourstory.scrapbook_visible(text,text,boolean),jourstory.scrapbook_revoke_pair(),jourstory.scrapbook_revoke_profile() FROM PUBLIC,anon,authenticated;
COMMIT;
