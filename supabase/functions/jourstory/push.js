// Optional per-device Web Push. No names, message text, URLs to private objects,
// tracking pixels or identifiers in the notification payload.
const PUSH_CATEGORIES=['messages','comments','reactions','connections','edits'];
const PUSH_CONSENT_LEGACY='2026-12-23-device-1',PUSH_CONSENT='2026-12-23-device-2',PUSH_DAY=86400000,PUSH_TTL=30*PUSH_DAY;
const pushFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
const pushRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[];
const pushRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const pushJson=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'private,no-store'}});
const pushError=(message,status=400)=>pushJson({error:message},status);
const pushId=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const pushB64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const pushUnb64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),x=>x.charCodeAt(0));
const pushEnc=new TextEncoder(),pushDec=new TextDecoder();
function pushKeyBytes(s,n){try{if(typeof s!=='string'||!(/^[A-Za-z0-9_-]+$/).test(s))return null;const b=pushUnb64(s);return b.length===n&&pushB64(b)===s?b:null}catch{return null}}
export function pushReady(env){return env.PUSH_READY==='1'&&!!pushKeyBytes(env.PUSH_PUBLIC_KEY,65)&&!!pushKeyBytes(env.PUSH_PRIVATE_KEY,32)&&/^[a-f0-9]{64}$/i.test(env.PUSH_STORAGE_KEY||'')}
export function pushEndpoint(value){
 if(typeof value!=='string'||value.length>2048)return null;
 try{const u=new URL(value);if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.href!==value)return null;
  const h=u.hostname,p=u.pathname;
  if((h==='fcm.googleapis.com'&&/^\/fcm\/send\/[A-Za-z0-9_:%.-]+$/.test(p)&&!u.search)||
     (h==='updates.push.services.mozilla.com'&&/^\/wpush\/v[12]\/[A-Za-z0-9_-]+$/.test(p)&&!u.search)||
     (/^[a-z0-9-]+\.push\.apple\.com$/.test(h)&&/^\/[A-Za-z0-9_%=-]+$/.test(p)&&!u.search)||
     (/^[a-z0-9-]+\.notify\.windows\.com$/.test(h)&&(p.length>1||u.search.length>8)&&p.length<1800))return u.href;
 }catch{}return null;
}
async function pushSubscription(d){
 const endpoint=pushEndpoint(d?.endpoint),publicKey=pushKeyBytes(d?.keys?.p256dh,65),auth=pushKeyBytes(d?.keys?.auth,16);
 if(!endpoint||!publicKey||publicKey[0]!==4||!auth)return null;
 try{await crypto.subtle.importKey('raw',publicKey,{name:'ECDH',namedCurve:'P-256'},false,[])}catch{return null}
 return {endpoint,keys:{p256dh:d.keys.p256dh,auth:d.keys.auth}};
}
const pushDigest=async endpoint=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pushEnc.encode(endpoint))),v=>v.toString(16).padStart(2,'0')).join('');
async function pushCryptoKey(env){return crypto.subtle.importKey('raw',Uint8Array.from(env.PUSH_STORAGE_KEY.match(/../g),v=>parseInt(v,16)),{name:'AES-GCM'},false,['encrypt','decrypt'])}
async function pushEncrypt(env,id,value){const iv=crypto.getRandomValues(new Uint8Array(12));const bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:pushEnc.encode(id)},await pushCryptoKey(env),pushEnc.encode(JSON.stringify(value))));return pushB64(iv)+'.'+pushB64(bytes)}
async function pushDecrypt(env,id,value){const [iv,bytes]=value.split('.');return JSON.parse(pushDec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:pushUnb64(iv),additionalData:pushEnc.encode(id)},await pushCryptoKey(env),pushUnb64(bytes))))}
async function pushGate(db,env){
 const g=await pushFirst(db,'SELECT mode,instant_operated,community_paused FROM signup_control WHERE slot=1');
 return !!g&&g.mode==='invite'&&!g.instant_operated&&!g.community_paused&&!env.JOURSTORY_COMMUNITY_PAUSED;
}
async function pushDmGate(db){
 const g=await pushFirst(db,'SELECT enabled,reviewed_at FROM dm_control WHERE slot=1');return !!g?.enabled&&!!g.reviewed_at;
}
async function pushCounts(db,id,terms,t=Date.now()){
 const a=await pushFirst(db,`SELECT count(*) AS n FROM notices n JOIN profiles u ON u.id=n.actor WHERE n.target=? AND n.seen=0 AND member_visible(?,u.id) AND (n.kind<>'story-like' OR story_like_notice_visible(n.target,n.actor,n.story)) AND (n.kind<>'edit-review' OR EXISTS(SELECT 1 FROM post_edit_reviews er WHERE er.post=n.post AND er.actor=n.target AND er.expires>?)) AND (n.post IS NULL OR EXISTS(SELECT 1 FROM posts p WHERE p.id=n.post AND p.hidden=0 AND post_visible(?,p.id) AND (n.kind='edit-review' OR post_comment_visible(?,u.id,p.id)) AND (n.comment_id IS NULL OR comment_thread_visible(?,n.comment_id,p.author))))`,id,id,t,id,id,id);
 const f=await pushFirst(db,'SELECT count(*) AS n FROM follow_requests WHERE target=? AND created>? AND member_visible(?,actor)',id,t-30*PUSH_DAY,id);
 const m=await pushDmGate(db)?await pushFirst(db,`SELECT count(*) AS n FROM direct_messages m JOIN profiles p ON p.id=m.author JOIN profiles r ON r.id=m.recipient WHERE m.recipient=? AND NOT m.seen AND m.hidden=0 AND m.expires>? AND p.dm_enabled AND r.dm_enabled AND p.age_confirmed=1 AND p.accepted_version=? AND approved_viewer(?,p.id) AND approved_viewer(p.id,?)`,id,t,terms,id,id):null;
 const groups=await pushDmGate(db)?await pushFirst(db,"SELECT count(*) AS n FROM chat_group_messages m JOIN chat_groups g ON g.id=m.group_id JOIN chat_group_members u ON u.group_id=g.id WHERE u.profile_id=? AND u.accepted_at IS NOT NULL AND m.author<>? AND m.hidden=0 AND m.expires>? AND m.created>u.last_read AND g.opened IS NOT NULL AND group_roster_eligible(g.id) AND (SELECT mode='invite' FROM signup_control WHERE slot=1)",id,id,t):null;
 const activity=Math.min(999,Number(a?.n||0)),messages=Math.min(999,Number(m?.n||0)+Number(groups?.n||0)),connections=Math.min(999,Number(f?.n||0));
 return {activity,messages,connections,total:Math.min(999,activity+messages+connections)};
}
export async function pushExport(env,profile){
 if(!profile)return [];
 return pushRows(env.DB,'SELECT id,categories,consent_version,consent_at,expires FROM push_devices WHERE profile_id=? AND (expires IS NULL OR expires>?) ORDER BY consent_at DESC',profile.id,Date.now());
}
export async function pushWithdraw(request,env,profile){
 if(!profile)return pushError('No profile available.',404);
 let d;try{d=await request.json()}catch{return pushError('Invalid request.')}
 if(d.all===true)await pushRun(env.DB,'DELETE FROM push_devices WHERE profile_id=?',profile.id);
 else if(pushId(d.id))await pushRun(env.DB,'DELETE FROM push_devices WHERE profile_id=? AND id=?',profile.id,d.id);
 else if(pushEndpoint(d.endpoint))await pushRun(env.DB,'DELETE FROM push_devices WHERE profile_id=? AND endpoint_hash=?',profile.id,await pushDigest(d.endpoint));
 else return pushError('Choose a device to disable.');
 return pushJson({ok:true});
}
export async function pushRoute(request,env,profile,terms){
 const db=env.DB,id=profile.id,path=new URL(request.url).pathname,t=Date.now(),method=request.method;
 const available=pushReady(env)&&await pushGate(db,env);
 if(path==='/api/push/status'&&method==='GET'){
  const devices=await pushRows(db,'SELECT id,endpoint_hash,categories,consent_version,expires FROM push_devices WHERE profile_id=? AND (expires IS NULL OR expires>?) ORDER BY consent_at DESC',id,t);
  return pushJson({available,publicKey:available?env.PUSH_PUBLIC_KEY:null,version:PUSH_CONSENT,devices,counts:await pushCounts(db,id,terms,t)});
 }
 if(!available)return pushError('Device notifications are not enabled yet.',503);
 if(path==='/api/push/test'&&method==='POST'){
  let d;try{d=await request.json()}catch{return pushError('Invalid request.')}
  if(!pushId(d.id))return pushError('Choose this device.');
  const device=await pushFirst(db,'SELECT id,categories,last_sent,last_test,day_start,day_count FROM push_devices WHERE id=? AND profile_id=? AND (expires IS NULL OR expires>?) FOR UPDATE',d.id,id,t);
  if(!device)return pushError('Enable this device first.',404);
  if(device.last_test>t-60000||device.last_sent>t-10000||(device.day_start>t-PUSH_DAY&&device.day_count>=120))return pushError('Please wait a minute before testing again.',429);
  await pushRun(db,'UPDATE push_devices SET last_test=? WHERE id=?',t,device.id);
  const queued=await pushRun(db,'INSERT INTO push_events(target,actor,category,source,ref,created) VALUES(?,?,?,?,?,?) ON CONFLICT(target,category) DO NOTHING',id,id,device.categories[0],'test',device.id,t);
  if(!queued.meta?.changes)return pushError('Another notification is pending. Please wait a minute and try again.',429);
  return pushJson({queued:true,testDevice:device.id});
 }
 if(path==='/api/push/subscribe'&&method==='POST'){
  let d;try{d=await request.json()}catch{return pushError('Invalid request.')}
  const persistent=d?.version===PUSH_CONSENT&&d.keepEnabled===true;
  const legacy=d?.version===PUSH_CONSENT_LEGACY&&d.keepEnabled!==true;
  if(d?.consent!==true||(!persistent&&!legacy)||!Array.isArray(d.categories)||!d.categories.length||d.categories.length>5||!d.categories.every(c=>PUSH_CATEGORIES.includes(c)))return pushError('Choose notification types, confirm the current permission and refresh JourStory if needed.');
  const sub=await pushSubscription(d.subscription);if(!sub)return pushError('This browser notification service is not supported.');
  const hash=await pushDigest(sub.endpoint),categories=[...new Set(d.categories)];
  await pushFirst(db,'SELECT pg_advisory_xact_lock(4921290005)');
  await pushRun(db,'DELETE FROM push_devices WHERE expires<=?',t);
  const old=await pushFirst(db,'SELECT id,profile_id,consent_version,last_sent,day_start,day_count FROM push_devices WHERE endpoint_hash=?',hash);
  if(old&&old.profile_id!==id)return pushError('This browser notification registration belongs to another account. Disable it in the browser first.',409);
  // Old browser code must not silently change a registration with new consent.
  if(old?.consent_version===PUSH_CONSENT&&!persistent)return pushError('Refresh JourStory before changing this device’s notification preferences.',409);
  const count=await pushFirst(db,'SELECT count(*) AS n FROM push_devices WHERE profile_id=?',id);
  if(!old&&Number(count.n)>=3)return pushError('You can enable up to three devices. Disable one first.',409);
  // One subscription per browser. Re-saving cannot reset abuse caps.
  const device=old?.id||crypto.randomUUID(),consentVersion=persistent?PUSH_CONSENT:PUSH_CONSENT_LEGACY,expires=persistent?null:t+PUSH_TTL;
  await pushRun(db,`INSERT INTO push_devices(id,profile_id,endpoint_hash,subscription_cipher,categories,consent_version,consent_at,expires) VALUES(?,?,?,?,string_to_array(?::text, ','),?,?,?) ON CONFLICT(id) DO UPDATE SET subscription_cipher=EXCLUDED.subscription_cipher,categories=EXCLUDED.categories,consent_version=EXCLUDED.consent_version,consent_at=EXCLUDED.consent_at,expires=EXCLUDED.expires`,device,id,hash,await pushEncrypt(env,device,sub),categories.join(','),consentVersion,t,expires);
  return pushJson({id:device,expires,consentVersion,categories});
 }
 return pushError('Not found.',404);
}
export async function pushCleanup(env){
 await pushRun(env.DB,'DELETE FROM push_events WHERE created<?',Date.now()-120000);
 await pushRun(env.DB,'DELETE FROM push_devices WHERE expires<=?',Date.now());
}
async function pushEventVisible(db,event,terms,t){
 const {target,actor,source,ref}=event;
 if(!await pushFirst(db,`SELECT 1 FROM profiles p JOIN profiles a ON a.id=? WHERE p.id=? AND p.age_confirmed=1 AND a.age_confirmed=1 AND p.accepted_version=? AND a.accepted_version=? AND member_visible(?,?) AND member_visible(?,?)`,actor,target,terms,terms,target,actor,actor,target))return false;
 if(source==='test')return target===actor;
 if(source==='follow')return !!await pushFirst(db,'SELECT 1 FROM follow_requests WHERE actor=? AND target=?',actor,target);
 if(source==='notice')return !!await pushFirst(db,`SELECT 1 FROM notices n WHERE n.id=? AND n.target=? AND n.actor=? AND n.seen=0 AND (n.kind<>'story-like' OR story_like_notice_visible(n.target,n.actor,n.story)) AND (n.kind<>'edit-review' OR EXISTS(SELECT 1 FROM post_edit_reviews er WHERE er.post=n.post AND er.actor=n.target AND er.expires>?)) AND (n.post IS NULL OR EXISTS(SELECT 1 FROM posts p WHERE p.id=n.post AND p.hidden=0 AND post_visible(?,p.id) AND (n.kind='edit-review' OR post_comment_visible(?,n.actor,p.id)) AND (n.comment_id IS NULL OR comment_thread_visible(?,n.comment_id,p.author)) AND (n.kind<>'like' OR EXISTS(SELECT 1 FROM likes l WHERE l.post=p.id AND l.actor=n.actor)) AND (n.kind<>'comment-reaction' OR EXISTS(SELECT 1 FROM comment_reactions c WHERE c.comment=n.comment_id AND c.actor=n.actor))))`,ref,target,actor,t,target,target,target);
 if(source==='group-message'){
  if(!await pushDmGate(db))return false;
  return !!await pushFirst(db,"SELECT 1 FROM chat_group_messages m JOIN chat_groups g ON g.id=m.group_id JOIN chat_group_members u ON u.group_id=g.id WHERE m.id=? AND m.author=? AND m.hidden=0 AND m.expires>? AND g.opened IS NOT NULL AND g.closed_at IS NULL AND u.profile_id=? AND u.accepted_at IS NOT NULL AND m.created>u.last_read AND group_roster_eligible(g.id) AND (SELECT mode='invite' FROM signup_control WHERE slot=1)",ref,actor,t,target);
 }
 if(source==='message'||source==='dm-reaction'){
  if(!await pushDmGate(db)||!await pushFirst(db,`SELECT 1 FROM profiles p JOIN profiles a ON a.id=? WHERE p.id=? AND p.dm_enabled AND a.dm_enabled AND approved_viewer(?,?) AND approved_viewer(?,?)`,actor,target,target,actor,actor,target))return false;
  if(source==='message')return !!await pushFirst(db,'SELECT 1 FROM direct_messages WHERE id=? AND author=? AND recipient=? AND NOT seen AND hidden=0 AND expires>?',ref,actor,target,t);
  return !!await pushFirst(db,`SELECT 1 FROM dm_reactions r JOIN direct_messages m ON m.id=r.message WHERE r.message=? AND r.actor=? AND ((m.author=? AND m.recipient=?) OR (m.author=? AND m.recipient=?)) AND m.hidden=0 AND m.expires>?`,ref,actor,actor,target,target,actor,t);
 }
 return false;
}
// Claim inside a short transaction. Consume events at most once, even across function
// workers. No retries on provider failure: unread items remain visible in JourStory.
// The queue is a best-effort wake signal, not a second message store.
export async function pushClaim(env,terms,testDevice=null){
 const db=env.DB,t=Date.now();
 if(!pushReady(env)||!await pushGate(db,env))return [];
 const events=testDevice?await pushRows(db,`DELETE FROM push_events WHERE source='test' AND ref=? RETURNING *`,testDevice):await pushRows(db,`DELETE FROM push_events WHERE (target,category) IN (SELECT target,category FROM push_events WHERE source<>'test' ORDER BY created LIMIT 20 FOR UPDATE SKIP LOCKED) RETURNING *`);
 const out=[];
 for(const event of events){
  if(event.created<t-120000||!await pushEventVisible(db,event,terms,t))continue;
  const devices=await pushRows(db,`SELECT id,profile_id,subscription_cipher FROM push_devices WHERE profile_id=? AND (expires IS NULL OR expires>?) AND consent_at<=? AND consent_version IN (?,?) AND ?=ANY(categories) AND (?<>'test' OR id=?) AND last_sent<=? AND (day_start<=? OR day_count<120) FOR UPDATE SKIP LOCKED`,event.target,t,event.created,PUSH_CONSENT_LEGACY,PUSH_CONSENT,event.category,event.source,event.ref,t-10000,t-PUSH_DAY);
  if(!devices.length)continue;
  const counts=await pushCounts(db,event.target,terms,t);
  const route=['message','dm-reaction','group-message'].includes(event.source)?'messages':event.source==='follow'?'connections':'activity';
  for(const device of devices){
   try{
    const subscription=await pushDecrypt(env,device.id,device.subscription_cipher);
    if(!pushEndpoint(subscription.endpoint))continue;
    await pushRun(db,'UPDATE push_devices SET last_sent=?,day_count=CASE WHEN day_start<=? THEN 1 ELSE day_count+1 END,day_start=CASE WHEN day_start<=? THEN ? ELSE day_start END WHERE id=?',t,t-PUSH_DAY,t-PUSH_DAY,t,device.id);
    out.push({id:device.id,profileId:device.profile_id,subscription,payload:{v:1,route,badge:counts.total,...(event.source==='test'?{test:true}:{})}});
   }catch{/* Corrupt registration is never sent. */}
  }
 }
 return out;
}

