BEGIN;
ALTER TABLE jourstory.comment_reactions DROP CONSTRAINT comment_reactions_emoji_check;
ALTER TABLE jourstory.comment_reactions ADD CONSTRAINT comment_reactions_emoji_check CHECK(emoji IN ('❤️','👍','🥰','😊','😂','😮','😢'));
ALTER TABLE jourstory.dm_reactions DROP CONSTRAINT dm_reactions_emoji_check;
ALTER TABLE jourstory.dm_reactions ADD CONSTRAINT dm_reactions_emoji_check CHECK(emoji IN ('❤️','👍','🥰','😊','😂','😮','😢'));
COMMIT;
