ALTER TABLE profiles ADD COLUMN avatar_key TEXT;
--> statement-breakpoint
ALTER TABLE profiles ADD COLUMN accepted_version TEXT;
--> statement-breakpoint
ALTER TABLE profiles ADD COLUMN accepted_at INTEGER;
--> statement-breakpoint
ALTER TABLE profiles ADD COLUMN age_confirmed INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE stories (id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, body TEXT NOT NULL, image_key TEXT, alt TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, expires INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE INDEX stories_expiry ON stories(expires);
--> statement-breakpoint
CREATE TABLE moderation_actions (id TEXT PRIMARY KEY, recipient TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, target_type TEXT NOT NULL, target_id TEXT NOT NULL, reason TEXT NOT NULL, basis TEXT NOT NULL, action TEXT NOT NULL, created INTEGER NOT NULL, appeal TEXT, appeal_status TEXT);
--> statement-breakpoint
CREATE INDEX moderation_recipient ON moderation_actions(recipient,created DESC);
--> statement-breakpoint
CREATE TABLE legal_notices (id TEXT PRIMARY KEY, reporter TEXT REFERENCES profiles(id) ON DELETE SET NULL, name TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', location TEXT NOT NULL, explanation TEXT NOT NULL, anonymous_exception INTEGER NOT NULL DEFAULT 0, good_faith INTEGER NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', resolution TEXT, reviewed INTEGER);
--> statement-breakpoint
CREATE INDEX legal_notice_status ON legal_notices(status,created DESC);
