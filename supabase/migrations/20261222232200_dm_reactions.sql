BEGIN;
CREATE TABLE jourstory.dm_reactions (
 message TEXT NOT NULL REFERENCES jourstory.direct_messages(id) ON DELETE CASCADE,
 actor TEXT NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 emoji TEXT NOT NULL CHECK(emoji IN ('❤️','👍','🥰','😂','😮','😢')),
 created BIGINT NOT NULL,
 PRIMARY KEY(message,actor)
);
CREATE INDEX dm_reactions_actor ON jourstory.dm_reactions(actor);
ALTER TABLE jourstory.dm_reactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.dm_reactions FROM PUBLIC,anon,authenticated;
COMMIT;
