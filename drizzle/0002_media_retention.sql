CREATE TABLE media_cleanup_queue (object_key TEXT PRIMARY KEY, queued INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE retention_state (slot INTEGER PRIMARY KEY CHECK(slot=1), last_run INTEGER, last_success INTEGER, orphan_cursor TEXT, stories_removed INTEGER NOT NULL DEFAULT 0, objects_removed INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TRIGGER queue_deleted_post_photo AFTER DELETE ON posts WHEN OLD.image_key IS NOT NULL BEGIN INSERT OR IGNORE INTO media_cleanup_queue(object_key,queued) VALUES(OLD.image_key,CAST(strftime('%s','now') AS INTEGER)*1000); END;
--> statement-breakpoint
CREATE TRIGGER queue_deleted_story_photo AFTER DELETE ON stories WHEN OLD.image_key IS NOT NULL BEGIN INSERT OR IGNORE INTO media_cleanup_queue(object_key,queued) VALUES(OLD.image_key,CAST(strftime('%s','now') AS INTEGER)*1000); END;
--> statement-breakpoint
CREATE TRIGGER queue_deleted_profile_photo AFTER DELETE ON profiles WHEN OLD.avatar_key IS NOT NULL BEGIN INSERT OR IGNORE INTO media_cleanup_queue(object_key,queued) VALUES(OLD.avatar_key,CAST(strftime('%s','now') AS INTEGER)*1000); END;
--> statement-breakpoint
CREATE TRIGGER queue_replaced_profile_photo AFTER UPDATE OF avatar_key ON profiles WHEN OLD.avatar_key IS NOT NULL AND NEW.avatar_key IS NOT OLD.avatar_key BEGIN INSERT OR IGNORE INTO media_cleanup_queue(object_key,queued) VALUES(OLD.avatar_key,CAST(strftime('%s','now') AS INTEGER)*1000); END;
