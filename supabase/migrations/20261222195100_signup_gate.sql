BEGIN;
CREATE TABLE IF NOT EXISTS jourstory.signup_control (
 slot integer PRIMARY KEY CHECK(slot=1), mode text NOT NULL CHECK(mode IN ('closed','invite','public')),
 max_accounts integer NOT NULL CHECK(max_accounts BETWEEN 1 AND 1000), policy_version text NOT NULL
);
INSERT INTO jourstory.signup_control(slot,mode,max_accounts,policy_version) VALUES(1,'closed',100,'2026-12-22-email-2') ON CONFLICT(slot) DO NOTHING;
CREATE TABLE IF NOT EXISTS jourstory.signup_invites (
 email text PRIMARY KEY CHECK(email=lower(email)), created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL
);
ALTER TABLE jourstory.signup_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.signup_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.signup_control,jourstory.signup_invites FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.jourstory_before_user_created(event jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE settings jourstory.signup_control%ROWTYPE; meta jsonb; signup_email text;
BEGIN
 PERFORM pg_advisory_xact_lock(4921290001);
 SELECT * INTO settings FROM jourstory.signup_control WHERE slot=1;
 IF NOT FOUND OR settings.mode='closed' THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',403,'message','JourStory registrations are currently closed.')); END IF;
 meta=event->'user'->'user_metadata'; signup_email=lower(coalesce(event->'user'->>'email',''));
 IF coalesce(event->'user'->'app_metadata'->>'provider','')<>'email' OR signup_email='' OR
    coalesce(meta->>'jourstory_age_confirmed','')<>'true' OR coalesce(meta->>'jourstory_terms_accepted','')<>'true' OR
    coalesce(meta->>'jourstory_privacy_acknowledged','')<>'true' OR coalesce(meta->>'jourstory_policy_version','')<>settings.policy_version
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',400,'message','Review the current terms, privacy notice and 18+ requirement on JourStory before creating an account.')); END IF;
 IF settings.mode='invite' AND NOT EXISTS(SELECT 1 FROM jourstory.signup_invites i WHERE i.email=signup_email AND i.expires_at>now())
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',403,'message','This private beta requires an invitation.')); END IF;
 IF (SELECT count(*) FROM auth.users)>=settings.max_accounts
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',429,'message','JourStory has reached its current beta membership limit.')); END IF;
 RETURN '{}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.jourstory_before_user_created(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.jourstory_before_user_created(jsonb) TO supabase_auth_admin;
COMMIT;
