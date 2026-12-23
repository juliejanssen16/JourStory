BEGIN;
-- Preserve earlier groups’ explicit all-mutual consent and closure terms. New groups use creator-only mutual approval.
ALTER TABLE jourstory.chat_groups ADD COLUMN creator_only boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION jourstory.group_roster_eligible(gid text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.chat_groups g WHERE g.id=gid AND g.closed_at IS NULL
 AND (SELECT count(*) FROM jourstory.chat_group_members m WHERE m.group_id=g.id)=g.roster_size
 AND NOT EXISTS(SELECT 1 FROM jourstory.chat_group_members m JOIN jourstory.profiles p ON p.id=m.profile_id
 WHERE m.group_id=g.id AND (NOT p.dm_enabled OR p.age_confirmed<>1 OR p.accepted_version IS DISTINCT FROM
 (SELECT policy_version FROM jourstory.signup_control WHERE slot=1) OR NOT jourstory.member_visible(p.id,p.id)))
 AND g.creator IS NOT NULL AND EXISTS(SELECT 1 FROM jourstory.chat_group_members m WHERE m.group_id=g.id AND m.profile_id=g.creator)
 AND NOT EXISTS(SELECT 1 FROM jourstory.chat_group_members a JOIN jourstory.chat_group_members b ON a.group_id=b.group_id
 WHERE a.group_id=g.id AND a.profile_id<>b.profile_id AND (NOT jourstory.member_visible(a.profile_id,b.profile_id) OR ((NOT g.creator_only OR a.profile_id=g.creator OR b.profile_id=g.creator) AND NOT jourstory.approved_viewer(a.profile_id,b.profile_id)))))
$$;
CREATE OR REPLACE FUNCTION jourstory.group_revoke_pair() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text; gid text; t bigint;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.actor; b:=OLD.target; ELSE a:=NEW.actor; b:=NEW.target; END IF;
 t:=(extract(epoch from clock_timestamp())*1000)::bigint;
 FOR gid IN SELECT g.id FROM jourstory.chat_groups g JOIN jourstory.chat_group_members x ON x.group_id=g.id
 JOIN jourstory.chat_group_members y ON y.group_id=g.id WHERE x.profile_id=a AND y.profile_id=b AND g.closed_at IS NULL AND (TG_TABLE_NAME='blocks' OR NOT g.creator_only OR g.creator IN (a,b)) ORDER BY g.id
 LOOP PERFORM jourstory.group_close(gid,t); END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
COMMIT;
