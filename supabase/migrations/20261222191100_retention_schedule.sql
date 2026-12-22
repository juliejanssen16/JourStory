-- Automated privacy retention: no plaintext secret is returned or stored in cron text.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM vault.secrets WHERE name='jourstory_cron_secret') THEN
  PERFORM vault.create_secret(replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),'jourstory_cron_secret','JourStory retention authorization');
 END IF;
END $$;
SELECT cron.schedule('jourstory-retention','17 */6 * * *', $job$
 SELECT net.http_post(
  url := 'https://oljwatbakozqjhrjkjii.supabase.co/functions/v1/jourstory/api/maintenance-job',
  headers := jsonb_build_object('Content-Type','application/json','x-jourstory-cron',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='jourstory_cron_secret' LIMIT 1)),
  body := '{}'::jsonb,
  timeout_milliseconds := 20000
 );
$job$);
