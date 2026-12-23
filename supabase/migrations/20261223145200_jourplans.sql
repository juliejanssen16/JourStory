BEGIN;
CREATE TABLE jourstory.jourplans(
 id text PRIMARY KEY, creator text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 1 AND 100),
 notes text NOT NULL DEFAULT '' CHECK(char_length(notes)<=600),
 starts bigint NOT NULL, timezone text NOT NULL CHECK(char_length(timezone) BETWEEN 1 AND 100),
 created bigint NOT NULL, revision bigint NOT NULL DEFAULT 1 CHECK(revision>0), cancelled bigint,
 CHECK(starts>created)
);
CREATE TABLE jourstory.jourplan_members(
 plan text NOT NULL REFERENCES jourstory.jourplans(id) ON DELETE CASCADE,
 member text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 rsvp text NOT NULL DEFAULT 'pending' CHECK(rsvp IN ('pending','yes','maybe','no')),
 changed bigint, PRIMARY KEY(plan,member)
);
CREATE INDEX jourplan_members_member ON jourstory.jourplan_members(member,plan);
CREATE TABLE jourstory.jourplan_messages(
 id text PRIMARY KEY, plan text NOT NULL REFERENCES jourstory.jourplans(id) ON DELETE CASCADE,
 author text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 body text NOT NULL CHECK(char_length(btrim(body)) BETWEEN 1 AND 700), created bigint NOT NULL,
 hidden bigint NOT NULL DEFAULT 0 CHECK(hidden IN(0,1))
);
CREATE INDEX jourplan_messages_plan ON jourstory.jourplan_messages(plan,created,id);
CREATE TABLE jourstory.jourplan_report_revisions(
 report text PRIMARY KEY REFERENCES jourstory.reports(id) ON DELETE CASCADE,
 revision bigint NOT NULL CHECK(revision>0)
);
ALTER TABLE jourstory.jourplans ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.jourplan_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.jourplan_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.jourplan_report_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.jourplans,jourstory.jourplan_members,jourstory.jourplan_messages,jourstory.jourplan_report_revisions FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.jourplan_eligible(pid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.jourplans j WHERE j.id=pid
 AND EXISTS(SELECT 1 FROM jourstory.jourplan_members m WHERE m.plan=j.id AND m.member=j.creator)
 AND NOT EXISTS(SELECT 1 FROM jourstory.jourplan_members m JOIN jourstory.profiles p ON p.id=m.member
 WHERE m.plan=j.id AND (NOT p.dm_enabled OR p.age_confirmed<>1 OR p.accepted_version IS DISTINCT FROM
 (SELECT policy_version FROM jourstory.signup_control WHERE slot=1) OR NOT jourstory.member_visible(p.id,p.id)))
 AND NOT EXISTS(SELECT 1 FROM jourstory.jourplan_members x JOIN jourstory.jourplan_members y ON x.plan=y.plan
 WHERE x.plan=j.id AND x.member<>y.member AND (NOT jourstory.member_visible(x.member,y.member)
 OR ((x.member=j.creator OR y.member=j.creator) AND NOT jourstory.approved_viewer(x.member,y.member)))))
$$;
-- Permanently remove plans if any roster revocation makes them unsafe.
CREATE FUNCTION jourstory.jourplan_revoke_pair() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.actor; b:=OLD.target; ELSE a:=NEW.actor; b:=NEW.target; END IF;
 DELETE FROM jourstory.jourplans p WHERE EXISTS(SELECT 1 FROM jourstory.jourplan_members m WHERE m.plan=p.id AND m.member=a)
 AND EXISTS(SELECT 1 FROM jourstory.jourplan_members m WHERE m.plan=p.id AND m.member=b)
 AND (TG_TABLE_NAME='blocks' OR p.creator IN (a,b));
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER jourplan_follow_removed AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.jourplan_revoke_pair();
CREATE TRIGGER jourplan_block_added AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.jourplan_revoke_pair();
CREATE FUNCTION jourstory.jourplan_revoke_member() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE p text;
BEGIN
 IF TG_TABLE_NAME='member_suspensions' THEN p:=NEW.profile_id;
 ELSIF TG_OP='DELETE' THEN p:=OLD.id;
 ELSE
  IF NEW.dm_enabled AND NEW.privacy_paused_at IS NULL AND NEW.age_confirmed=1 AND NEW.accepted_version IS NOT DISTINCT FROM OLD.accepted_version THEN RETURN NEW; END IF;
  p:=NEW.id;
 END IF;
 DELETE FROM jourstory.jourplans j WHERE EXISTS(SELECT 1 FROM jourstory.jourplan_members m WHERE m.plan=j.id AND m.member=p);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER jourplan_profile_changed AFTER UPDATE OF dm_enabled,privacy_paused_at,age_confirmed,accepted_version ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.jourplan_revoke_member();
CREATE TRIGGER jourplan_profile_deleted BEFORE DELETE ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.jourplan_revoke_member();
CREATE TRIGGER jourplan_member_suspended AFTER INSERT OR UPDATE ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.jourplan_revoke_member();
REVOKE ALL ON FUNCTION jourstory.jourplan_eligible(text),jourstory.jourplan_revoke_pair(),jourstory.jourplan_revoke_member() FROM PUBLIC,anon,authenticated;
COMMIT;
