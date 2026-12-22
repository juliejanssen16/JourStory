BEGIN;
CREATE TABLE jourstory.dm_typing (
 actor TEXT PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 recipient TEXT NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 expires BIGINT NOT NULL CHECK(expires>=0), CHECK(actor<>recipient)
);
CREATE INDEX dm_typing_expiry ON jourstory.dm_typing(expires);
ALTER TABLE jourstory.dm_typing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.dm_typing FROM PUBLIC,anon,authenticated;

-- Only the account itself may subscribe to its private invalidation topic.
-- No message contents, names, chat IDs, typing text or token are broadcast.
CREATE POLICY jourstory_private_inbox_receive ON realtime.messages FOR SELECT TO authenticated
 USING (extension='broadcast' AND (SELECT realtime.topic())='jourstory-inbox:'||(SELECT auth.uid())::text AND topic=(SELECT realtime.topic()));
CREATE FUNCTION jourstory.dm_signal(target text) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE account_id text;
BEGIN
 SELECT auth_id INTO account_id FROM jourstory.profiles WHERE id=target;
 IF account_id IS NOT NULL THEN
  -- Refresh hints are optional; transport failure must not break messaging.
  PERFORM realtime.send('{}'::jsonb,'dm-refresh','jourstory-inbox:'||account_id,true);
 END IF;
EXCEPTION WHEN OTHERS THEN
 RETURN;
END;
$$;
REVOKE ALL ON FUNCTION jourstory.dm_signal(text) FROM PUBLIC,anon,authenticated;
COMMIT;
