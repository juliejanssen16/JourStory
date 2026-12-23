BEGIN;
SET LOCAL search_path TO jourstory,public;
ALTER TABLE protected_enrollment_control ADD COLUMN allow_social boolean NOT NULL DEFAULT false;
CREATE TABLE protected_members(
 id text PRIMARY KEY,auth_id text UNIQUE NOT NULL REFERENCES protected_enrollments(auth_id) ON DELETE CASCADE,
 handle text UNIQUE CHECK(handle ~ '^[a-z0-9_]{3,24}$'), display_name text NOT NULL DEFAULT 'New member' CHECK(length(display_name) BETWEEN 1 AND 32),
 active boolean NOT NULL DEFAULT true
);
-- No public/API insertion path exists for proof or active protected membership.
-- Tomorrow's approved age assurance implementation will explicitly issue and revoke proofs.
CREATE TABLE protected_age_proofs(
 auth_id text PRIMARY KEY REFERENCES protected_enrollments(auth_id) ON DELETE CASCADE,
 age smallint NOT NULL CHECK(age BETWEEN 15 AND 17),guardian_confirmed boolean NOT NULL DEFAULT false,
 method text NOT NULL CHECK(method IN ('provider-verified','owner-confirmed-in-person')),
 reviewer text, confirmation_statement text,
 checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),expires timestamptz NOT NULL,
 CHECK(expires>checked_at AND expires<=checked_at+interval '90 days'),CHECK(age>=16 OR guardian_confirmed),CHECK(method<>'owner-confirmed-in-person' OR (reviewer IS NOT NULL AND confirmation_statement IS NOT NULL))
);
ALTER TABLE protected_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE protected_age_proofs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON protected_members,protected_age_proofs FROM PUBLIC,anon,authenticated;
 CREATE TABLE protected_teen_profiles(id text PRIMARY KEY REFERENCES protected_members(id) ON DELETE CASCADE,bio text NOT NULL DEFAULT '',avatar text NOT NULL DEFAULT 'initials' CHECK(avatar IN ('rose','cloud','star','leaf','lilac','initials')),CHECK(length(bio)<=120));
 CREATE TABLE protected_teen_codes(hash text PRIMARY KEY,owner text NOT NULL REFERENCES protected_members(id) ON DELETE CASCADE,expires timestamptz NOT NULL);
 CREATE TABLE protected_teen_connections(a text NOT NULL REFERENCES protected_members(id) ON DELETE CASCADE,b text NOT NULL REFERENCES protected_members(id) ON DELETE CASCADE, requester text NOT NULL REFERENCES protected_members(id) ON DELETE CASCADE,accepted boolean NOT NULL DEFAULT false,created timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(a,b),CHECK(a<b),CHECK(requester IN (a,b)));
 CREATE TABLE protected_teen_blocks(actor text NOT NULL REFERENCES protected_members(id) ON DELETE CASCADE,peer text NOT NULL REFERENCES protected_members(id) ON DELETE CASCADE,PRIMARY KEY(actor,peer),CHECK(actor<>peer));
 CREATE TABLE protected_teen_posts(id text PRIMARY KEY,author text NOT NULL REFERENCES protected_members(id) ON DELETE CASCADE,body text NOT NULL CHECK(length(body) BETWEEN 1 AND 500),audience text NOT NULL DEFAULT 'followers' CHECK(audience='followers'),created timestamptz NOT NULL DEFAULT now());
 CREATE TABLE protected_teen_messages(id text PRIMARY KEY,author text NOT NULL REFERENCES protected_members(id) ON DELETE CASCADE,recipient text NOT NULL REFERENCES protected_members(id) ON DELETE CASCADE,body text NOT NULL CHECK(length(body) BETWEEN 1 AND 500),created timestamptz NOT NULL DEFAULT now(),CHECK(author<>recipient));
 CREATE TABLE protected_teen_reports(id text PRIMARY KEY,reporter text NOT NULL REFERENCES protected_members(id) ON DELETE CASCADE,type text NOT NULL CHECK(type IN ('post','profile','message')),target text NOT NULL,reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 240),created timestamptz NOT NULL DEFAULT now());
 CREATE TABLE protected_teen_limits(actor text NOT NULL REFERENCES protected_members(id) ON DELETE CASCADE,kind text NOT NULL,bucket bigint NOT NULL,hits int NOT NULL,PRIMARY KEY(actor,kind,bucket));
 CREATE FUNCTION protected_social_teen(p text) RETURNS boolean LANGUAGE sql STABLE SET search_path=jourstory,pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM protected_members m JOIN protected_enrollments e ON e.auth_id=m.auth_id
 JOIN protected_age_proofs v ON v.auth_id=e.auth_id CROSS JOIN protected_enrollment_control c
 JOIN signup_control g ON g.slot=1
 WHERE m.id=p AND m.active AND c.slot=1 AND c.allow_social AND NOT g.community_paused
 AND g.mode='invite' AND g.safety_checked_at>floor(extract(epoch from statement_timestamp())*1000)::bigint-86400000
 AND v.expires>statement_timestamp() AND v.age=e.declared_age AND (v.age>=16 OR v.guardian_confirmed))
 $$;
 CREATE FUNCTION protected_social_unblocked(i text,j text) RETURNS boolean LANGUAGE sql STABLE SET search_path=jourstory,pg_catalog AS $$
 SELECT protected_social_teen(i) AND protected_social_teen(j) AND i<>j AND NOT EXISTS(SELECT 1 FROM protected_teen_blocks WHERE (actor=i AND peer=j) OR (actor=j AND peer=i))
 $$;
 CREATE FUNCTION protected_social_connected(i text,j text) RETURNS boolean LANGUAGE sql STABLE SET search_path=jourstory,pg_catalog AS $$
 SELECT protected_social_unblocked(i,j) AND EXISTS(SELECT 1 FROM protected_teen_connections WHERE a=least(i,j) AND b=greatest(i,j) AND accepted)
 $$;
 CREATE FUNCTION protected_social_post_visible(i text,j text) RETURNS boolean LANGUAGE sql STABLE SET search_path=jourstory,pg_catalog AS $$
 SELECT protected_social_teen(i) AND protected_social_teen(j) AND (i=j OR protected_social_connected(i,j))
 $$;
 CREATE FUNCTION protected_social_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=jourstory,pg_catalog AS $$
 BEGIN
 CASE TG_TABLE_NAME
 WHEN 'protected_teen_profiles' THEN IF NOT protected_social_teen(NEW.id) THEN RAISE EXCEPTION 'Teen account unavailable'; END IF;
 WHEN 'protected_teen_codes' THEN IF NOT protected_social_teen(NEW.owner) THEN RAISE EXCEPTION 'Teen account unavailable'; END IF;
 WHEN 'protected_teen_connections' THEN IF NOT protected_social_unblocked(NEW.a,NEW.b) THEN RAISE EXCEPTION 'Connection unavailable'; END IF;
 WHEN 'protected_teen_blocks' THEN IF NOT (protected_social_teen(NEW.actor) AND protected_social_teen(NEW.peer)) THEN RAISE EXCEPTION 'Block unavailable'; END IF;
 WHEN 'protected_teen_posts' THEN IF NOT protected_social_teen(NEW.author) THEN RAISE EXCEPTION 'Post unavailable'; END IF;
 WHEN 'protected_teen_messages' THEN IF NOT protected_social_connected(NEW.author,NEW.recipient) THEN RAISE EXCEPTION 'Messaging unavailable'; END IF;
 WHEN 'protected_teen_reports' THEN IF NOT protected_social_teen(NEW.reporter) THEN RAISE EXCEPTION 'Report unavailable'; END IF;
 END CASE;
 RETURN NEW;
 END; $$;
 DO $$ DECLARE n text; r text; BEGIN
 FOREACH n IN ARRAY ARRAY['protected_teen_profiles','protected_teen_codes','protected_teen_connections','protected_teen_blocks','protected_teen_posts','protected_teen_messages','protected_teen_reports','protected_teen_limits'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',n);
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN EXECUTE format('REVOKE ALL ON %I FROM %I',n,r); END IF;
 END LOOP;
 IF n='protected_teen_reports' THEN EXECUTE format('CREATE TRIGGER protected_social_guard_write BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION protected_social_guard()',n); ELSIF n<>'protected_teen_limits' THEN EXECUTE format('CREATE TRIGGER protected_social_guard_write BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION protected_social_guard()',n); END IF;
 END LOOP;
 END $$;
 REVOKE ALL ON FUNCTION protected_social_teen(text),protected_social_connected(text,text),protected_social_unblocked(text,text),protected_social_post_visible(text,text),protected_social_guard() FROM PUBLIC,anon,authenticated;

ALTER TABLE protected_teen_reports ADD COLUMN evidence text NOT NULL DEFAULT '',ADD COLUMN subject_id text REFERENCES protected_members(id) ON DELETE SET NULL,ADD COLUMN reviewed boolean NOT NULL DEFAULT false,ADD COLUMN resolution text;
 CREATE FUNCTION protected_report_snapshot() RETURNS trigger LANGUAGE plpgsql SET search_path=jourstory,pg_catalog AS $$
 BEGIN
  IF NEW.type='post' THEN SELECT author,body INTO NEW.subject_id,NEW.evidence FROM protected_teen_posts WHERE id=NEW.target;
  ELSIF NEW.type='message' THEN SELECT author,body INTO NEW.subject_id,NEW.evidence FROM protected_teen_messages WHERE id=NEW.target;
  ELSIF NEW.type='profile' THEN SELECT p.id,p.display_name||' · '||COALESCE(t.bio,'') INTO NEW.subject_id,NEW.evidence FROM protected_members p LEFT JOIN protected_teen_profiles t ON t.id=p.id WHERE p.id=NEW.target;
  END IF;
  IF NEW.subject_id IS NULL THEN RAISE EXCEPTION 'Report target unavailable';END IF;
  RETURN NEW;
 END; $$;
 CREATE TRIGGER protected_report_snapshot_insert BEFORE INSERT ON protected_teen_reports FOR EACH ROW EXECUTE FUNCTION protected_report_snapshot();
 REVOKE ALL ON FUNCTION protected_report_snapshot() FROM PUBLIC,anon,authenticated;
CREATE TABLE protected_photos(
 member text PRIMARY KEY REFERENCES protected_members(id) ON DELETE CASCADE,
 revision text NOT NULL, png text NOT NULL CHECK(length(png)<=100000), status text NOT NULL CHECK(status IN ('pending','approved','rejected')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE protected_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON protected_photos FROM PUBLIC,anon,authenticated;
CREATE TABLE protected_safe_profiles(owner text PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,requested boolean NOT NULL DEFAULT false);
CREATE TABLE protected_safe_posts(
 post text PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
 revision integer NOT NULL CHECK(revision>0),snapshot text NOT NULL CHECK(char_length(snapshot) BETWEEN 1 AND 500),
 status text NOT NULL CHECK(status IN ('pending','approved','rejected','revoked')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),reviewed_at timestamptz
);
ALTER TABLE protected_safe_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE protected_safe_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON protected_safe_profiles,protected_safe_posts FROM PUBLIC,anon,authenticated;
COMMIT;