// Transport response is deliberately limited to status and known error codes.
export async function pushSendOne(item,env,generate,fetcher=fetch){
 let details;
 try{details=generate(item.subscription,JSON.stringify(item.payload),{
  vapidDetails:{subject:'mailto:jourhelp@icloud.com',publicKey:env.PUSH_PUBLIC_KEY,privateKey:env.PUSH_PRIVATE_KEY},TTL:60,urgency:'normal',contentEncoding:'aes128gcm'
 })}catch{return {ok:false,status:0,reason:'EncryptionFailed'}}
 try{
  if(!pushEndpoint(details.endpoint)||details.endpoint!==item.subscription.endpoint)return {ok:false,status:0,reason:'InvalidEndpoint'};
  const headers=new Headers(details.headers);
  // Topic is optional. APNs validates it as base64url; omit it entirely.
  // The worker still groups delivered alerts via its local notification tag.
  headers.delete('topic');
  // Let fetch calculate the Content-Length rather than forcing Node's header in Deno.
  headers.delete('content-length');
  const response=await fetcher(details.endpoint,{method:'POST',headers,body:new Uint8Array(details.body),redirect:'error',signal:AbortSignal.timeout(6000)});
  let reason=null;
  if(!response.ok){try{const d=await response.json();const allowed=['BadWebPushTopic','VapidPkHashMismatch','BadVapidPublicKey','BadPath','MethodNotAllowed','IdleTimeout','InternalServerError','ServiceUnavailable','Shutdown','BadJwtToken','BadVapidToken','BadAuthorizationHeader','InvalidToken','BadWebPushRequest','BadMessageId','BadPayload','PayloadTooLarge','Unregistered','TooManyRequests','ExpiredToken','Forbidden','MissingTopic','BadTopic','TopicDisallowed','BadTtl','BadUrgency','BadContentEncoding','BadCryptoKey','BadEncryption'];if(allowed.includes(d?.reason))reason=d.reason}catch{}}
  const seconds=Number(response.headers.get('retry-after'));
  return {ok:response.ok,status:response.status,reason,retryAfter:Number.isFinite(seconds)&&seconds>0?Math.ceil(seconds):null};
 }catch(error){return {ok:false,status:0,reason:error?.name==='TimeoutError'||error?.name==='AbortError'?'ProviderTimeout':'ProviderConnectionFailed'}}
}
