BEGIN;
CREATE TABLE jourstory.profile_verifications(
 profile_id text PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 granted_by text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 granted_at bigint NOT NULL CHECK(granted_at>0),
 CHECK(profile_id<>granted_by)
);
CREATE TABLE jourstory.profile_verification_actions(
 id text PRIMARY KEY,
 profile_id text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 actor text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 action text NOT NULL CHECK(action IN ('grant','revoke')),
 created bigint NOT NULL CHECK(created>0)
);
CREATE INDEX verification_actions_created ON jourstory.profile_verification_actions(created DESC);
ALTER TABLE jourstory.profile_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.profile_verification_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.profile_verifications,jourstory.profile_verification_actions FROM PUBLIC,anon,authenticated;
-- The existing site_admin slot is bound to the server's verified owner auth
-- identity; no handle, display name or user-editable flag confers a badge.
CREATE FUNCTION jourstory.profile_verified(pid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.profiles p
 WHERE p.id=pid AND p.age_confirmed=1 AND p.accepted_version=(SELECT policy_version FROM jourstory.signup_control WHERE slot=1)
 AND jourstory.member_visible(p.id,p.id)
 AND (EXISTS(SELECT 1 FROM jourstory.site_admin a WHERE a.slot=1 AND a.auth_id=p.auth_id)
 OR EXISTS(SELECT 1 FROM jourstory.profile_verifications v JOIN jourstory.profiles owner ON owner.id=v.granted_by JOIN jourstory.site_admin a ON a.slot=1 AND a.auth_id=owner.auth_id WHERE v.profile_id=p.id)))
$$;
REVOKE ALL ON FUNCTION jourstory.profile_verified(text) FROM PUBLIC,anon,authenticated;
COMMIT;
