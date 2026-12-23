BEGIN;
CREATE TABLE jourstory.open_when_letters (
 id text PRIMARY KEY, author text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 recipient text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 body text NOT NULL CHECK(char_length(btrim(body)) BETWEEN 1 AND 1000),
 created bigint NOT NULL, updated bigint NOT NULL, unlock_at bigint NOT NULL, expires bigint NOT NULL,
 hidden bigint NOT NULL DEFAULT 0 CHECK(hidden IN (0,1)),
 CHECK(author<>recipient), CHECK(unlock_at>created AND unlock_at<=created+7776000000), CHECK(expires=unlock_at+2592000000)
);
CREATE INDEX letters_author ON jourstory.open_when_letters(author,unlock_at);
CREATE INDEX letters_recipient ON jourstory.open_when_letters(recipient,unlock_at);
CREATE INDEX letters_expiry ON jourstory.open_when_letters(expires);
ALTER TABLE jourstory.open_when_letters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.open_when_letters FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.letter_revoke_pair() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.actor; b:=OLD.target; ELSE a:=NEW.actor; b:=NEW.target; END IF;
 DELETE FROM jourstory.open_when_letters WHERE (author=a AND recipient=b) OR (author=b AND recipient=a);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER letters_follow_removed AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.letter_revoke_pair();
CREATE TRIGGER letters_block_added AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.letter_revoke_pair();
CREATE FUNCTION jourstory.letter_revoke_member() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE p text;
BEGIN
 IF TG_TABLE_NAME='member_suspensions' THEN p:=NEW.profile_id;
 ELSE
  IF NEW.dm_enabled AND NEW.privacy_paused_at IS NULL AND NEW.age_confirmed=1 AND NEW.accepted_version IS NOT DISTINCT FROM OLD.accepted_version THEN RETURN NEW; END IF;
  p:=NEW.id;
 END IF;
 DELETE FROM jourstory.open_when_letters WHERE author=p OR recipient=p;
 RETURN NEW;
END;$$;
CREATE TRIGGER letters_profile_changed AFTER UPDATE OF dm_enabled,privacy_paused_at,age_confirmed,accepted_version ON jourstory.profiles
 FOR EACH ROW EXECUTE FUNCTION jourstory.letter_revoke_member();
CREATE TRIGGER letters_member_suspended AFTER INSERT OR UPDATE ON jourstory.member_suspensions FOR EACH ROW EXECUTE FUNCTION jourstory.letter_revoke_member();
CREATE FUNCTION jourstory.letter_eligible(a text,b text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT a<>b AND jourstory.approved_viewer(a,b) AND jourstory.approved_viewer(b,a)
 AND NOT EXISTS(SELECT 1 FROM jourstory.profiles p WHERE p.id IN (a,b) AND
  (NOT p.dm_enabled OR p.age_confirmed<>1 OR p.accepted_version IS DISTINCT FROM
  (SELECT policy_version FROM jourstory.signup_control WHERE slot=1) OR NOT jourstory.member_visible(p.id,p.id)))
 AND (SELECT count(*) FROM jourstory.profiles p WHERE p.id IN(a,b))=2;
$$;
REVOKE ALL ON FUNCTION jourstory.letter_revoke_pair(),jourstory.letter_revoke_member(),jourstory.letter_eligible(text,text) FROM PUBLIC,anon,authenticated;
COMMIT;
