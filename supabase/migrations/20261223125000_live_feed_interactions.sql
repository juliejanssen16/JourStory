BEGIN;
-- This private topic carries only a content-free interaction-refresh event.
-- Only the account whose ID is in the topic is allowed to subscribe.
CREATE POLICY jourstory_private_feed_receive ON realtime.messages FOR SELECT TO authenticated
 USING (extension='broadcast' AND (SELECT realtime.topic())='jourstory-feed:'||(SELECT auth.uid())::text AND topic=(SELECT realtime.topic()));
COMMIT;
