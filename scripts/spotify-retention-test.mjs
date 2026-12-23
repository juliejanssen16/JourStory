import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const DAY=86400000,LEGACY='2026-12-23-listening-2',LONG='2026-12-23-listening-3';
const env=await makeEnv(),terms={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
async function req(path,actor=null,method='GET',data){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data||{})}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);return {status:r.status,d:await r.json()}}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'music_'+actor,display_name:'Music '+actor,...terms})).profile;}
const a=await create('a'),b=await create('b');
await env.pg.query("UPDATE signup_control SET mode='invite' WHERE slot=1");
Object.assign(env,{SPOTIFY_READY:'1',SPOTIFY_CLIENT_ID:'a'.repeat(32),SPOTIFY_TOKEN_KEY:'b'.repeat(64),SPOTIFY_PILOT_IDS:[a.id,b.id].join(','),CRON_AUTHORIZED:true});
const consent={explicitConsent:true,agreeSpotifyTerms:true};
let tokenCalls=0,playerCalls=0,refreshFailure=null;
env.SPOTIFY_FETCH=async(url,opts)=>{
 if(url==='https://accounts.spotify.com/api/token'){
  tokenCalls++;assert.equal(opts.body.get('client_id'),'a'.repeat(32));
  if(opts.body.get('grant_type')==='refresh_token'){
   if(refreshFailure==='revoked')return Response.json({error:'invalid_grant'},{status:400});
   if(refreshFailure==='temporary')return new Response(null,{status:503});
   if(refreshFailure==='quota')return Response.json({error:{reason:'QUOTA_EXCEEDED'}},{status:429,headers:{'retry-after':'120'}});
  }
  return Response.json({access_token:'test_access_token_fake',refresh_token:'test_refresh_token_fake',expires_in:3600,scope:'user-read-playback-state'});
 }
 assert.equal(url,'https://api.spotify.com/v1/me/player');playerCalls++;
 return new Response(null,{status:204});
};
const connect=async(actor,version,retainConnection=false)=>{const u=new URL((await ok('/api/spotify/start',actor,'POST',{...consent,version,retainConnection})).url);await ok('/api/spotify/finish',actor,'POST',{code:'mock-code',state:u.searchParams.get('state')});};
const row=async id=>(await env.pg.query('SELECT profile_id,expires,authorization_expires,consent_at,consent_version,next_validation FROM spotify_connections WHERE profile_id=$1',[id])).rows[0];
const due=async (id,expires)=>env.pg.query('UPDATE spotify_connections SET next_validation=0,expires=$1 WHERE profile_id=$2',[expires,id]);
const maintenance=async()=>{ // Allow repeated simulated cron runs.
 await env.pg.query('UPDATE retention_state SET last_run=0,lease_until=0 WHERE slot=1');
 return ok('/api/maintenance-job',null,'POST',{});
};
const status=await ok('/api/spotify/status','a');
assert.equal(status.consentVersion,LEGACY);assert.equal(status.longConsentVersion,LONG);
assert.equal((await req('/api/spotify/start','a','POST',{...consent,version:LONG})).status,400);
assert.equal((await req('/api/spotify/start','a','POST',{...consent,version:LONG,retainConnection:false})).status,400);
await connect('b',LEGACY);
const legacy=await row(b.id);assert.equal(legacy.consent_version,LEGACY);assert.equal(legacy.authorization_expires,null);assert.equal(Number(legacy.expires)-Number(legacy.consent_at),4*DAY);
await connect('a',LONG,true);
const first=await row(a.id);assert.equal(first.consent_version,LONG);
assert.ok(Number(first.authorization_expires)-Number(first.consent_at)<=180*DAY&&Number(first.authorization_expires)-Number(first.consent_at)>179*DAY);
assert.equal(Number(first.expires)-Number(first.consent_at),4*DAY);
assert.equal((await ok('/api/spotify/status','a')).authorizationExpires,Number(first.authorization_expires));
assert.equal((await ok('/api/spotify/status','b')).authorizationExpires,null);
assert.equal((await req('/api/spotify/start','b','POST',{...consent,version:LONG,retainConnection:true})).status,409,'existing connection not automatically upgraded');
const beforeCalls=tokenCalls,beforePlayer=playerCalls,lease=Date.now()+10000;
await due(a.id,lease);await due(b.id,lease);
await maintenance();
let refreshed=await row(a.id);assert.equal(tokenCalls,beforeCalls+1);assert.equal(playerCalls,beforePlayer,'maintenance never collects playback data');
assert.ok(Number(refreshed.expires)>lease+DAY);
assert.equal(Number(refreshed.authorization_expires),Number(first.authorization_expires));
assert.equal(Number((await row(b.id)).expires),lease,'legacy lease unchanged by maintenance');
await maintenance();assert.equal(tokenCalls,beforeCalls+1,'no repeat background refresh while not due');
// Absolute expiry cannot be extended by a successful provider refresh.
const hard=Date.now()+12*3600000;
await env.pg.query('UPDATE spotify_connections SET authorization_expires=$1,expires=$2,next_validation=0 WHERE profile_id=$3',[hard,Date.now()+10000,a.id]);
await maintenance();refreshed=await row(a.id);assert.equal(Number(refreshed.expires),hard);
assert.equal(Number(refreshed.authorization_expires),hard);
// Global pause and persistent quota circuit breaker stop background requests.
const calls=tokenCalls;
await due(a.id,Date.now()+10000);await env.pg.query('UPDATE signup_control SET community_paused=true WHERE slot=1');await maintenance();assert.equal(tokenCalls,calls);
await env.pg.query('UPDATE signup_control SET community_paused=false WHERE slot=1');
await env.pg.query('UPDATE spotify_limits SET manual_resume=true WHERE slot=1');await maintenance();assert.equal(tokenCalls,calls);
await env.pg.query('UPDATE spotify_limits SET manual_resume=false WHERE slot=1');
// A transient failure cannot extend the lease and is retried at most daily.
const failureLease=Date.now()+10000;await due(a.id,failureLease);refreshFailure='temporary';await maintenance();
assert.equal(Number((await row(a.id)).expires),failureLease);assert.equal(tokenCalls,calls+1);await maintenance();assert.equal(tokenCalls,calls+1);
assert.equal(playerCalls,beforePlayer);
// Direct database expiry sweep works even with no functioning provider/Edge.
await env.pg.query('UPDATE spotify_connections SET expires=$1 WHERE profile_id=$2',[Date.now()-1,a.id]);await env.pg.query('SELECT jourstory.spotify_expiry_sweep()');
assert.equal(await row(a.id),undefined);assert.equal((await ok('/api/spotify/status','a')).connected,false);
// Old pending clients only create the legacy version; explicit new consent needed again.
refreshFailure=null;await connect('a',LONG,true);await due(a.id,Date.now()+10000);refreshFailure='revoked';const oldPlayer=playerCalls;await maintenance();assert.equal(await row(a.id),undefined);assert.equal(playerCalls,oldPlayer,'revocation checked by token only');
refreshFailure=null;await connect('a',LONG,true);await ok('/api/spotify/disconnect','a','POST',{});assert.equal(await row(a.id),undefined);
await env.pg.close();console.log('Verified explicit longer-term Spotify consent, unchanged legacy lease, background refresh without playback, bounded authorization, quota and pause gates, transient failure expiry, SQL fail-closed sweep, revocation and disconnect.');
