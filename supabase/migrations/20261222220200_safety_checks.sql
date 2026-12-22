BEGIN;
CREATE TABLE IF NOT EXISTS jourstory.connection_codes (
 target text PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 expires bigint NOT NULL, created bigint NOT NULL
);
ALTER TABLE jourstory.connection_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.connection_codes FROM PUBLIC,anon,authenticated;
ALTER TABLE jourstory.signup_control ADD COLUMN IF NOT EXISTS safety_checked_at bigint;
ALTER TABLE jourstory.signup_control ADD COLUMN IF NOT EXISTS instant_operated boolean NOT NULL DEFAULT false;
UPDATE jourstory.signup_control SET mode='closed',instant_reviewed=false,safety_checked_at=NULL,policy_version='2026-12-22-safety-5',controller_reviewed_at=NULL,controller_review_version=NULL WHERE slot=1;
-- Existing waiting requests did not require a privately shared code. Keep them in the database
-- as old requests, but do not grant any access until the target explicitly reviews them.
CREATE OR REPLACE FUNCTION public.jourstory_before_user_created(event jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE settings jourstory.signup_control%ROWTYPE; meta jsonb; signup_email text;
BEGIN
 PERFORM pg_advisory_xact_lock(4921290001);
 SELECT * INTO settings FROM jourstory.signup_control WHERE slot=1;
 IF NOT FOUND OR settings.mode='closed' OR settings.community_paused OR (settings.instant_operated AND (settings.safety_checked_at IS NULL OR settings.safety_checked_at <= (extract(epoch from clock_timestamp())*1000)::bigint-86400000)) OR
    (settings.mode='public' AND (NOT settings.instant_reviewed OR settings.controller_reviewed_at IS NULL OR settings.controller_review_version IS DISTINCT FROM settings.policy_version OR settings.safety_checked_at IS NULL OR settings.safety_checked_at <= (extract(epoch from clock_timestamp())*1000)::bigint-86400000))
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
