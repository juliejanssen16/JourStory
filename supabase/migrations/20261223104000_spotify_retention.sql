BEGIN;
-- Existing sessions retain their original four-day lease; only a newly
-- consented OAuth exchange can get a longer authorization deadline.
ALTER TABLE jourstory.spotify_connections
 ADD COLUMN authorization_expires bigint,
 ADD COLUMN next_validation bigint NOT NULL DEFAULT 0,
 ADD CONSTRAINT spotify_authorization_lease CHECK (
   (consent_version<>'2026-12-23-listening-3' AND authorization_expires IS NULL) OR
   (consent_version='2026-12-23-listening-3' AND authorization_expires IS NOT NULL
    AND authorization_expires>consent_at AND authorization_expires<=consent_at+15552000000
    AND expires<=authorization_expires)
 );
ALTER TABLE jourstory.spotify_pending
 ADD COLUMN consent_version text NOT NULL DEFAULT '2026-12-23-listening-2';
-- Also sweep expired credentials directly in PostgreSQL even if the Edge
-- Function or Spotify is unreachable. The rolling lease is only four days.
CREATE FUNCTION jourstory.spotify_expiry_sweep() RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(4921290004);
 t:=(extract(epoch from clock_timestamp())*1000)::bigint;
 DELETE FROM jourstory.spotify_connections WHERE expires<=t;
 DELETE FROM jourstory.spotify_pending WHERE expires<=t;
 UPDATE jourstory.spotify_connections SET track_id=NULL,track_name=NULL,artist_name=NULL,explicit=false
  WHERE checked_at<t-90000 AND track_id IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION jourstory.spotify_expiry_sweep() FROM PUBLIC,anon,authenticated;
-- Supabase's existing retention migration installs pg_cron. On local
-- emulated PostgreSQL, this extension is unavailable; the test calls the
-- exact sweep function directly instead.
DO $$ BEGIN
 IF to_regprocedure('cron.schedule(text,text,text)') IS NOT NULL THEN
  EXECUTE $job$SELECT cron.schedule('jourstory-spotify-expiry','37 */6 * * *','SELECT jourstory.spotify_expiry_sweep()')$job$;
 END IF;
END $$;
COMMIT;
