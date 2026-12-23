BEGIN;
-- Such invitations permit only an inert enrollment; no age proof is created at signup.
ALTER TABLE jourstory.protected_invites ADD COLUMN unreviewed_digest text UNIQUE;
ALTER TABLE jourstory.protected_invites ADD CONSTRAINT protected_unreviewed_invite CHECK(unreviewed_digest IS NULL OR (status='pending' AND digest IS NULL AND reviewed_by IS NULL AND expected_age IS NULL AND proof_expires IS NULL AND NOT guardian_confirmed));
CREATE OR REPLACE FUNCTION public.jourstory_before_user_created(event jsonb) RETURNS jsonb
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
 UPDATE jourstory.protected_invites i SET status='claimed',digest=NULL,unreviewed_digest=NULL
 WHERE i.expires_at>clock_timestamp() AND (
  (i.status='pending' AND i.unreviewed_digest=encode(sha256(convert_to(secret,'UTF8')),'hex'))
  OR (i.status='issued' AND i.expected_age=age_text::smallint AND i.proof_expires>clock_timestamp() AND i.reviewed_by IS NOT NULL AND (i.expected_age>=16 OR i.guardian_confirmed) AND i.digest=encode(sha256(convert_to(secret||':'||lower(btrim(event->'user'->>'email')),'UTF8')),'hex'))
 )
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
