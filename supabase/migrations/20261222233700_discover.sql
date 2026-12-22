BEGIN;
ALTER TABLE jourstory.profiles ADD COLUMN IF NOT EXISTS discoverable boolean NOT NULL DEFAULT false;
-- Expand only the invited cohort; retain the production invite-only lock.
UPDATE jourstory.signup_control SET max_accounts=50 WHERE slot=1 AND mode='invite' AND NOT instant_operated AND max_accounts=25;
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
 IF (SELECT count(*) FROM auth.users)>=least(settings.max_accounts,CASE WHEN settings.mode='invite' THEN 50 ELSE 25 END)
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',429,'message','JourStory has reached its current beta membership limit.')); END IF;
 RETURN '{}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.jourstory_before_user_created(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.jourstory_before_user_created(jsonb) TO supabase_auth_admin;
COMMIT;
