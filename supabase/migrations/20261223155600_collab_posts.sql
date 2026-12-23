BEGIN;
CREATE TABLE jourstory.post_collaborations(
 id text PRIMARY KEY, post text NOT NULL UNIQUE REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 creator text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 collaborator text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 revision bigint NOT NULL CHECK(revision>0), created bigint NOT NULL, expires bigint NOT NULL,
 accepted_at bigint,
 CHECK(creator<>collaborator), CHECK(expires=created+604800000), CHECK(accepted_at IS NULL OR (accepted_at>=created AND accepted_at<=expires))
);
CREATE INDEX post_collaborations_member ON jourstory.post_collaborations(collaborator,created DESC);
ALTER TABLE jourstory.post_collaborations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.post_collaborations FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.collab_open() RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.signup_control WHERE slot=1 AND mode<>'public' AND NOT instant_operated AND NOT community_paused)
$$;
-- The voice feature is an adjacent optional migration. If installed, only
-- allow a voice post to be accepted while its existing voice review gate is
-- open; the collaborator must be able to inspect the complete original.
CREATE FUNCTION jourstory.collab_voice_attached(pid text) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE attached boolean;
BEGIN
 IF to_regclass('jourstory.voice_notes') IS NULL THEN RETURN false; END IF;
 EXECUTE 'SELECT EXISTS(SELECT 1 FROM jourstory.voice_notes WHERE post=$1)' INTO attached USING pid;
 RETURN COALESCE(attached,false);
END;$$;
CREATE FUNCTION jourstory.collab_voice_eligible(pid text) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE ok boolean;
BEGIN
 IF to_regclass('jourstory.voice_notes') IS NULL THEN RETURN true; END IF;
 EXECUTE 'SELECT NOT EXISTS(SELECT 1 FROM jourstory.voice_notes WHERE post=$1) OR EXISTS(SELECT 1 FROM jourstory.voice_control v CROSS JOIN jourstory.signup_control c WHERE v.slot=1 AND c.slot=1 AND v.enabled AND v.reviewed_at IS NOT NULL AND c.mode=''invite'' AND NOT c.instant_operated AND NOT c.community_paused AND c.controller_reviewed_at IS NOT NULL AND c.controller_review_version=c.policy_version AND c.safety_checked_at>(extract(epoch from statement_timestamp())*1000)::bigint-86400000)' INTO ok USING pid;
 RETURN COALESCE(ok,false);
END;$$;
CREATE FUNCTION jourstory.collab_eligible(pid text,owner text,peer text,rev bigint) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jourstory.collab_open() AND owner<>peer AND EXISTS(
 SELECT 1 FROM jourstory.posts p JOIN jourstory.profiles a ON a.id=p.author JOIN jourstory.profiles b ON b.id=peer
 WHERE p.id=pid AND p.author=owner AND p.revision=rev AND p.hidden=0 AND NOT EXISTS(SELECT 1 FROM jourstory.reels r WHERE r.post=p.id)
 AND a.age_confirmed=1 AND b.age_confirmed=1 AND a.accepted_version=(SELECT policy_version FROM jourstory.signup_control WHERE slot=1)
 AND b.accepted_version=a.accepted_version
 AND jourstory.approved_viewer(owner,peer) AND jourstory.approved_viewer(peer,owner)
 AND jourstory.post_visible(peer,p.id) AND jourstory.collab_voice_eligible(p.id))
$$;
-- Attribution is more restrictive than the original post, never a new grant.
CREATE FUNCTION jourstory.collab_visible(viewer text,pid text,peer text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.post_collaborations c WHERE c.post=pid AND c.collaborator=peer AND c.accepted_at IS NOT NULL
 AND jourstory.collab_eligible(c.post,c.creator,c.collaborator,c.revision)
 AND jourstory.post_visible(viewer,c.post) AND jourstory.approved_viewer(viewer,c.collaborator))
$$;
CREATE FUNCTION jourstory.collab_attribution(viewer text,pid text) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',p.id,'handle',p.handle,'display_name',p.display_name,'verified',jourstory.profile_verified(p.id))
 FROM jourstory.post_collaborations c JOIN jourstory.profiles p ON p.id=c.collaborator WHERE c.post=pid AND jourstory.collab_visible(viewer,c.post,c.collaborator)
$$;
CREATE FUNCTION jourstory.collab_invite_visible(target text,actor text,pid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.post_collaborations c WHERE c.collaborator=target AND c.creator=actor AND c.post=pid AND c.accepted_at IS NULL
 AND c.expires>(extract(epoch from statement_timestamp())*1000)::bigint AND jourstory.collab_eligible(c.post,c.creator,c.collaborator,c.revision))
$$;
CREATE FUNCTION jourstory.collab_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT jourstory.collab_eligible(NEW.post,NEW.creator,NEW.collaborator,NEW.revision) THEN RAISE EXCEPTION 'Collaboration unavailable'; END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER collab_guard BEFORE INSERT OR UPDATE ON jourstory.post_collaborations FOR EACH ROW EXECUTE FUNCTION jourstory.collab_guard();
CREATE FUNCTION jourstory.collab_notice_removed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' OR NEW.accepted_at IS NOT NULL THEN
  DELETE FROM jourstory.notices WHERE kind='collab-invite' AND target=OLD.collaborator AND actor=OLD.creator AND post=OLD.post;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER collab_notice_removed AFTER DELETE OR UPDATE OF accepted_at ON jourstory.post_collaborations FOR EACH ROW EXECUTE FUNCTION jourstory.collab_notice_removed();
