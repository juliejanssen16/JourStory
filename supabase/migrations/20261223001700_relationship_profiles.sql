BEGIN;
CREATE TABLE jourstory.relationship_control(slot integer PRIMARY KEY CHECK(slot=1),enabled boolean NOT NULL DEFAULT false,reviewed_at bigint,review_version text);
INSERT INTO jourstory.relationship_control(slot) VALUES(1);
CREATE TABLE jourstory.relationship_preferences(
 profile_id text PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'hidden' CHECK(status IN ('hidden','single','relationship','engaged','married')),
 receive_requests boolean NOT NULL DEFAULT false,
 consent_version text NOT NULL,
 consent_at bigint NOT NULL
);
CREATE TABLE jourstory.relationship_links(
 id text PRIMARY KEY,
 requester text NOT NULL UNIQUE REFERENCES jourstory.relationship_preferences(profile_id) ON DELETE CASCADE,
 recipient text NOT NULL UNIQUE REFERENCES jourstory.relationship_preferences(profile_id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('partner','fiance','spouse')),
 requester_label text NOT NULL,proposed_recipient_label text NOT NULL,recipient_label text,
 created bigint NOT NULL,expires bigint NOT NULL,
 accepted_at bigint,request_consent_version text NOT NULL,accept_consent_version text,
 CHECK(requester<>recipient),
 CHECK((kind='partner' AND requester_label='partner' AND proposed_recipient_label='partner' AND (recipient_label IS NULL OR recipient_label='partner'))
 OR (kind='fiance' AND requester_label IN ('fiance','fiancee') AND proposed_recipient_label IN ('fiance','fiancee') AND (recipient_label IS NULL OR recipient_label IN ('fiance','fiancee')))
 OR (kind='spouse' AND requester_label IN ('husband','wife','spouse') AND proposed_recipient_label IN ('husband','wife','spouse') AND (recipient_label IS NULL OR recipient_label IN ('husband','wife','spouse')))),
 CHECK((accepted_at IS NULL AND recipient_label IS NULL AND accept_consent_version IS NULL) OR (accepted_at IS NOT NULL AND recipient_label=proposed_recipient_label AND accept_consent_version IS NOT NULL))
);
ALTER TABLE jourstory.relationship_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.relationship_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.relationship_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.relationship_control,jourstory.relationship_preferences,jourstory.relationship_links FROM PUBLIC,anon,authenticated;
-- End mutual following -> permanently revoke the link or pending request.
CREATE FUNCTION jourstory.revoke_relationship_link() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM jourstory.relationship_links WHERE (requester=OLD.actor AND recipient=OLD.target) OR (recipient=OLD.actor AND requester=OLD.target);
 RETURN OLD;
END;
$$;
CREATE TRIGGER revoke_relationship_link AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.revoke_relationship_link();
REVOKE ALL ON FUNCTION jourstory.revoke_relationship_link() FROM PUBLIC,anon,authenticated;
COMMIT;
