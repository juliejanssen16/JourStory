BEGIN;
CREATE TABLE jourstory.profile_birthdays (
 profile_id text PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 month integer NOT NULL CHECK(month BETWEEN 1 AND 12),
 day integer NOT NULL CHECK(day BETWEEN 1 AND CASE WHEN month=2 THEN 29 WHEN month IN (4,6,9,11) THEN 30 ELSE 31 END),
 consent_version text NOT NULL CHECK(consent_version='2026-12-23-birthday-1'),
 consent_at bigint NOT NULL, changed bigint NOT NULL
);
ALTER TABLE jourstory.profile_birthdays ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.profile_birthdays FROM PUBLIC,anon,authenticated;
-- The 18+ invitation beta and current human safety review are required.
CREATE FUNCTION jourstory.birthday_feature_ready() RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.signup_control c WHERE c.slot=1 AND c.mode='invite' AND NOT c.community_paused AND NOT c.instant_operated
 AND c.controller_reviewed_at IS NOT NULL AND c.controller_review_version=c.policy_version AND c.safety_checked_at>(extract(epoch from statement_timestamp())*1000)::bigint-86400000);
$$;
CREATE FUNCTION jourstory.birthday_local_date() RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT (statement_timestamp() AT TIME ZONE 'Europe/Amsterdam')::date;
$$;
-- Celebrate Feb 29 on Feb 28 in non-leap years, and Feb 29 itself in leap years.
CREATE FUNCTION jourstory.birthday_matches(m integer,d integer,local_day date) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT (extract(month from local_day)=m AND extract(day from local_day)=d)
 OR (m=2 AND d=29 AND extract(month from local_day)=2 AND extract(day from local_day)=28 AND extract(month from local_day+1)=3);
$$;
CREATE FUNCTION jourstory.birthday_visible(viewer text,target text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jourstory.birthday_feature_ready()
 AND EXISTS(SELECT 1 FROM jourstory.profiles v CROSS JOIN jourstory.profiles p CROSS JOIN jourstory.signup_control c JOIN jourstory.profile_birthdays b ON true
 WHERE v.id=viewer AND p.id=target AND b.profile_id=target AND c.slot=1
 AND v.age_confirmed=1 AND p.age_confirmed=1 AND v.accepted_version=c.policy_version AND p.accepted_version=c.policy_version
 AND b.consent_version='2026-12-23-birthday-1'
 AND jourstory.member_visible(v.id,v.id) AND jourstory.member_visible(p.id,p.id)
 AND jourstory.approved_viewer(v.id,p.id) AND jourstory.approved_viewer(p.id,v.id));
$$;
-- Guestbook integration contract. This is eligibility to WRITE a birthday wish,
-- not permission to browse a profile or broaden a guestbook audience.
CREATE FUNCTION jourstory.birthday_wish_eligible(viewer text,target text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT viewer<>target AND jourstory.birthday_visible(viewer,target)
 AND EXISTS(SELECT 1 FROM jourstory.profile_birthdays b WHERE b.profile_id=target AND jourstory.birthday_matches(b.month,b.day,jourstory.birthday_local_date()));
$$;
REVOKE ALL ON FUNCTION jourstory.birthday_feature_ready(),jourstory.birthday_local_date(),jourstory.birthday_matches(integer,integer,date),jourstory.birthday_visible(text,text),jourstory.birthday_wish_eligible(text,text) FROM PUBLIC,anon,authenticated;
COMMIT;
