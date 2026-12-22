CREATE TABLE profiles (id TEXT PRIMARY KEY, auth_id TEXT NOT NULL UNIQUE, handle TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT 'rose', created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE posts (id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, body TEXT NOT NULL, image_key TEXT, alt TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE INDEX posts_time ON posts(created DESC);
--> statement-breakpoint
CREATE INDEX posts_author ON posts(author,created DESC);
--> statement-breakpoint
CREATE TABLE likes (post TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, actor TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, created INTEGER NOT NULL, PRIMARY KEY(post,actor));
--> statement-breakpoint
CREATE TABLE comments (id TEXT PRIMARY KEY, post TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, author TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, body TEXT NOT NULL, created INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE INDEX comments_post ON comments(post,created);
--> statement-breakpoint
CREATE TABLE following (actor TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, target TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, created INTEGER NOT NULL, PRIMARY KEY(actor,target), CHECK(actor<>target));
--> statement-breakpoint
CREATE TABLE bookmarks (actor TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, post TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, created INTEGER NOT NULL, PRIMARY KEY(actor,post));
--> statement-breakpoint
CREATE TABLE blocks (actor TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, target TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, PRIMARY KEY(actor,target), CHECK(actor<>target));
--> statement-breakpoint
CREATE TABLE reports (id TEXT PRIMARY KEY, reporter TEXT REFERENCES profiles(id) ON DELETE SET NULL, target_type TEXT NOT NULL, target_id TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE site_admin (slot INTEGER PRIMARY KEY CHECK(slot=1), auth_id TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE notices (id TEXT PRIMARY KEY, target TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, actor TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, kind TEXT NOT NULL, post TEXT REFERENCES posts(id) ON DELETE CASCADE, created INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE INDEX notices_target ON notices(target,created DESC);
