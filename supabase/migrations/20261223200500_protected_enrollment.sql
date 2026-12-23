BEGIN;
CREATE TABLE jourstory.protected_enrollment_control(
 slot integer PRIMARY KEY CHECK(slot=1), allow_requests boolean NOT NULL DEFAULT false,
 allow_signup boolean NOT NULL DEFAULT false, policy_version text NOT NULL DEFAULT 'protected-2026-12-23.2'
);
INSERT INTO jourstory.protected_enrollment_control(slot) VALUES(1);
CREATE TABLE jourstory.protected_invites(
 id text PRIMARY KEY, sponsor text REFERENCES jourstory.profiles(id) ON DELETE SET NULL,
 status text NOT NULL CHECK(status IN ('pending','issued','rejected','revoked','claimed')),
 digest text UNIQUE, expected_age smallint CHECK(expected_age BETWEEN 15 AND 17), guardian_confirmed boolean NOT NULL DEFAULT false,
 reviewed_by text, reviewed_at timestamptz, proof_expires timestamptz,
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((status='issued' AND digest IS NOT NULL AND expected_age IS NOT NULL AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND proof_expires>reviewed_at AND (expected_age>=16 OR guardian_confirmed)) OR (status<>'issued' AND digest IS NULL))
);
CREATE TABLE jourstory.protected_enrollments(
 auth_id text PRIMARY KEY, invite_id text NOT NULL UNIQUE REFERENCES jourstory.protected_invites(id) ON DELETE RESTRICT,
 declared_age smallint NOT NULL CHECK(declared_age BETWEEN 15 AND 17),
 declaration_version text NOT NULL, declaration_text text NOT NULL, declared_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status text NOT NULL DEFAULT 'pending' CHECK(status='pending'),
 review_decision text NOT NULL DEFAULT 'pending' CHECK(review_decision IN ('pending','approved','rejected','revoked')), requested_at timestamptz, request_handle text CHECK(request_handle ~ '^[a-z0-9_]{3,24}$'), request_name text CHECK(length(request_name) BETWEEN 1 AND 32),
 request_photo text CHECK(length(request_photo)<=100000), alert_status text NOT NULL DEFAULT 'unrequested' CHECK(alert_status IN ('unrequested','pending','sent','failed','unconfigured'))
);
ALTER TABLE jourstory.protected_enrollment_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.protected_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.protected_enrollments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.protected_enrollment_control,jourstory.protected_invites,jourstory.protected_enrollments FROM PUBLIC,anon,authenticated;
-- Hard separation: no protected auth identity may become an adult profile, and no existing adult
-- profile may be reclassified by a client or by a protected invitation. Both acquire the same lock.
CREATE FUNCTION jourstory.protected_exclusive_identity() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(4921290001);
 IF TG_TABLE_NAME='profiles' THEN
   IF EXISTS(SELECT 1 FROM jourstory.protected_enrollments WHERE auth_id=NEW.auth_id) THEN RAISE EXCEPTION 'Protected identity cannot create an adult profile' USING ERRCODE='42501'; END IF;
 ELSE
   IF EXISTS(SELECT 1 FROM jourstory.profiles WHERE auth_id=NEW.auth_id) THEN RAISE EXCEPTION 'Adult identity cannot enter protected enrollment' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protected_no_adult_profile BEFORE INSERT OR UPDATE OF auth_id ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.protected_exclusive_identity();
