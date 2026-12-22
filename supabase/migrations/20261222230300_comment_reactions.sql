BEGIN;
CREATE TABLE jourstory.comment_reactions (
  comment TEXT NOT NULL REFERENCES jourstory.comments(id) ON DELETE CASCADE,
  actor TEXT NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL CHECK(emoji IN ('❤️','👍','🥰','😂','😮','😢')),
  created BIGINT NOT NULL,
  PRIMARY KEY(comment,actor)
);
CREATE INDEX comment_reactions_actor ON jourstory.comment_reactions(actor);
ALTER TABLE jourstory.comment_reactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.comment_reactions FROM PUBLIC, anon, authenticated;
COMMIT;
