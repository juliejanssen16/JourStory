BEGIN;
CREATE TABLE jourstory.guestbook_preferences(
 owner text PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 enabled_at bigint NOT NULL CHECK(enabled_at>0)
);
CREATE TABLE jourstory.guestbook_notes(
 id text PRIMARY KEY,
 owner text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 writer text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 body text NOT NULL DEFAULT '' CHECK(char_length(btrim(body))<=280),
 sticker text CHECK(sticker IN ('heart','flower','star','smile','cloud','coffee','hug','sparkle','cake','gift')),
 kind text NOT NULL DEFAULT 'note' CHECK(kind IN ('note','birthday')),
 created bigint NOT NULL CHECK(created>0),expires bigint NOT NULL CHECK(expires>created),
 approved_at bigint CHECK(approved_at IS NULL OR approved_at>=created),
 hidden boolean NOT NULL DEFAULT false,
 CHECK(owner<>writer),CHECK(char_length(btrim(body))>0 OR sticker IS NOT NULL)
);
CREATE INDEX guestbook_notes_owner ON jourstory.guestbook_notes(owner,created DESC);
CREATE INDEX guestbook_notes_writer ON jourstory.guestbook_notes(writer,created DESC);
CREATE INDEX guestbook_notes_expiry ON jourstory.guestbook_notes(expires);
ALTER TABLE jourstory.guestbook_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.guestbook_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.guestbook_preferences,jourstory.guestbook_notes FROM PUBLIC,anon,authenticated;
ALTER TABLE jourstory.notices ADD COLUMN guestbook_note text REFERENCES jourstory.guestbook_notes(id) ON DELETE CASCADE;
CREATE FUNCTION jourstory.guestbook_open() RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.signup_control g WHERE g.slot=1 AND g.mode='invite' AND NOT g.instant_operated AND NOT g.community_paused AND g.controller_reviewed_at IS NOT NULL AND g.controller_review_version=g.policy_version AND g.safety_checked_at>(extract(epoch from statement_timestamp())*1000)::bigint-86400000)
$$;
CREATE FUNCTION jourstory.guestbook_mutual(viewer text,target text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jourstory.guestbook_open() AND EXISTS(
 SELECT 1 FROM jourstory.profiles a JOIN jourstory.profiles b ON b.id=target WHERE a.id=viewer
 AND a.age_confirmed=1 AND b.age_confirmed=1 AND a.accepted_version=(SELECT policy_version FROM jourstory.signup_control WHERE slot=1) AND b.accepted_version=a.accepted_version
 AND jourstory.approved_viewer(viewer,target) AND jourstory.approved_viewer(target,viewer))
$$;
CREATE FUNCTION jourstory.guestbook_enabled(target text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.guestbook_preferences WHERE owner=target)
$$;
CREATE FUNCTION jourstory.guestbook_writable(viewer text,target text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT viewer<>target AND jourstory.guestbook_enabled(target) AND jourstory.guestbook_mutual(viewer,target)
$$;
-- Birthday module is independently installed after this migration. Fail closed
-- before it is present, and check its opt-in/date eligibility only at write time.
CREATE FUNCTION jourstory.guestbook_birthday_eligible(viewer text,target text) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE ok boolean;
BEGIN
 IF to_regprocedure('jourstory.birthday_wish_eligible(text,text)') IS NULL THEN RETURN false; END IF;
 EXECUTE 'SELECT jourstory.birthday_wish_eligible($1,$2)' INTO ok USING viewer,target;
 RETURN COALESCE(ok,false);
END;$$;
CREATE FUNCTION jourstory.guestbook_note_visible(viewer text,nid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.guestbook_notes n WHERE n.id=nid AND NOT n.hidden
 AND n.expires>(extract(epoch from statement_timestamp())*1000)::bigint
 AND jourstory.guestbook_writable(n.writer,n.owner)
 AND (viewer=n.owner OR viewer=n.writer OR (n.approved_at IS NOT NULL AND jourstory.guestbook_mutual(viewer,n.owner) AND jourstory.member_visible(viewer,n.writer) AND jourstory.member_visible(n.writer,viewer))))
$$;
CREATE FUNCTION jourstory.guestbook_notice_visible(target text,actor text,nid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.guestbook_notes n WHERE n.id=nid AND n.owner=target AND n.writer=actor AND n.approved_at IS NULL AND jourstory.guestbook_note_visible(target,n.id))
$$;
CREATE FUNCTION jourstory.guestbook_note_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NOT jourstory.guestbook_writable(NEW.writer,NEW.owner) OR NEW.approved_at IS NOT NULL OR NEW.hidden OR (NEW.kind='birthday' AND NOT jourstory.guestbook_birthday_eligible(NEW.writer,NEW.owner)) THEN RAISE EXCEPTION 'Guestbook submission unavailable'; END IF;
  IF (SELECT count(*) FROM jourstory.guestbook_notes WHERE owner=NEW.owner AND expires>NEW.created)>=30 THEN RAISE EXCEPTION 'Guestbook full'; END IF;
  IF (SELECT count(*) FROM jourstory.guestbook_notes WHERE owner=NEW.owner AND writer=NEW.writer AND approved_at IS NULL AND NOT hidden AND expires>NEW.created)>=2 THEN RAISE EXCEPTION 'Too many pending notes'; END IF;
 ELSE
  IF ROW(NEW.id,NEW.owner,NEW.writer,NEW.body,NEW.sticker,NEW.kind,NEW.created) IS DISTINCT FROM ROW(OLD.id,OLD.owner,OLD.writer,OLD.body,OLD.sticker,OLD.kind,OLD.created) THEN RAISE EXCEPTION 'Guestbook notes cannot be edited'; END IF;
  IF NOT NEW.hidden AND (NEW.approved_at IS DISTINCT FROM OLD.approved_at OR OLD.hidden) AND NOT jourstory.guestbook_writable(NEW.writer,NEW.owner) THEN RAISE EXCEPTION 'Guestbook unavailable'; END IF;
 END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER guestbook_note_guard BEFORE INSERT OR UPDATE ON jourstory.guestbook_notes FOR EACH ROW EXECUTE FUNCTION jourstory.guestbook_note_guard();
CREATE FUNCTION jourstory.guestbook_clear_notice() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.hidden OR NEW.approved_at IS NOT NULL THEN DELETE FROM jourstory.notices WHERE guestbook_note=NEW.id; END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER guestbook_clear_notice AFTER UPDATE OF approved_at,hidden ON jourstory.guestbook_notes FOR EACH ROW EXECUTE FUNCTION jourstory.guestbook_clear_notice();
CREATE FUNCTION jourstory.guestbook_opt_out() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN DELETE FROM jourstory.guestbook_notes WHERE owner=OLD.owner;RETURN OLD;END;$$;
CREATE TRIGGER guestbook_opt_out AFTER DELETE ON jourstory.guestbook_preferences FOR EACH ROW EXECUTE FUNCTION jourstory.guestbook_opt_out();
CREATE FUNCTION jourstory.guestbook_pair_revoked() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text;b text;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.actor;b:=OLD.target;ELSE a:=NEW.actor;b:=NEW.target;END IF;
 DELETE FROM jourstory.guestbook_notes WHERE (owner=a AND writer=b) OR (owner=b AND writer=a);
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END;$$;
CREATE TRIGGER guestbook_unfollow AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.guestbook_pair_revoked();
CREATE TRIGGER guestbook_block AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.guestbook_pair_revoked();
CREATE FUNCTION jourstory.guestbook_profile_revoked() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE pid text;
BEGIN
 IF TG_TABLE_NAME='member_suspensions' THEN pid:=NEW.profile_id;
 ELSE
  IF NEW.privacy_paused_at IS NULL AND NEW.age_confirmed=1 AND NEW.accepted_version IS NOT DISTINCT FROM OLD.accepted_version THEN RETURN NEW; END IF;
  pid:=NEW.id;
 END IF;
 DELETE FROM jourstory.guestbook_preferences WHERE owner=pid;
 DELETE FROM jourstory.guestbook_notes WHERE owner=pid OR writer=pid;
 RETURN NEW;
END;$$;
CREATE TRIGGER guestbook_pause AFTER UPDATE OF privacy_paused_at,age_confirmed,accepted_version ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.guestbook_profile_revoked();
CREATE TRIGGER guestbook_suspend AFTER INSERT OR UPDATE ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.guestbook_profile_revoked();
REVOKE ALL ON FUNCTION jourstory.guestbook_open(),jourstory.guestbook_mutual(text,text),jourstory.guestbook_enabled(text),jourstory.guestbook_writable(text,text),jourstory.guestbook_birthday_eligible(text,text),jourstory.guestbook_note_visible(text,text),jourstory.guestbook_notice_visible(text,text,text),jourstory.guestbook_note_guard(),jourstory.guestbook_clear_notice(),jourstory.guestbook_opt_out(),jourstory.guestbook_pair_revoked(),jourstory.guestbook_profile_revoked() FROM PUBLIC,anon,authenticated;
COMMIT;
