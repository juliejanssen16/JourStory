import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {pgAdapter} from '../supabase/functions/jourstory/db-adapter.js';
export async function makeEnv(){
 const pg=new PGlite();
 await pg.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE supabase_auth_admin; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid,email text,email_confirmed_at timestamptz);");
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222185400_jourstory.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222194900_safety.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222200600_contact_requests.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222195100_signup_gate.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222202800_privacy_pause.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222203600_pilot_cap.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222205000_private_connections.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222220200_safety_checks.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222230300_comment_reactions.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222230900_mutual_messages.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222231700_threaded_comments.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222232200_dm_reactions.sql',import.meta.url),'utf8'));
 await pg.exec("CREATE SCHEMA realtime; CREATE TABLE realtime.messages(topic text, extension text, payload jsonb, event text, private boolean); ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY; CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql STABLE AS $$SELECT current_setting('realtime.topic',true)$$; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT NULL::uuid$$; CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS $$INSERT INTO realtime.messages VALUES(topic,'broadcast',payload,event,private)$$;");
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261222232600_live_dm_typing.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261222233700_discover.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261222234700_post_audiences.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223000400_profile_appearance.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223001700_relationship_profiles.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223003400_local_gifs.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223004100_smile_reaction.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223004900_view_receipts.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223014200_spotify_activity.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223091500_push_notifications.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223100500_post_edit_reviews.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223102000_jourcircles.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223102100_dm_upgrades.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223104000_spotify_retention.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223104100_push_retention.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223124000_group_chats.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223124100_polls.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223124200_status_bubbles.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223125000_live_feed_interactions.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223131000_creator_mutual_groups.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223132000_reels.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223132100_story_interactions.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223133000_reel_sixty_seconds.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223134000_reel_reposts.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223134100_profile_pins.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223134200_reel_collections.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223143000_custom_art.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223143100_global_hype.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223145000_open_when_letters.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223145100_shared_scrapbooks.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223145200_jourplans.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223150000_group_reactions.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261223150100_online_presence.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261223151000_account_theme.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223152000_profile_bells.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223152100_message_preview_consent.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223153000_mentions.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223154000_invite_links.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223155000_access_waitlist.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223155100_dm_delivery_receipts.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261223155200_verified_badges.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261223155300_notification_details.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223155400_dm_shares.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223155500_voice_notes.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL('../supabase/migrations/20261223155600_collab_posts.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223200500_protected_enrollment.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223201200_protected_social.sql",import.meta.url),"utf8"));
 await pg.exec(readFileSync(new URL("../supabase/migrations/20261223204700_protected_post_signup_review.sql",import.meta.url),"utf8"));
 await pg.exec("SET search_path TO jourstory,public");
 const tx={async unsafe(sql,args){const r=await pg.query(sql,args);const rows=r.rows.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==='bigint'?Number(v):v])));rows.count=r.affectedRows||0;return rows}};
 const objects=new Map(),dmSignals=[];
 return {pg,dmSignals,DM_SIGNAL:account=>dmSignals.push({topic:'jourstory-inbox:'+account,event:'dm-refresh',payload:{},private:true}),DB:pgAdapter(tx),OWNER_EMAIL:'owner@example.test',ALLOWED_ORIGINS:['https://jourstory.test'],JOURSTORY_OPEN_REGISTRATION:'1',JOURSTORY_PILOT_AVAILABLE:true,JOURSTORY_VISITOR_NOTICES:'1',LEGAL:{version:'2026-12-22-supabase-1'},objects,BUCKET:{
  async put(key,bytes,opts){objects.set(key,{bytes:new Uint8Array(bytes),httpMetadata:opts?.httpMetadata,uploaded:new Date()})},
  async get(key){const o=objects.get(key);return o?{body:o.bytes,httpMetadata:o.httpMetadata}:null},
  async delete(keys){for(const k of Array.isArray(keys)?keys:[keys])objects.delete(k)},
  async list({limit=100,cursor}={}){const keys=[...objects.keys()].sort().filter(k=>!cursor||k>cursor);const slice=keys.slice(0,limit);return {objects:slice.map(key=>({key,uploaded:objects.get(key).uploaded})),truncated:keys.length>limit,cursor:slice.at(-1)}}
 }};
}
