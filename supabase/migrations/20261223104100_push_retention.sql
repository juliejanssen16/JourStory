BEGIN;
-- Existing (v1) consent explicitly covered only 30 days. Keep those dates as-is.
-- Only a newly confirmed v2 device can have no JourStory-imposed expiry.
ALTER TABLE jourstory.push_devices ALTER COLUMN expires DROP NOT NULL;
ALTER TABLE jourstory.push_devices ADD CONSTRAINT push_devices_consent_expiry_check
 CHECK ((consent_version='2026-12-23-device-1' AND expires IS NOT NULL)
     OR (consent_version='2026-12-23-device-2' AND expires IS NULL));

CREATE OR REPLACE FUNCTION jourstory.queue_push_event(t text,a text,c text,s text,r text,ts bigint) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF t<>a AND EXISTS(SELECT 1 FROM jourstory.push_devices d WHERE d.profile_id=t
   AND (d.expires IS NULL OR d.expires>ts) AND c=ANY(d.categories)) THEN
  INSERT INTO jourstory.push_events(target,actor,category,source,ref,created) VALUES(t,a,c,s,r,ts)
  ON CONFLICT(target,category) DO UPDATE SET actor=EXCLUDED.actor,source=EXCLUDED.source,ref=EXCLUDED.ref,created=EXCLUDED.created;
 END IF;
END;$$;
COMMIT;
