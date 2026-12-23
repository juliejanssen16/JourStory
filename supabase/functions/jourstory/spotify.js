const SPOTIFY_CONSENT_LEGACY='2026-12-23-listening-2', SPOTIFY_CONSENT_LONG='2026-12-23-listening-3';
const spConsentValid=v=>v===SPOTIFY_CONSENT_LEGACY||v===SPOTIFY_CONSENT_LONG;
const SPOTIFY_CALLBACK='https://jourstory.nl/?spotify=1';
const SPOTIFY_SCOPE='user-read-playback-state';
const SPOTIFY_DAY=86400000, SPOTIFY_TTL=4*SPOTIFY_DAY, SPOTIFY_AUTH_TTL=180*SPOTIFY_DAY, SPOTIFY_VALIDATION_TTL=SPOTIFY_DAY, SPOTIFY_POLL=90000;
const spNow=()=>Date.now(),spEncoder=new TextEncoder(),spDecoder=new TextDecoder();
const spFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
const spRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[];
const spRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const spJson=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'private,no-store'}});
const spError=(message,status=400)=>spJson({error:message},status);
const spUUID=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
function spAllowlist(env){
 const raw=String(env.SPOTIFY_PILOT_IDS||'').split(',').map(s=>s.trim()).filter(Boolean);
 return raw.length<=5&&raw.every(spUUID)?[...new Set(raw)]:[];
}
export function spotifyPilot(env,profile){
 return !!profile&&env.SPOTIFY_READY==='1'&&/^[a-f0-9]{32}$/i.test(env.SPOTIFY_CLIENT_ID||'')&&/^[a-f0-9]{64}$/i.test(env.SPOTIFY_TOKEN_KEY||'')&&spAllowlist(env).includes(profile.id);
}
function spB64(bytes){return btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_')}
function spUnb64(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),x=>x.charCodeAt(0))}
const spRandom=()=>spB64(crypto.getRandomValues(new Uint8Array(32)));
const spHash=async s=>spB64(new Uint8Array(await crypto.subtle.digest('SHA-256',spEncoder.encode(s))));
async function spKey(env){return crypto.subtle.importKey('raw',Uint8Array.from(env.SPOTIFY_TOKEN_KEY.match(/../g),v=>parseInt(v,16)),{name:'AES-GCM'},false,['encrypt','decrypt'])}
async function spEncrypt(env,id,value){const iv=crypto.getRandomValues(new Uint8Array(12));const bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:spEncoder.encode(id)},await spKey(env),spEncoder.encode(JSON.stringify(value))));return spB64(iv)+'.'+spB64(bytes)}
async function spDecrypt(env,id,value){const [iv,bytes]=value.split('.');return JSON.parse(spDecoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:spUnb64(iv),additionalData:spEncoder.encode(id)},await spKey(env),spUnb64(bytes))))}
function spFetch(env,url,opts){return (env.SPOTIFY_FETCH||fetch)(url,{...opts,signal:AbortSignal.timeout(3500)})}
async function spToken(env,params){return spFetch(env,'https://accounts.spotify.com/api/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.SPOTIFY_CLIENT_ID,...params})})}
const spSafeToken=t=>typeof t==='string'&&t.length>10&&t.length<=8192;
function spTokenPayload(d,previous){
 if(!spSafeToken(d?.access_token)||!Number.isFinite(d.expires_in)||d.expires_in<=0||d.expires_in>86400)return null;
 const refresh=d.refresh_token||previous?.refresh;if(!spSafeToken(refresh))return null;
 const scope=d.scope||previous?.scope;if(scope!==SPOTIFY_SCOPE)return null;
 return {access:d.access_token,refresh,expires:spNow()+d.expires_in*1000,scope};
}
export function spotifyTrack(d){
 // Require an explicit non-private playback signal. No device, podcast,
 // history, timing, album artwork, listening duration or user ID is stored.
 if(d?.is_playing!==true||d.device?.is_private_session!==false||d.currently_playing_type!=='track'||d.item?.type!=='track'||d.item.is_local===true||!/^[A-Za-z0-9]{22}$/.test(d.item.id||''))return null;
 if(typeof d.item.name!=='string'||!d.item.name.trim()||d.item.name.length>500||!Array.isArray(d.item.artists)||!d.item.artists.length||d.item.artists.some(a=>typeof a.name!=='string'||!a.name.trim()))return null;
 const artist=d.item.artists.map(a=>a.name).join(', ');if(artist.length>500)return null;
 return {track_id:d.item.id,track_name:d.item.name,artist_name:artist,explicit:d.item.explicit===true};
}
async function spGlobalGate(db,env){
 const g=await spFirst(db,'SELECT mode,instant_operated,community_paused FROM signup_control WHERE slot=1');
 return !!g&&g.mode==='invite'&&!g.instant_operated&&!g.community_paused&&!env.JOURSTORY_COMMUNITY_PAUSED;
}
async function spClear(db,id){await spRun(db,'DELETE FROM spotify_connections WHERE profile_id=?',id);await spRun(db,'DELETE FROM spotify_pending WHERE profile_id=?',id)}
export async function spotifyDisconnect(env,profile){if(profile){await spFirst(env.DB,'SELECT pg_advisory_xact_lock(4921290004)');await spClear(env.DB,profile.id);}return spJson({ok:true})}
export async function spotifyCleanup(env){
 const db=env.DB;
 // The same lock protects revocation, provider refresh and the direct SQL sweep.
 await spFirst(db,'SELECT pg_advisory_xact_lock(4921290004)');
 const t=spNow();
 await spRun(db,'DELETE FROM spotify_pending WHERE expires<=?',t);
 await spRun(db,'DELETE FROM spotify_connections WHERE expires<=?',t);
 await spRun(db,'UPDATE spotify_connections SET track_id=NULL,track_name=NULL,artist_name=NULL,explicit=false WHERE checked_at<? AND track_id IS NOT NULL',t-SPOTIFY_POLL);
 // Withdraw credentials for any member removed from the small allowlist.
 const ids=spAllowlist(env);
 if(env.SPOTIFY_READY!=='1'||!ids.length){await spRun(db,'DELETE FROM spotify_connections');await spRun(db,'DELETE FROM spotify_pending');return}
 for(const row of await spRows(db,'SELECT profile_id FROM spotify_connections'))if(!ids.includes(row.profile_id))await spClear(db,row.profile_id);
 // Do not collect playback in maintenance. Independently validate the
 // provider refresh token only when due, including dormant connections.
 // The SQL expiry sweep removes the lease even if this job cannot run.
 if(!await spGlobalGate(db,env)||spBlocked(await spLimit(db),t)||!spotifyPilot(env,{id:ids[0]}))return;
 const due=await spRows(db,`SELECT sc.* FROM spotify_connections sc JOIN profiles p ON p.id=sc.profile_id
 WHERE sc.consent_version=? AND sc.authorization_expires>? AND sc.expires>? AND sc.next_validation<=?
 AND p.privacy_paused_at IS NULL AND p.age_confirmed=1 AND p.accepted_version=(SELECT policy_version FROM signup_control WHERE slot=1)
 AND NOT EXISTS(SELECT 1 FROM member_suspensions s WHERE s.profile_id=p.id)
 ORDER BY sc.next_validation,sc.profile_id LIMIT 2`,SPOTIFY_CONSENT_LONG,t,t,t);
 for(const row of due){
  if(!ids.includes(row.profile_id)||spBlocked(await spLimit(db)))break;
  // Bound maintenance attempts to once per day per user, clear even
  // encrypted credentials on documented revocation. Failed checks never
  // renew the four-day verification lease or the 180-day deadline.
  await spRun(db,'UPDATE spotify_connections SET next_validation=? WHERE profile_id=?',spNow()+SPOTIFY_VALIDATION_TTL,row.profile_id);
  try{
   const creds=await spDecrypt(env,row.profile_id,row.token_cipher);
   if(await spRefresh(env,db,row,creds))await spRateSuccess(db);
  }catch{/* transient failure: existing lease remains, direct sweep expires it */}
 }
}
const spLimit=db=>spFirst(db,'SELECT retry_at,manual_resume,rate_failures FROM spotify_limits WHERE slot=1');
const spBlocked=(limit,t=spNow())=>!!(limit?.manual_resume||limit?.retry_at>t);
async function spBackoff(db,response){
 const seconds=Number(response.headers.get('retry-after')),until=spNow()+(Number.isFinite(seconds)&&seconds>0?Math.ceil(seconds)*1000:3600000);
 let body;try{body=await response.json()}catch{}
 const quota=body?.error?.reason==='QUOTA_EXCEEDED';
 // Persistent circuit breaker: quota exhaustion never resumes automatically.
 // Ordinary throttling is bounded, even across browsers and function restarts.
 await spRun(db,'UPDATE spotify_limits SET retry_at=GREATEST(retry_at,?),rate_failures=rate_failures+1,manual_resume=manual_resume OR ? OR rate_failures>=3 WHERE slot=1',until,quota);
 await spRun(db,'UPDATE spotify_connections SET track_id=NULL,track_name=NULL,artist_name=NULL,explicit=false WHERE track_id IS NOT NULL');
}
async function spRateSuccess(db){
 await spRun(db,'UPDATE spotify_limits SET retry_at=0,rate_failures=0 WHERE slot=1 AND NOT manual_resume AND retry_at<=?',spNow());
}
async function spUpdate(db,id,track,checked,next){
 await spRun(db,'UPDATE spotify_connections SET track_id=?,track_name=?,artist_name=?,explicit=?,checked_at=?,next_check=? WHERE profile_id=?',track?.track_id||null,track?.track_name||null,track?.artist_name||null,!!track?.explicit,checked,next,id)
}
async function spRefresh(env,db,row,previous){
 const id=row.profile_id;
 const response=await spToken(env,{grant_type:'refresh_token',refresh_token:previous.refresh});
 if(response.status===429){await spBackoff(db,response);return null}
 if(response.status===400||response.status===401||response.status===403){await spClear(db,id);return null}
 if(!response.ok)throw Error('Temporary service error');
 const creds=spTokenPayload(await response.json(),previous);
 if(!creds){await spClear(db,id);return null}
 const now=spNow();
 if(row.expires<=now||row.authorization_expires!==null&&row.authorization_expires!==undefined&&row.authorization_expires<=now){
  await spClear(db,id);return null;
 }
 if(row.consent_version===SPOTIFY_CONSENT_LONG){
  // Renew only upon a successful refresh, never a playback read; the
  // original provider authorization's absolute deadline cannot change.
  if(!row.authorization_expires){await spClear(db,id);return null}
  const lease=Math.min(Number(row.authorization_expires),now+SPOTIFY_TTL);
  await spRun(db,'UPDATE spotify_connections SET token_cipher=?,expires=?,next_validation=? WHERE profile_id=?',await spEncrypt(env,id,creds),lease,now+SPOTIFY_VALIDATION_TTL,id);
 }else await spRun(db,'UPDATE spotify_connections SET token_cipher=? WHERE profile_id=?',await spEncrypt(env,id,creds),id);
 return creds;
}
async function spCurrent(env,db,row){
 const t=spNow(),id=row.profile_id;
 if(row.expires<=t||!spConsentValid(row.consent_version)||(row.consent_version===SPOTIFY_CONSENT_LONG&&(!row.authorization_expires||row.authorization_expires<=t))){await spClear(db,id);return null}
 if(spBlocked(await spLimit(db),t))return null;
 if(row.next_check>t)return row.track_id&&row.checked_at+SPOTIFY_POLL>t?{track_id:row.track_id,track_name:row.track_name,artist_name:row.artist_name,explicit:row.explicit,checked_at:row.checked_at}:null;
 try{
  let creds=await spDecrypt(env,id,row.token_cipher);
  if(creds.expires<=t+30000){
   creds=await spRefresh(env,db,row,creds);
   if(!creds){await spUpdate(db,id,null,t,t+SPOTIFY_POLL);return null}
  }
  const response=await spFetch(env,'https://api.spotify.com/v1/me/player',{headers:{authorization:'Bearer '+creds.access}});
  if(response.status===429){await spBackoff(db,response);await spUpdate(db,id,null,t,t+SPOTIFY_POLL);return null}
  if(response.status===401||response.status===403){await spClear(db,id);return null}
  if(response.status===204){await spRateSuccess(db);await spUpdate(db,id,null,t,t+SPOTIFY_POLL);return null}
  if(!response.ok)throw Error('Temporary service error');
  const track=spotifyTrack(await response.json()),checked=spNow();
  await spRateSuccess(db);
  await spUpdate(db,id,track,checked,checked+SPOTIFY_POLL);return track?{...track,checked_at:checked}:null;
 }catch{await spUpdate(db,id,null,t,t+SPOTIFY_POLL);return null}
}
export async function spotifyExport(env,profile){
 const row=await spFirst(env.DB,'SELECT consent_at,consent_version,expires,authorization_expires,checked_at,track_id,track_name,artist_name FROM spotify_connections WHERE profile_id=?',profile.id);
 if(!row||row.expires<=spNow()||!spConsentValid(row.consent_version)||(row.consent_version===SPOTIFY_CONSENT_LONG&&(!row.authorization_expires||row.authorization_expires<=spNow())))return null;
 return {connected:true,consentAt:row.consent_at,consentVersion:row.consent_version,expires:row.expires,authorizationExpires:row.authorization_expires||null,current:!spBlocked(await spLimit(env.DB))&&row.checked_at+SPOTIFY_POLL>spNow()&&row.track_id?{trackId:row.track_id,track:row.track_name,artist:row.artist_name}:null};
}
export async function spotifyRoute(request,env,profile,termsVersion){
 const db=env.DB,id=profile.id,path=new URL(request.url).pathname,method=request.method,t=spNow();
 if(!spotifyPilot(env,profile)||!await spGlobalGate(db,env))return spError('Listening activity is only for the approved small Spotify beta.',403);
 if(path==='/api/spotify/status'&&method==='GET'){
  const own=await spotifyExport(env,profile);return spJson({connected:!!own,expires:own?.expires||null,authorizationExpires:own?.authorizationExpires||null,connectionConsentVersion:own?.consentVersion||null,consentVersion:SPOTIFY_CONSENT_LEGACY,longConsentVersion:SPOTIFY_CONSENT_LONG,temporarilyUnavailable:spBlocked(await spLimit(db))});
 }
 // For all mutations and live reads, serialize briefly so duplicated polls
 // cannot multiply provider requests or resurrect a withdrawn connection.
 await spFirst(db,'SELECT pg_advisory_xact_lock(4921290004)');
 if((path==='/api/spotify/start'||path==='/api/spotify/finish')&&spBlocked(await spLimit(db),t))return spError('Spotify activity is temporarily unavailable.',429);
 if(path==='/api/spotify/start'&&method==='POST'){
  let d;try{d=await request.json()}catch{return spError('Invalid request.')}
  if(d?.explicitConsent!==true||d.agreeSpotifyTerms!==true||!spConsentValid(d.version)||d.version===SPOTIFY_CONSENT_LONG&&d.retainConnection!==true)return spError('Review the optional sharing agreement first.');
  const consent=d.version;
  const existing=await spFirst(db,'SELECT expires FROM spotify_connections WHERE profile_id=?',id);if(existing&&existing.expires>t)return spError('Disconnect first to change your Spotify connection.',409);if(existing)await spRun(db,'DELETE FROM spotify_connections WHERE profile_id=?',id);
  const old=await spFirst(db,'SELECT expires FROM spotify_pending WHERE profile_id=?',id);if(old&&old.expires-600000>t-30000)return spError('Wait a moment before reconnecting.',429);
  const state=spRandom(),verifier=spRandom();
  await spRun(db,'INSERT INTO spotify_pending(profile_id,state_hash,verifier_cipher,expires,consent_version) VALUES(?,?,?,?,?) ON CONFLICT(profile_id) DO UPDATE SET state_hash=EXCLUDED.state_hash,verifier_cipher=EXCLUDED.verifier_cipher,expires=EXCLUDED.expires,consent_version=EXCLUDED.consent_version',id,await spHash(state),await spEncrypt(env,id,verifier),t+600000,consent);
  const url='https://accounts.spotify.com/authorize?'+new URLSearchParams({client_id:env.SPOTIFY_CLIENT_ID,response_type:'code',redirect_uri:SPOTIFY_CALLBACK,scope:SPOTIFY_SCOPE,state,code_challenge_method:'S256',code_challenge:await spHash(verifier)});
  return spJson({url});
 }
 if(path==='/api/spotify/finish'&&method==='POST'){
  let d;try{d=await request.json()}catch{return spError('Invalid request.')}
  if(typeof d?.state!=='string'||!(/^[A-Za-z0-9_-]{43}$/.test(d.state))||typeof d.code!=='string'||!d.code||d.code.length>8192)return spError('Invalid Spotify response.');
  const pending=await spFirst(db,'SELECT * FROM spotify_pending WHERE profile_id=? AND expires>?',id,t);
  if(!pending||!spConsentValid(pending.consent_version)||pending.state_hash!==await spHash(d.state))return spError('Spotify connection expired or could not be verified.',403);
  await spRun(db,'DELETE FROM spotify_pending WHERE profile_id=?',id);
  try{
   const response=await spToken(env,{grant_type:'authorization_code',code:d.code,redirect_uri:SPOTIFY_CALLBACK,code_verifier:await spDecrypt(env,id,pending.verifier_cipher)});
   if(response.status===429){await spBackoff(db,response);return spError('Spotify activity is temporarily unavailable.',429)}
   if(!response.ok)return spError('Spotify did not authorize the connection. Please try again later.',403);
   const creds=spTokenPayload(await response.json());if(!creds)return spError('Spotify did not grant the required read-only permission.',403);
   // Verify that this Spotify account belongs to the provider allowlist
   // before saving credentials; private playback is never stored.
   const check=await spFetch(env,'https://api.spotify.com/v1/me/player',{headers:{authorization:'Bearer '+creds.access}});
   if(check.status===429){await spBackoff(db,check);return spError('Spotify activity is temporarily unavailable.',429)}
   if(!check.ok)return spError('This Spotify account is not authorized for the private beta.',403);
   const track=check.status===204?null:spotifyTrack(await check.json()),checked=spNow();
   await spRateSuccess(db);
   const long=pending.consent_version===SPOTIFY_CONSENT_LONG;
   await spRun(db,'INSERT INTO spotify_connections(profile_id,token_cipher,consent_version,consent_at,expires,checked_at,next_check,track_id,track_name,artist_name,explicit,authorization_expires,next_validation) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',id,await spEncrypt(env,id,creds),pending.consent_version,checked,checked+SPOTIFY_TTL,checked,checked+SPOTIFY_POLL,track?.track_id||null,track?.track_name||null,track?.artist_name||null,!!track?.explicit,long?Number(pending.expires)-600000+SPOTIFY_AUTH_TTL:null,long?checked+SPOTIFY_VALIDATION_TTL:0);
   return spJson({connected:true});
  }catch{return spError('The Spotify connection could not be completed. Try again later.',503)}
 }
 if(path==='/api/spotify/live'&&method==='GET'){
  const allow=spAllowlist(env),people=await spRows(db,`SELECT sc.*,p.handle,p.display_name,p.color,(p.avatar_key IS NOT NULL) AS has_avatar FROM spotify_connections sc JOIN profiles p ON p.id=sc.profile_id WHERE sc.expires>? AND sc.consent_version IN (?,?) AND p.age_confirmed=1 AND p.accepted_version=? AND approved_viewer(?,p.id) AND approved_viewer(p.id,?) ORDER BY p.id`,t,SPOTIFY_CONSENT_LEGACY,SPOTIFY_CONSENT_LONG,termsVersion,id,id);
  const items=[];
  for(const person of people){if(!allow.includes(person.profile_id))continue;const track=await spCurrent(env,db,person);if(track)items.push({id:person.profile_id,handle:person.handle,display_name:person.display_name,color:person.color,has_avatar:person.has_avatar,...track})}
  const blocked=spBlocked(await spLimit(db));
  return spJson({items:blocked?[]:items,temporarilyUnavailable:blocked});
 }
 return spError('Not found.',404);
}
