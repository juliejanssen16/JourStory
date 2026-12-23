BEGIN;
ALTER TABLE jourstory.signup_control ADD COLUMN registration_paused boolean NOT NULL DEFAULT false;
ALTER TABLE jourstory.signup_control ADD COLUMN member_links_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE jourstory.signup_control ADD COLUMN member_links_reviewed_at bigint;
CREATE TABLE jourstory.signup_links (
 id text PRIMARY KEY, creator text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 digest text UNIQUE NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 revoked_at timestamptz, claimed_at timestamptz, claimed_auth_id text, claimed_email text, completed_at timestamptz,
 CHECK(expires_at>created_at AND expires_at<=created_at+interval '7 days'),
 CHECK((claimed_at IS NULL AND claimed_auth_id IS NULL AND claimed_email IS NULL) OR
       (claimed_at IS NOT NULL AND claimed_auth_id IS NOT NULL AND ((claimed_email IS NOT NULL AND claimed_email=lower(claimed_email)) OR completed_at IS NOT NULL))),
 CHECK(completed_at IS NULL OR claimed_at IS NOT NULL)
);
CREATE UNIQUE INDEX signup_links_claim_account ON jourstory.signup_links(claimed_auth_id) WHERE claimed_auth_id IS NOT NULL;
CREATE INDEX signup_links_creator ON jourstory.signup_links(creator,expires_at);
ALTER TABLE jourstory.signup_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.signup_links FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.signup_member_links_ready() RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.signup_control s WHERE slot=1 AND mode='invite' AND NOT registration_paused AND NOT community_paused AND NOT instant_operated
 AND member_links_enabled AND member_links_reviewed_at IS NOT NULL AND controller_reviewed_at IS NOT NULL AND controller_review_version=policy_version
 AND safety_checked_at>(extract(epoch from statement_timestamp())*1000)::bigint-86400000);
$$;
CREATE FUNCTION jourstory.signup_link_creator_eligible(pid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.profiles p CROSS JOIN jourstory.signup_control s WHERE p.id=pid AND s.slot=1
 AND p.age_confirmed=1 AND p.accepted_version=s.policy_version AND jourstory.member_visible(p.id,p.id));
$$;
CREATE FUNCTION jourstory.signup_link_claim_valid(aid text,mail text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jourstory.signup_member_links_ready() AND EXISTS(SELECT 1 FROM jourstory.signup_links l WHERE l.claimed_auth_id=aid AND l.claimed_email=lower(mail)
 AND l.claimed_at IS NOT NULL AND l.completed_at IS NULL AND l.revoked_at IS NULL AND l.expires_at>statement_timestamp() AND jourstory.signup_link_creator_eligible(l.creator));
$$;
CREATE FUNCTION jourstory.signup_links_revoke_member() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE pid text;
BEGIN
 IF TG_TABLE_NAME='member_suspensions' THEN pid:=NEW.profile_id;
 ELSE
  IF NEW.privacy_paused_at IS NULL AND NEW.age_confirmed=1 AND NEW.accepted_version IS NOT DISTINCT FROM OLD.accepted_version THEN RETURN NEW; END IF;
  pid:=NEW.id;
 END IF;
 UPDATE jourstory.signup_links SET revoked_at=clock_timestamp() WHERE creator=pid AND completed_at IS NULL AND revoked_at IS NULL;
 RETURN NEW;
END;$$;
CREATE TRIGGER signup_links_profile_change AFTER UPDATE OF privacy_paused_at,age_confirmed,accepted_version ON jourstory.profiles FOR EACH ROW EXECUTE FUNCTION jourstory.signup_links_revoke_member();
CREATE TRIGGER signup_links_suspension AFTER INSERT OR UPDATE ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.signup_links_revoke_member();
REVOKE ALL ON FUNCTION jourstory.signup_member_links_ready(),jourstory.signup_link_creator_eligible(text),jourstory.signup_link_claim_valid(text,text),jourstory.signup_links_revoke_member() FROM PUBLIC,anon,authenticated;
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
 IF (SELECT count(*) FROM auth.users)>=least(settings.max_accounts,CASE WHEN settings.mode='invite' THEN 100 ELSE 25 END)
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
