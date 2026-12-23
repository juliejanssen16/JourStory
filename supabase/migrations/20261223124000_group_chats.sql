BEGIN;
CREATE TABLE jourstory.chat_groups (
 id text PRIMARY KEY, creator text REFERENCES jourstory.profiles(id) ON DELETE SET NULL,
 name text NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 48),
 icon text NOT NULL CHECK(icon IN ('heart','flower','star','moon','sparkle','coffee','rainbow','friends')),
 roster_size integer NOT NULL CHECK(roster_size BETWEEN 3 AND 8),
 created bigint NOT NULL, invite_expires bigint NOT NULL, opened bigint, closed_at bigint,
 CHECK(invite_expires>created), CHECK(opened IS NULL OR opened<=invite_expires)
);
CREATE TABLE jourstory.chat_group_members (
 group_id text NOT NULL REFERENCES jourstory.chat_groups(id) ON DELETE CASCADE,
 profile_id text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 accepted_at bigint, last_read bigint NOT NULL DEFAULT 0, PRIMARY KEY(group_id,profile_id)
);
CREATE INDEX chat_group_member_lookup ON jourstory.chat_group_members(profile_id,group_id);
CREATE TABLE jourstory.chat_group_messages (
 id text PRIMARY KEY, group_id text NOT NULL REFERENCES jourstory.chat_groups(id) ON DELETE CASCADE,
 author text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 body text NOT NULL CHECK(char_length(body)<=1000), gif_id text,
 created bigint NOT NULL, expires bigint NOT NULL,
 hidden bigint NOT NULL DEFAULT 0 CHECK(hidden IN (0,1)),
 CHECK(char_length(body)>0 OR gif_id IS NOT NULL), CHECK(expires=created+2592000000)
);
CREATE INDEX chat_group_msg_thread ON jourstory.chat_group_messages(group_id,created DESC);
CREATE INDEX chat_group_msg_expiry ON jourstory.chat_group_messages(expires);
ALTER TABLE jourstory.chat_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.chat_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.chat_group_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.chat_groups,jourstory.chat_group_members,jourstory.chat_group_messages FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.group_roster_eligible(gid text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.chat_groups g WHERE g.id=gid AND g.closed_at IS NULL
 AND (SELECT count(*) FROM jourstory.chat_group_members m WHERE m.group_id=g.id)=g.roster_size
 AND NOT EXISTS(SELECT 1 FROM jourstory.chat_group_members m JOIN jourstory.profiles p ON p.id=m.profile_id
 WHERE m.group_id=g.id AND (NOT p.dm_enabled OR p.age_confirmed<>1 OR p.accepted_version IS DISTINCT FROM
 (SELECT policy_version FROM jourstory.signup_control WHERE slot=1) OR NOT jourstory.member_visible(p.id,p.id)))
 AND NOT EXISTS(SELECT 1 FROM jourstory.chat_group_members a JOIN jourstory.chat_group_members b ON a.group_id=b.group_id
 WHERE a.group_id=g.id AND a.profile_id<>b.profile_id AND NOT jourstory.approved_viewer(a.profile_id,b.profile_id)))
$$;
CREATE FUNCTION jourstory.group_close(gid text,t bigint) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE member text;
BEGIN
 UPDATE jourstory.chat_groups SET closed_at=t WHERE id=gid AND closed_at IS NULL;
 DELETE FROM jourstory.chat_group_messages WHERE group_id=gid;
 FOR member IN SELECT m.profile_id FROM jourstory.chat_group_members m WHERE m.group_id=gid
 LOOP PERFORM jourstory.dm_signal(member); END LOOP;
END;$$;
CREATE FUNCTION jourstory.group_revoke_pair() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text; gid text; t bigint;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.actor; b:=OLD.target; ELSE a:=NEW.actor; b:=NEW.target; END IF;
 t:=(extract(epoch from clock_timestamp())*1000)::bigint;
 FOR gid IN SELECT g.id FROM jourstory.chat_groups g JOIN jourstory.chat_group_members x ON x.group_id=g.id
 JOIN jourstory.chat_group_members y ON y.group_id=g.id WHERE x.profile_id=a AND y.profile_id=b AND g.closed_at IS NULL ORDER BY g.id
 LOOP PERFORM jourstory.group_close(gid,t); END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER group_follow_removed AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.group_revoke_pair();
CREATE TRIGGER group_block_added AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.group_revoke_pair();
CREATE FUNCTION jourstory.group_revoke_member() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE p text; gid text; t bigint;
BEGIN
 IF TG_TABLE_NAME='member_suspensions' THEN p:=NEW.profile_id;
 ELSIF TG_OP='DELETE' THEN p:=OLD.id;
 ELSE
  IF NEW.dm_enabled AND NEW.privacy_paused_at IS NULL AND NEW.age_confirmed=1 AND NEW.accepted_version IS NOT DISTINCT FROM OLD.accepted_version THEN RETURN NEW; END IF;
  p:=NEW.id;
 END IF;
 t:=(extract(epoch from clock_timestamp())*1000)::bigint;
 FOR gid IN SELECT g.id FROM jourstory.chat_groups g JOIN jourstory.chat_group_members m ON m.group_id=g.id
 WHERE m.profile_id=p AND g.closed_at IS NULL ORDER BY g.id
 LOOP PERFORM jourstory.group_close(gid,t); END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER group_profile_changed AFTER UPDATE OF dm_enabled,privacy_paused_at,age_confirmed,accepted_version ON jourstory.profiles
 FOR EACH ROW EXECUTE FUNCTION jourstory.group_revoke_member();
CREATE TRIGGER group_profile_deleted BEFORE DELETE ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.group_revoke_member();
CREATE TRIGGER group_member_suspended AFTER INSERT ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.group_revoke_member();
REVOKE ALL ON FUNCTION jourstory.group_roster_eligible(text),jourstory.group_close(text,bigint),jourstory.group_revoke_pair(),jourstory.group_revoke_member() FROM PUBLIC,anon,authenticated;
ALTER TABLE jourstory.push_events DROP CONSTRAINT push_events_source_check;
ALTER TABLE jourstory.push_events ADD CONSTRAINT push_events_source_check CHECK(source IN ('notice','message','follow','dm-reaction','test','group-message'));
CREATE FUNCTION jourstory.group_push_message() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE member text;
BEGIN
 FOR member IN SELECT m.profile_id FROM jourstory.chat_group_members m WHERE m.group_id=NEW.group_id AND m.accepted_at IS NOT NULL AND m.profile_id<>NEW.author
 LOOP PERFORM jourstory.queue_push_event(member,NEW.author,'messages','group-message',NEW.id,NEW.created); END LOOP;
 RETURN NEW;
END;$$;
CREATE TRIGGER group_push_message AFTER INSERT ON jourstory.chat_group_messages FOR EACH ROW EXECUTE FUNCTION jourstory.group_push_message();
REVOKE ALL ON FUNCTION jourstory.group_push_message() FROM PUBLIC,anon,authenticated;
COMMIT;
