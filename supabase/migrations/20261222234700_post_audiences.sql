BEGIN;
ALTER TABLE jourstory.posts ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT 'followers' CHECK(audience IN ('followers','global','selected'));
CREATE TABLE jourstory.post_audience_members (
 post text NOT NULL REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 recipient text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 PRIMARY KEY(post,recipient)
);
ALTER TABLE jourstory.post_audience_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.post_audience_members FROM PUBLIC,anon,authenticated;
CREATE INDEX post_audience_recipient ON jourstory.post_audience_members(recipient,post);
-- Every API path uses this same post gate including direct media, feeds, comments, reactions and notices.
CREATE FUNCTION jourstory.post_visible(viewer text,pid text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(
 SELECT 1 FROM jourstory.posts p
 WHERE p.id=pid AND p.hidden=0 AND jourstory.member_visible(viewer,p.author)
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
-- Existing comment audiences stay narrow even on a global post, and both participants must still have access to that post.
CREATE FUNCTION jourstory.post_comment_visible(viewer text,actor text,pid text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.posts p WHERE p.id=pid
 AND jourstory.post_visible(viewer,pid) AND jourstory.post_visible(actor,pid)
 AND jourstory.member_visible(viewer,actor)
 AND (viewer=p.author OR jourstory.approved_viewer(viewer,actor)))
$$;
CREATE OR REPLACE FUNCTION jourstory.comment_thread_visible(viewer text,cid text,post_owner text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 WITH RECURSIVE chain AS (
   SELECT c.id,c.parent_id,c.author,c.hidden,c.post,0 AS d FROM jourstory.comments c JOIN jourstory.posts p ON p.id=c.post WHERE c.id=cid AND p.author=post_owner
   UNION ALL
   SELECT c.id,c.parent_id,c.author,c.hidden,c.post,chain.d+1
   FROM jourstory.comments c JOIN chain ON c.id=chain.parent_id AND c.post=chain.post WHERE chain.d<3
 )
 SELECT EXISTS(SELECT 1 FROM chain WHERE parent_id IS NULL)
 AND NOT EXISTS(SELECT 1 FROM chain c WHERE c.hidden<>0 OR NOT jourstory.post_comment_visible(viewer,c.author,c.post))
 AND NOT EXISTS(SELECT 1 FROM chain child JOIN chain ancestor ON ancestor.d>child.d WHERE NOT jourstory.post_comment_visible(child.author,ancestor.author,ancestor.post))
$$;
-- Removing or blocking a follower permanently removes their selected-post grants.
CREATE FUNCTION jourstory.revoke_selected_post_access() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM jourstory.post_audience_members m USING jourstory.posts p WHERE m.post=p.id AND p.author=OLD.target AND m.recipient=OLD.actor;
 RETURN OLD;
END;
$$;
CREATE TRIGGER revoke_selected_post_access AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.revoke_selected_post_access();
REVOKE ALL ON FUNCTION jourstory.post_visible(text,text),jourstory.post_comment_visible(text,text,text),jourstory.comment_thread_visible(text,text,text),jourstory.revoke_selected_post_access() FROM PUBLIC,anon,authenticated;
-- Expanded invite-only cap requires a new daily safety review; no change to unrestricted signup lock.
UPDATE jourstory.signup_control SET max_accounts=100,safety_checked_at=NULL WHERE slot=1 AND mode IN ('closed','invite') AND NOT instant_operated AND max_accounts=50;
CREATE OR REPLACE FUNCTION public.jourstory_before_user_created(event jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE settings jourstory.signup_control%ROWTYPE; meta jsonb; signup_email text;
BEGIN
 PERFORM pg_advisory_xact_lock(4921290001);
 SELECT * INTO settings FROM jourstory.signup_control WHERE slot=1;
 IF NOT FOUND OR settings.mode='closed' OR settings.community_paused OR (settings.mode='invite' AND settings.max_accounts>25 AND (settings.safety_checked_at IS NULL OR settings.safety_checked_at <= (extract(epoch from clock_timestamp())*1000)::bigint-86400000)) OR (settings.instant_operated AND (settings.safety_checked_at IS NULL OR settings.safety_checked_at <= (extract(epoch from clock_timestamp())*1000)::bigint-86400000)) OR
    (settings.mode='public' AND (NOT settings.instant_reviewed OR settings.controller_reviewed_at IS NULL OR settings.controller_review_version IS DISTINCT FROM settings.policy_version OR settings.safety_checked_at IS NULL OR settings.safety_checked_at <= (extract(epoch from clock_timestamp())*1000)::bigint-86400000))
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',403,'message','JourStory registrations are currently closed.')); END IF;
 meta=event->'user'->'user_metadata'; signup_email=lower(coalesce(event->'user'->>'email',''));
 IF coalesce(event->'user'->'app_metadata'->>'provider','')<>'email' OR signup_email='' OR
    coalesce(meta->>'jourstory_age_confirmed','')<>'true' OR coalesce(meta->>'jourstory_terms_accepted','')<>'true' OR
    coalesce(meta->>'jourstory_privacy_acknowledged','')<>'true' OR coalesce(meta->>'jourstory_policy_version','')<>settings.policy_version
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',400,'message','Review the current terms, privacy notice and 18+ requirement on JourStory before creating an account.')); END IF;
 IF settings.mode='invite' AND NOT EXISTS(SELECT 1 FROM jourstory.signup_invites i WHERE i.email=signup_email AND i.expires_at>now())
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',403,'message','This private beta requires an invitation.')); END IF;
 IF (SELECT count(*) FROM auth.users)>=least(settings.max_accounts,CASE WHEN settings.mode='invite' THEN 100 ELSE 25 END)
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',429,'message','JourStory has reached its current beta membership limit.')); END IF;
 RETURN '{}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.jourstory_before_user_created(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.jourstory_before_user_created(jsonb) TO supabase_auth_admin;
COMMIT;
