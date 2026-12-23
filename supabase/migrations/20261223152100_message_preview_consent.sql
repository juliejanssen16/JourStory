BEGIN;
-- Existing registrations retain generic/category-only delivery until the
-- registered device's member explicitly chooses a preview setting.
ALTER TABLE jourstory.push_devices ADD COLUMN message_previews boolean NOT NULL DEFAULT false;
ALTER TABLE jourstory.push_devices ADD COLUMN preview_choice_at bigint;
ALTER TABLE jourstory.push_devices ADD CONSTRAINT message_preview_choice_check CHECK(
 (preview_choice_at IS NULL AND NOT message_previews) OR (preview_choice_at IS NOT NULL AND preview_choice_at>0)
);
COMMIT;