-- Changed original text, audience or media detaches the old consent. A fresh
-- new invitation is required; likes, comments, saves, media remain original.
CREATE FUNCTION jourstory.collab_post_changed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF ROW(NEW.author,NEW.body,NEW.alt,NEW.image_key,NEW.gif_id,NEW.revision,NEW.audience,NEW.hidden)
  IS DISTINCT FROM ROW(OLD.author,OLD.body,OLD.alt,OLD.image_key,OLD.gif_id,OLD.revision,OLD.audience,OLD.hidden) THEN
  DELETE FROM jourstory.post_collaborations WHERE post=NEW.id;
 END IF; RETURN NEW;
END;$$;
CREATE TRIGGER collab_post_changed AFTER UPDATE OF author,body,alt,image_key,gif_id,revision,audience,hidden ON jourstory.posts FOR EACH ROW EXECUTE FUNCTION jourstory.collab_post_changed();
CREATE FUNCTION jourstory.collab_audience_changed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN DELETE FROM jourstory.post_collaborations WHERE post=OLD.post; RETURN OLD; END IF;
 IF TG_OP='UPDATE' THEN DELETE FROM jourstory.post_collaborations WHERE post=OLD.post; END IF;
 DELETE FROM jourstory.post_collaborations WHERE post=NEW.post; RETURN NEW;
END;$$;
CREATE TRIGGER collab_audience_changed AFTER INSERT OR UPDATE OR DELETE ON jourstory.post_audience_members FOR EACH ROW EXECUTE FUNCTION jourstory.collab_audience_changed();
CREATE FUNCTION jourstory.collab_pair_revoked() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.actor; b:=OLD.target; ELSE a:=NEW.actor; b:=NEW.target; END IF;
 DELETE FROM jourstory.post_collaborations WHERE (creator=a AND collaborator=b) OR (creator=b AND collaborator=a);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER collab_unfollow AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.collab_pair_revoked();
CREATE TRIGGER collab_block AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.collab_pair_revoked();
CREATE FUNCTION jourstory.collab_profile_revoked() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE p text;
BEGIN
 IF TG_TABLE_NAME='member_suspensions' THEN p:=NEW.profile_id;
 ELSE
  IF NEW.privacy_paused_at IS NULL AND NEW.age_confirmed=1 AND NEW.accepted_version IS NOT DISTINCT FROM OLD.accepted_version THEN RETURN NEW; END IF;
  p:=NEW.id;
 END IF;
 DELETE FROM jourstory.post_collaborations WHERE creator=p OR collaborator=p;
 RETURN NEW;
END;$$;
CREATE TRIGGER collab_pause AFTER UPDATE OF privacy_paused_at,age_confirmed,accepted_version ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.collab_profile_revoked();
CREATE TRIGGER collab_suspend AFTER INSERT OR UPDATE ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.collab_profile_revoked();
CREATE FUNCTION jourstory.collab_gate_revoked() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.community_paused OR NEW.instant_operated OR NEW.mode='public' OR NEW.policy_version IS DISTINCT FROM OLD.policy_version THEN DELETE FROM jourstory.post_collaborations; END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER collab_gate_revoked AFTER UPDATE OF mode,instant_operated,community_paused,policy_version ON jourstory.signup_control FOR EACH ROW EXECUTE FUNCTION jourstory.collab_gate_revoked();
-- Voice association changes are original-content changes even if the post
-- revision were not changed by a future voice editing endpoint.
CREATE FUNCTION jourstory.collab_voice_changed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN DELETE FROM jourstory.post_collaborations WHERE post=OLD.post; RETURN OLD; END IF;
 IF TG_OP='UPDATE' THEN DELETE FROM jourstory.post_collaborations WHERE post=OLD.post; END IF;
 DELETE FROM jourstory.post_collaborations WHERE post=NEW.post; RETURN NEW;
END;$$;
DO $$
BEGIN
 IF to_regclass('jourstory.voice_notes') IS NOT NULL THEN
  EXECUTE 'CREATE TRIGGER collab_voice_changed AFTER INSERT OR UPDATE OR DELETE ON jourstory.voice_notes FOR EACH ROW EXECUTE FUNCTION jourstory.collab_voice_changed()';
 END IF;
END;$$;
REVOKE ALL ON FUNCTION jourstory.collab_voice_attached(text),jourstory.collab_voice_eligible(text),jourstory.collab_voice_changed() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION jourstory.collab_open(),jourstory.collab_eligible(text,text,text,bigint),jourstory.collab_visible(text,text,text),jourstory.collab_attribution(text,text),jourstory.collab_invite_visible(text,text,text),jourstory.collab_guard(),jourstory.collab_notice_removed(),jourstory.collab_post_changed(),jourstory.collab_audience_changed(),jourstory.collab_pair_revoked(),jourstory.collab_profile_revoked(),jourstory.collab_gate_revoked() FROM PUBLIC,anon,authenticated;
COMMIT;
