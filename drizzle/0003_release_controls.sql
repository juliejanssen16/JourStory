ALTER TABLE retention_state ADD COLUMN lease_until INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE retention_state ADD COLUMN last_source TEXT;
