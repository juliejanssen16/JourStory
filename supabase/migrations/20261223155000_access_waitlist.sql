BEGIN;
-- Raise only the existing 100-account invited pilot; no changes to mode, pause or safety review.
UPDATE jourstory.signup_control SET max_accounts=250 WHERE slot=1 AND mode='invite' AND max_accounts=100 AND NOT instant_operated;
CREATE TABLE jourstory.access_requests (
 id text PRIMARY KEY, email text UNIQUE NOT NULL CHECK(email=lower(email) AND char_length(email)<=254),
 consent_version text NOT NULL, age_confirmed boolean NOT NULL CHECK(age_confirmed), consented boolean NOT NULL CHECK(consented),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '90 days',
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved_waiting','invited','rejected','revoked')),
 alert_status text NOT NULL DEFAULT 'unconfigured' CHECK(alert_status IN ('unconfigured','pending','sent','failed')),
 owns_invite boolean NOT NULL DEFAULT false, invite_expires_at timestamptz,
 CHECK(NOT owns_invite OR invite_expires_at IS NOT NULL)
);
CREATE INDEX access_requests_status ON jourstory.access_requests(status,created_at);
CREATE INDEX access_requests_expiry ON jourstory.access_requests(expires_at);
ALTER TABLE jourstory.access_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.access_requests FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.jourstory_before_user_created(event jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE settings jourstory.signup_control%ROWTYPE; meta jsonb; signup_email text; signup_id text; proof text; claim_id text;
BEGIN
 PERFORM pg_advisory_xact_lock(4921290001);
 SELECT * INTO settings FROM jourstory.signup_control WHERE slot=1;
 IF NOT FOUND OR settings.registration_paused OR settings.mode='closed' OR settings.community_paused OR (settings.mode='invite' AND settings.max_accounts>25 AND (settings.safety_checked_at IS NULL OR settings.safety_checked_at <= (extract(epoch from clock_timestamp())*1000)::bigint-86400000)) OR (settings.instant_operated AND (settings.safety_checked_at IS NULL OR settings.safety_checked_at <= (extract(epoch from clock_timestamp())*1000)::bigint-86400000)) OR
    (settings.mode='public' AND (NOT settings.instant_reviewed OR settings.controller_reviewed_at IS NULL OR settings.controller_review_version IS DISTINCT FROM settings.policy_version OR settings.safety_checked_at IS NULL OR settings.safety_checked_at <= (extract(epoch from clock_timestamp())*1000)::bigint-86400000))
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',403,'message','JourStory registrations are currently closed.')); END IF;
 meta=event->'user'->'user_metadata'; signup_email=lower(coalesce(event->'user'->>'email','')); signup_id=coalesce(event->'user'->>'id','');
 IF coalesce(event->'user'->'app_metadata'->>'provider','')<>'email' OR signup_email='' OR
    coalesce(meta->>'jourstory_age_confirmed','')<>'true' OR coalesce(meta->>'jourstory_terms_accepted','')<>'true' OR
    coalesce(meta->>'jourstory_privacy_acknowledged','')<>'true' OR coalesce(meta->>'jourstory_policy_version','')<>settings.policy_version
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',400,'message','Review the current terms, privacy notice and 18+ requirement on JourStory before creating an account.')); END IF;
 IF (SELECT count(*) FROM auth.users)>=least(settings.max_accounts,CASE WHEN settings.mode='invite' THEN 250 ELSE 25 END)
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',429,'message','JourStory has reached its current beta membership limit.')); END IF;
 IF settings.mode='invite' AND NOT EXISTS(SELECT 1 FROM jourstory.signup_invites i WHERE i.email=signup_email AND i.expires_at>now()) THEN
  proof=coalesce(meta->>'jourstory_invite_proof','');
  IF proof!~'^[0-9a-f]{64}$' OR signup_id!~'^[0-9a-fA-F-]{36}$' OR NOT jourstory.signup_member_links_ready()
  THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',403,'message','This private beta requires a valid invitation.')); END IF;
  UPDATE jourstory.signup_links l SET claimed_at=clock_timestamp(),claimed_auth_id=lower(signup_id),claimed_email=signup_email
  WHERE digest=encode(sha256(convert_to(proof,'UTF8')),'hex') AND claimed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp() AND jourstory.signup_link_creator_eligible(l.creator)
  RETURNING id INTO claim_id;
  IF claim_id IS NULL THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',403,'message','This private beta requires a valid invitation.')); END IF;
 END IF;
 RETURN '{}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.jourstory_before_user_created(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.jourstory_before_user_created(jsonb) TO supabase_auth_admin;
COMMIT;
