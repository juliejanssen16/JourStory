BEGIN;
CREATE TABLE IF NOT EXISTS jourstory.follow_requests (
 actor text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 target text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 created bigint NOT NULL, PRIMARY KEY(actor,target), CHECK(actor<>target)
);
CREATE INDEX IF NOT EXISTS follow_requests_target ON jourstory.follow_requests(target,created);
ALTER TABLE jourstory.follow_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.follow_requests FROM PUBLIC,anon,authenticated;
-- A historical one-way follow is not evidence that the recipient approved it.
INSERT INTO jourstory.follow_requests(actor,target,created)
 SELECT actor,target,created FROM jourstory.following ON CONFLICT DO NOTHING;
DELETE FROM jourstory.following;
CREATE TABLE IF NOT EXISTS jourstory.interaction_limits (
 actor text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL, bucket bigint NOT NULL, hits integer NOT NULL CHECK(hits>0),
 PRIMARY KEY(actor,kind,bucket)
);
ALTER TABLE jourstory.interaction_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.interaction_limits FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION jourstory.member_visible(p_viewer text, p_target text)
 RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS (SELECT 1 FROM jourstory.profiles p WHERE p.id=p_target AND p.privacy_paused_at IS NULL)
 AND NOT EXISTS(SELECT 1 FROM jourstory.member_suspensions s WHERE s.profile_id=p_target)
 AND NOT EXISTS(SELECT 1 FROM jourstory.blocks b WHERE (b.actor=p_viewer AND b.target=p_target) OR (b.target=p_viewer AND b.actor=p_target))
 $$;
CREATE OR REPLACE FUNCTION jourstory.approved_viewer(p_viewer text, p_target text)
 RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jourstory.member_visible(p_viewer,p_target)
 AND (p_viewer=p_target OR EXISTS(SELECT 1 FROM jourstory.following f WHERE f.actor=p_viewer AND f.target=p_target))
 $$;
CREATE OR REPLACE FUNCTION jourstory.comment_visible(viewer text, author_id text, post_owner text)
 RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jourstory.member_visible(viewer,author_id) AND (viewer=post_owner OR jourstory.approved_viewer(viewer,author_id))
 -- Comments/likes are disclosed to the post owner and otherwise only to approved followers.
 -- A revoked commenter can no longer publish or expose old comments under that owner's post.
 AND (author_id=post_owner OR jourstory.approved_viewer(author_id,post_owner))
 $$;
REVOKE ALL ON FUNCTION jourstory.member_visible(text,text),jourstory.approved_viewer(text,text),jourstory.comment_visible(text,text,text) FROM PUBLIC,anon,authenticated;

ALTER TABLE jourstory.signup_control ADD COLUMN IF NOT EXISTS instant_reviewed boolean NOT NULL DEFAULT false;
ALTER TABLE jourstory.signup_control ADD COLUMN IF NOT EXISTS community_paused boolean NOT NULL DEFAULT false;
UPDATE jourstory.signup_control SET mode='closed',max_accounts=25,policy_version='2026-12-22-private-4',
 controller_reviewed_at=NULL,controller_review_version=NULL,instant_reviewed=false WHERE slot=1;
CREATE OR REPLACE FUNCTION public.jourstory_before_user_created(event jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE settings jourstory.signup_control%ROWTYPE; meta jsonb; signup_email text;
BEGIN
 PERFORM pg_advisory_xact_lock(4921290001);
 SELECT * INTO settings FROM jourstory.signup_control WHERE slot=1;
 IF NOT FOUND OR settings.mode='closed' OR settings.community_paused OR
    (settings.mode='public' AND (NOT settings.instant_reviewed OR settings.controller_reviewed_at IS NULL OR settings.controller_review_version IS DISTINCT FROM settings.policy_version))
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',403,'message','JourStory registrations are currently closed.')); END IF;
 meta=event->'user'->'user_metadata'; signup_email=lower(coalesce(event->'user'->>'email',''));
 IF coalesce(event->'user'->'app_metadata'->>'provider','')<>'email' OR signup_email='' OR
    coalesce(meta->>'jourstory_age_confirmed','')<>'true' OR coalesce(meta->>'jourstory_terms_accepted','')<>'true' OR
    coalesce(meta->>'jourstory_privacy_acknowledged','')<>'true' OR coalesce(meta->>'jourstory_policy_version','')<>settings.policy_version
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',400,'message','Review the current terms, privacy notice and 18+ requirement on JourStory before creating an account.')); END IF;
 IF settings.mode='invite' AND NOT EXISTS(SELECT 1 FROM jourstory.signup_invites i WHERE i.email=signup_email AND i.expires_at>now())
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',403,'message','This private beta requires an invitation.')); END IF;
 IF (SELECT count(*) FROM auth.users)>=least(settings.max_accounts,25)
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',429,'message','JourStory has reached its current beta membership limit.')); END IF;
 RETURN '{}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.jourstory_before_user_created(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.jourstory_before_user_created(jsonb) TO supabase_auth_admin;
COMMIT;