CREATE TRIGGER protected_no_adult_identity BEFORE INSERT OR UPDATE OF auth_id ON jourstory.protected_enrollments FOR EACH ROW EXECUTE FUNCTION jourstory.protected_exclusive_identity();
-- Self-declaration is never assurance. This migration intentionally permits NO active protected enrollment.
-- Only an explicitly enabled, owner-reviewed teen invite can enter PENDING enrollment.
-- Preserve the existing adult hook verbatim by wrapping it, with unchanged privileges.
ALTER FUNCTION public.jourstory_before_user_created(jsonb) RENAME TO jourstory_before_adult_user_created;
REVOKE ALL ON FUNCTION public.jourstory_before_adult_user_created(jsonb) FROM PUBLIC,anon,authenticated,supabase_auth_admin;
CREATE FUNCTION public.jourstory_before_user_created(event jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m jsonb; control jourstory.protected_enrollment_control%ROWTYPE; gate jourstory.signup_control%ROWTYPE;
 aid text; claimed text; secret text; age_text text; statement text;
BEGIN
 m=event->'user'->'user_metadata';
 IF coalesce(m->>'jourstory_account_kind','adult')<>'teen' THEN
   IF coalesce(m->>'jourstory_account_kind','adult')<>'adult' THEN
    RETURN jsonb_build_object('error',jsonb_build_object('http_code',400,'message','Unknown account category.'));
   END IF;
   RETURN public.jourstory_before_adult_user_created(event);
 END IF;
 PERFORM pg_advisory_xact_lock(4921290001);
 SELECT * INTO control FROM jourstory.protected_enrollment_control WHERE slot=1;
 SELECT * INTO gate FROM jourstory.signup_control WHERE slot=1;
 IF NOT coalesce(control.allow_signup,false) OR gate.slot IS NULL OR gate.registration_paused OR gate.community_paused OR gate.mode<>'invite'
 OR gate.safety_checked_at IS NULL OR gate.safety_checked_at<=(extract(epoch from clock_timestamp())*1000)::bigint-86400000
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',403,'message','Protected teen enrollment is currently closed.')); END IF;
 aid=lower(coalesce(event->'user'->>'id','')); secret=coalesce(m->>'jourstory_teen_invite',''); age_text=coalesce(m->>'jourstory_declared_age','');
 IF aid!~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 OR coalesce(event->'user'->'app_metadata'->>'provider','')<>'email' OR coalesce(event->'user'->>'email','')=''
 OR secret!~'^[0-9a-f]{64}$' OR age_text NOT IN ('15','16','17')
 OR m->'jourstory_age_declaration' IS DISTINCT FROM 'true'::jsonb
 OR m->'jourstory_privacy_acknowledged' IS DISTINCT FROM 'true'::jsonb
 OR m->'jourstory_terms_accepted' IS DISTINCT FROM 'true'::jsonb
 OR m->>'jourstory_protected_version' IS DISTINCT FROM control.policy_version
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',400,'message','Review the protected enrollment declaration and terms and use a teen invitation.')); END IF;
 IF (SELECT count(*) FROM auth.users)>=least(gate.max_accounts,250)
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',429,'message','Current beta membership limit reached.')); END IF;
 IF EXISTS(SELECT 1 FROM jourstory.profiles WHERE auth_id=aid) OR EXISTS(SELECT 1 FROM jourstory.protected_enrollments WHERE auth_id=aid)
 THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',409,'message','This account already has an assigned category.')); END IF;
 UPDATE jourstory.protected_invites i SET status='claimed',digest=NULL
 WHERE i.status='issued' AND i.expires_at>clock_timestamp() AND i.expected_age=age_text::smallint AND i.proof_expires>clock_timestamp() AND i.reviewed_by IS NOT NULL AND (i.expected_age>=16 OR i.guardian_confirmed) AND i.digest=encode(sha256(convert_to(secret||':'||lower(btrim(event->'user'->>'email')),'UTF8')),'hex')
 AND jourstory.signup_link_creator_eligible(i.sponsor)
 RETURNING id INTO claimed;
 IF claimed IS NULL THEN RETURN jsonb_build_object('error',jsonb_build_object('http_code',403,'message','A valid, unused teen-only invitation is required.')); END IF;
 statement='I declare that I am '||age_text||' years old and the information I provided is truthful. I understand this declaration does not verify my age.';
 INSERT INTO jourstory.protected_enrollments(auth_id,invite_id,declared_age,declaration_version,declaration_text)
 VALUES(aid,claimed,age_text::smallint,control.policy_version,statement);
 RETURN '{}'::jsonb;
END $$;
REVOKE ALL ON FUNCTION public.jourstory_before_user_created(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.jourstory_before_user_created(jsonb) TO supabase_auth_admin;
COMMIT;
