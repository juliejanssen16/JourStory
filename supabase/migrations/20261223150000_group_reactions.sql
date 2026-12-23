BEGIN;
CREATE UNIQUE INDEX chat_group_message_id_group_unique ON jourstory.chat_group_messages(id,group_id);
CREATE TABLE jourstory.chat_group_reactions (
 message text NOT NULL,
 group_id text NOT NULL,
 actor text NOT NULL,
 emoji text NOT NULL CHECK(emoji IN ('❤️','👍','🥰','😊','😂','😮','😢')),
 created bigint NOT NULL,
 PRIMARY KEY(message,actor),
 FOREIGN KEY(message,group_id) REFERENCES jourstory.chat_group_messages(id,group_id) ON DELETE CASCADE,
 FOREIGN KEY(group_id,actor) REFERENCES jourstory.chat_group_members(group_id,profile_id) ON DELETE CASCADE
);
CREATE INDEX chat_group_reactions_actor ON jourstory.chat_group_reactions(actor);
CREATE INDEX chat_group_reactions_group ON jourstory.chat_group_reactions(group_id);
ALTER TABLE jourstory.chat_group_reactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.chat_group_reactions FROM PUBLIC,anon,authenticated;
COMMIT;
