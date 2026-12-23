BEGIN;
ALTER TABLE jourstory.direct_messages ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 ADD COLUMN edited_at BIGINT,
 ADD COLUMN reply_to TEXT REFERENCES jourstory.direct_messages(id) ON DELETE SET NULL,
 ADD COLUMN is_reply BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN reply_revision INTEGER,
 ADD CONSTRAINT dm_reply_consistent CHECK((NOT is_reply AND reply_to IS NULL AND reply_revision IS NULL) OR (is_reply AND reply_revision IS NOT NULL AND reply_revision>=1 AND (reply_to IS NULL OR reply_to<>id)));
CREATE INDEX dm_reply_to ON jourstory.direct_messages(reply_to) WHERE reply_to IS NOT NULL;
CREATE TABLE jourstory.dm_private_pins (
 actor TEXT NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 message TEXT NOT NULL REFERENCES jourstory.direct_messages(id) ON DELETE CASCADE,
 created BIGINT NOT NULL,
 PRIMARY KEY(actor,message)
);
CREATE INDEX dm_private_pins_message ON jourstory.dm_private_pins(message);
ALTER TABLE jourstory.dm_private_pins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.dm_private_pins FROM PUBLIC,anon,authenticated;
-- A moderation hide makes the affected private pins unavailable permanently.
CREATE FUNCTION jourstory.dm_remove_hidden_pins() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.hidden<>0 AND OLD.hidden=0 THEN DELETE FROM jourstory.dm_private_pins WHERE message=NEW.id; END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER dm_remove_hidden_pins AFTER UPDATE OF hidden ON jourstory.direct_messages FOR EACH ROW EXECUTE FUNCTION jourstory.dm_remove_hidden_pins();
REVOKE ALL ON FUNCTION jourstory.dm_remove_hidden_pins() FROM PUBLIC,anon,authenticated;
COMMIT;
