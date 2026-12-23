import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {spotifyTrack} from '../supabase/functions/jourstory/spotify.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),terms={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
async function req(path,actor=null,method='GET',data){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data||{})}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);return {status:r.status,d:await r.json()}}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'music_'+actor,display_name:'Music '+actor,...terms})).profile;}
const a=await create('a'),b=await create('b'),c=await create('c'),d=await create('d');
async function follow(from,to,source,target){const code=(await ok('/api/connection-code',to,'POST',{action:'generate'})).code;await ok('/api/follow/'+target.id,from,'POST',{active:true,code});await ok('/api/connection/'+source.id,to,'POST',{action:'approve'});}
await follow('a','b',a,b);await follow('b','a',b,a);await follow('c','a',c,a);await follow('a','d',a,d);await follow('d','a',d,a);
const playback={is_playing:true,device:{is_private_session:false},currently_playing_type:'track',item:{type:'track',id:'A'.repeat(22),name:'Example title',artists:[{name:'Example artist'}],explicit:false}};
assert.equal(spotifyTrack({...playback,device:{is_private_session:true}}),null);
assert.equal(spotifyTrack({...playback,device:{}}),null);
assert.equal(spotifyTrack({...playback,is_playing:false}),null);
assert.equal(spotifyTrack({...playback,currently_playing_type:'episode'}),null);
assert.equal((await req('/api/spotify/live','a')).status,403);
Object.assign(env,{SPOTIFY_READY:'1',SPOTIFY_CLIENT_ID:'a'.repeat(32),SPOTIFY_TOKEN_KEY:'b'.repeat(64),SPOTIFY_PILOT_IDS:[a.id,b.id,c.id].join(',')});
await env.pg.query("UPDATE signup_control SET mode='invite' WHERE slot=1");
let tokenCalls=0,playerCalls=0,playing=playback,limited=false;
env.SPOTIFY_FETCH=async(url,opts)=>{
 if(url==='https://accounts.spotify.com/api/token'){tokenCalls++;assert.equal(opts.body.get('client_id'),'a'.repeat(32));return Response.json({access_token:'test_access_token_fake',refresh_token:'test_refresh_token_fake',expires_in:3600,scope:'user-read-playback-state'})}
 assert.equal(url,'https://api.spotify.com/v1/me/player');playerCalls++;
 if(limited)return Response.json({error:{status:429,message:'Too many requests',...(limited==='quota'?{reason:'QUOTA_EXCEEDED'}:{})}},{status:429,headers:{'retry-after':'120'}});
 return playing?Response.json(playing):new Response(null,{status:204});
};
const consent={explicitConsent:true,agreeSpotifyTerms:true,version:'2026-12-23-listening-2'};
assert.equal((await req('/api/spotify/live')).status,401);
assert.equal((await req('/api/spotify/start','d','POST',consent)).status,403);
assert.equal((await req('/api/spotify/start','a','POST',{...consent,explicitConsent:false})).status,400);
assert.equal((await req('/api/spotify/start','a','POST',{...consent,agreeSpotifyTerms:false})).status,400);
const start=await ok('/api/spotify/start','a','POST',consent),url=new URL(start.url);
assert.equal(url.origin,'https://accounts.spotify.com');assert.equal(url.searchParams.get('scope'),'user-read-playback-state');assert.equal(url.searchParams.get('redirect_uri'),'https://jourstory.nl/?spotify=1');
const state=url.searchParams.get('state');
assert.equal((await req('/api/spotify/finish','b','POST',{code:'mock-code',state})).status,403);
assert.equal((await req('/api/spotify/finish','a','POST',{code:'mock-code',state:'x'.repeat(43)})).status,403);
assert.equal((await ok('/api/spotify/finish','a','POST',{code:'mock-code',state})).connected,true);
assert.equal(tokenCalls,1);assert.equal(playerCalls,1);
assert.equal((await req('/api/spotify/finish','a','POST',{code:'mock-code',state})).status,403);
const row=(await env.pg.query('SELECT token_cipher FROM spotify_connections')).rows[0];assert.ok(!row.token_cipher.includes('test_access'));assert.ok(!row.token_cipher.includes('test_refresh'));
assert.equal((await ok('/api/spotify/live','b')).items[0].track_name,'Example title');
assert.equal((await ok('/api/spotify/live','a')).items[0].track_name,'Example title');
assert.equal(playerCalls,1,'provider cache shared across viewers');
assert.equal((await ok('/api/spotify/live','c')).items.length,0,'one-way follower denied');
assert.equal((await req('/api/spotify/live','d')).status,403,'not approved for pilot');
const exported=(await ok('/api/export','a')).spotify;assert.equal(exported.connected,true);assert.ok(!JSON.stringify(exported).includes('token'));
await env.pg.query('UPDATE spotify_connections SET next_check=0');playing={...playback,device:{is_private_session:true}};assert.equal((await ok('/api/spotify/live','b')).items.length,0);
await env.pg.query('UPDATE spotify_connections SET next_check=0');playing=playback;limited='ordinary';assert.equal((await ok('/api/spotify/live','b')).temporarilyUnavailable,true);
const before=playerCalls;await env.pg.query('UPDATE spotify_connections SET next_check=0');await ok('/api/spotify/live','a');assert.equal(playerCalls,before,'provider backoff shared');
assert.equal((await env.pg.query('SELECT manual_resume FROM spotify_limits')).rows[0].manual_resume,false);
await env.pg.query('UPDATE spotify_limits SET retry_at=0');limited=false;
await ok('/api/spotify/live','a');assert.equal((await env.pg.query('SELECT rate_failures FROM spotify_limits')).rows[0].rate_failures,0,'successful request resets ordinary retry count');
limited='ordinary';
for(let i=0;i<4;i++){await env.pg.query('UPDATE spotify_limits SET retry_at=0');await env.pg.query('UPDATE spotify_connections SET next_check=0');assert.equal((await ok('/api/spotify/live','a')).temporarilyUnavailable,true);}
assert.equal((await env.pg.query('SELECT manual_resume FROM spotify_limits')).rows[0].manual_resume,true,'three failed retries stop automatic requests');
await env.pg.query('UPDATE spotify_limits SET retry_at=0');await env.pg.query('UPDATE spotify_connections SET next_check=0');const ordinaryStop=playerCalls;await ok('/api/spotify/live','a');assert.equal(playerCalls,ordinaryStop);
// Simulate an explicit operator intervention in the synthetic database only.
await env.pg.query('UPDATE spotify_limits SET retry_at=0,manual_resume=false,rate_failures=0');
limited='quota';await env.pg.query('UPDATE spotify_connections SET next_check=0');assert.equal((await ok('/api/spotify/live','b')).temporarilyUnavailable,true);
const quota=(await env.pg.query('SELECT manual_resume,retry_at FROM spotify_limits')).rows[0];assert.equal(quota.manual_resume,true);assert.ok(Number(quota.retry_at)>Date.now());
assert.equal((await env.pg.query('SELECT track_id FROM spotify_connections')).rows[0].track_id,null);
await env.pg.query('UPDATE spotify_limits SET retry_at=0');await env.pg.query('UPDATE spotify_connections SET next_check=0');limited=false;
const quotaStop=playerCalls,tokenStop=tokenCalls;assert.deepEqual(await ok('/api/spotify/live','a'),{items:[],temporarilyUnavailable:true});
assert.equal((await ok('/api/spotify/status','a')).temporarilyUnavailable,true);
assert.equal((await req('/api/spotify/start','b','POST',consent)).status,429);
assert.equal((await req('/api/spotify/finish','b','POST',{code:'mock-code',state})).status,429);
assert.equal(playerCalls,quotaStop,'expired Retry-After must not resume quota requests');assert.equal(tokenCalls,tokenStop);
assert.equal((await ok('/api/export','a')).spotify.current,null);
await ok('/api/connection/'+b.id,'a','POST',{action:'remove'});assert.equal((await ok('/api/spotify/live','b')).items.length,0);
await ok('/api/spotify/disconnect','a','POST',{});assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM spotify_connections')).rows[0].n,0);
await env.pg.query('UPDATE spotify_limits SET retry_at=0,manual_resume=false,rate_failures=0');
const bStart=new URL((await ok('/api/spotify/start','b','POST',consent)).url);await ok('/api/spotify/finish','b','POST',{code:'mock-code',state:bStart.searchParams.get('state')});
await ok('/api/privacy-pause','b','POST',{active:true});assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM spotify_connections')).rows[0].n,0);await ok('/api/spotify/disconnect','b','POST',{});
await env.pg.close();console.log('Verified disabled-by-default pilot, explicit consent, OAuth PKCE and replay protection, encrypted tokens, mutual/allowlist boundaries, private playback, shared caching, bounded throttling and persistent quota blocking, export minimization, revocation and privacy pause.');
