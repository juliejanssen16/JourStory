import {renewalSummary,renewalOwner,renewalPending} from './protected-renewal.js';
// Optional per-device Web Push. No names, message text, URLs to private objects,
// tracking pixels or plaintext identifiers in the notification payload. A direct message
// may carry an opaque, short-lived, authenticated delivery capability.
const PUSH_CATEGORIES=['messages','comments','reactions','connections','edits','subscriptions','renewals'];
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
 const a=await pushFirst(db,`SELECT count(*) AS n FROM notices n JOIN profiles u ON u.id=n.actor WHERE n.target=? AND n.seen=0 AND member_visible(?,u.id) AND (n.mention_id IS NULL OR mention_visible(n.target,n.mention_id)) AND (n.kind<>'story-like' OR story_like_notice_visible(n.target,n.actor,n.story)) AND (n.kind<>'collab-invite' OR collab_invite_visible(n.target,n.actor,n.post)) AND (n.kind<>'guestbook-note' OR guestbook_notice_visible(n.target,n.actor,n.guestbook_note)) AND (n.kind NOT IN ('subscribed-post','subscribed-story') OR bell_notice_visible(n.target,n.actor,n.kind,n.post,n.story)) AND (n.kind<>'edit-review' OR EXISTS(SELECT 1 FROM post_edit_reviews er WHERE er.post=n.post AND er.actor=n.target AND er.expires>?)) AND (n.mention_id IS NOT NULL OR n.post IS NULL OR EXISTS(SELECT 1 FROM posts p WHERE p.id=n.post AND p.hidden=0 AND post_visible(?,p.id) AND (n.kind='edit-review' OR post_comment_visible(?,u.id,p.id)) AND (n.comment_id IS NULL OR comment_thread_visible(?,n.comment_id,p.author))))`,id,id,t,id,id,id);
 const f=await pushFirst(db,'SELECT count(*) AS n FROM follow_requests WHERE target=? AND created>? AND member_visible(?,actor)',id,t-30*PUSH_DAY,id);
 const m=await pushDmGate(db)?await pushFirst(db,`SELECT count(*) AS n FROM direct_messages m JOIN profiles p ON p.id=m.author JOIN profiles r ON r.id=m.recipient WHERE m.recipient=? AND NOT m.seen AND m.hidden=0 AND m.expires>? AND p.dm_enabled AND r.dm_enabled AND p.age_confirmed=1 AND p.accepted_version=? AND approved_viewer(?,p.id) AND approved_viewer(p.id,?)`,id,t,terms,id,id):null;
 const groups=await pushDmGate(db)?await pushFirst(db,"SELECT count(*) AS n FROM chat_group_messages m JOIN chat_groups g ON g.id=m.group_id JOIN chat_group_members u ON u.group_id=g.id WHERE u.profile_id=? AND u.accepted_at IS NOT NULL AND m.author<>? AND m.hidden=0 AND m.expires>? AND m.created>u.last_read AND g.opened IS NOT NULL AND group_roster_eligible(g.id) AND (SELECT mode='invite' FROM signup_control WHERE slot=1)",id,id,t):null;
 const activity=Math.min(999,Number(a?.n||0)),messages=Math.min(999,Number(m?.n||0)+Number(groups?.n||0)),connections=Math.min(999,Number(f?.n||0));
 return {activity,messages,connections,total:Math.min(999,activity+messages+connections)};
}
export async function pushExport(env,profile){
 if(!profile)return [];
 return pushRows(env.DB,'SELECT id,categories,consent_version,consent_at,expires,show_types,message_previews,preview_choice_at,interaction_preview_at FROM push_devices WHERE profile_id=? AND (expires IS NULL OR expires>?) ORDER BY consent_at DESC',profile.id,Date.now());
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
export async function pushRoute(request,env,profile,terms,owner=false){
 const db=env.DB,id=profile.id,path=new URL(request.url).pathname,t=Date.now(),method=request.method;
 const available=pushReady(env)&&await pushGate(db,env);
 if(path==='/api/push/status'&&method==='GET'){
  const devices=await pushRows(db,'SELECT id,endpoint_hash,categories,consent_version,expires,show_types,message_previews,preview_choice_at,interaction_preview_at FROM push_devices WHERE profile_id=? AND (expires IS NULL OR expires>?) ORDER BY consent_at DESC',id,t);
  return pushJson({available,publicKey:available?env.PUSH_PUBLIC_KEY:null,version:PUSH_CONSENT,devices,counts:await pushCounts(db,id,terms,t),popups:await pushPopupSnapshot(db,env,profile,terms,t),...(owner?{ownerRenewal:await renewalSummary(db)}:{})});
 }
 if(!available)return pushError('Device notifications are not enabled yet.',503);
 if(path==='/api/push/message-preview'&&method==='POST'){
  let d;try{d=await request.json()}catch{return pushError('Invalid request.')}
  if(!pushId(d.id)||!pushEndpoint(d.endpoint)||typeof d.messagePreviews!=='boolean'||d.reviewed!==true)return pushError('Review the lock-screen choice and save it for this device.');
  const device=await pushFirst(db,'SELECT id,message_previews,preview_choice_at,interaction_preview_at FROM push_devices WHERE id=? AND profile_id=? AND endpoint_hash=? AND (expires IS NULL OR expires>?) FOR UPDATE',d.id,id,await pushDigest(d.endpoint),t);
  if(!device)return pushError('This device notification registration is unavailable.',404);
  const choice=device.preview_choice_at!==null&&device.message_previews===d.messagePreviews?device.preview_choice_at:t;
  const interactions=d.messagePreviews?(d.interactionReviewed===true?(device.interaction_preview_at??t):device.interaction_preview_at):null;
  await pushRun(db,'UPDATE push_devices SET message_previews=?,preview_choice_at=?,interaction_preview_at=? WHERE id=? AND profile_id=?',d.messagePreviews,choice,interactions,d.id,id);
  return pushJson({id:d.id,messagePreviews:d.messagePreviews,previewChoiceAt:choice,interactionPreviewAt:interactions});
 }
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
  if(d?.consent!==true||(!persistent&&!legacy)||!Array.isArray(d.categories)||!d.categories.length||d.categories.length>7||!d.categories.every(c=>PUSH_CATEGORIES.includes(c))||d.categories.includes('renewals')&&(!owner||!persistent)||(!persistent&&(d.showTypes===true||d.categories.includes('subscriptions')))||(d.showTypes!==undefined&&typeof d.showTypes!=='boolean')||(d.messagePreviews!==undefined&&(typeof d.messagePreviews!=='boolean'||d.previewReviewed!==true||!persistent)))return pushError('Choose notification types, confirm the current permission and refresh JourStory if needed.');
  const sub=await pushSubscription(d.subscription);if(!sub)return pushError('This browser notification service is not supported.');
  const hash=await pushDigest(sub.endpoint),categories=[...new Set(d.categories)];
  await pushFirst(db,'SELECT pg_advisory_xact_lock(4921290005)');
  await pushRun(db,'DELETE FROM push_devices WHERE expires<=?',t);
  const old=await pushFirst(db,'SELECT id,profile_id,consent_version,last_sent,day_start,day_count,categories,show_types,message_previews,preview_choice_at,interaction_preview_at FROM push_devices WHERE endpoint_hash=?',hash);
  if(old&&old.profile_id!==id)return pushError('This browser notification registration belongs to another account. Disable it in the browser first.',409);
  // Old browser code must not silently change a registration with new consent.
  if((old?.consent_version===PUSH_CONSENT&&!persistent)||(old?.message_previews&&d.messagePreviews===undefined))return pushError('Refresh JourStory before changing this device’s notification preferences.',409);
  const count=await pushFirst(db,'SELECT count(*) AS n FROM push_devices WHERE profile_id=?',id);
  if(!old&&Number(count.n)>=3)return pushError('You can enable up to three devices. Disable one first.',409);
  // One subscription per browser. Re-saving cannot reset abuse caps.
  const device=old?.id||crypto.randomUUID(),consentVersion=persistent?PUSH_CONSENT:PUSH_CONSENT_LEGACY,expires=persistent?null:t+PUSH_TTL;
  // Old clients do not offer the new controls: retain prior explicit choices rather than widening or silently clearing them.
  const showTypes=d.showTypes===undefined?!!old?.show_types:d.showTypes===true;
  const messagePreviews=d.messagePreviews===undefined?!!old?.message_previews:d.messagePreviews===true;
  const previewChoiceAt=d.messagePreviews===undefined?(old?.preview_choice_at??null):(old?.preview_choice_at!=null&&old.message_previews===messagePreviews?old.preview_choice_at:t);
  const interactionPreviewAt=messagePreviews?(d.interactionReviewed===true&&d.messagePreviews===true&&d.previewReviewed===true?(old?.interaction_preview_at??t):(old?.interaction_preview_at??null)):null;
  if(d.showTypes===undefined&&old?.categories?.includes('subscriptions')&&!categories.includes('subscriptions'))categories.push('subscriptions');
  await pushRun(db,`INSERT INTO push_devices(id,profile_id,endpoint_hash,subscription_cipher,categories,consent_version,consent_at,expires,show_types,message_previews,preview_choice_at,interaction_preview_at) VALUES(?,?,?,?,string_to_array(?::text, ','),?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET subscription_cipher=EXCLUDED.subscription_cipher,categories=EXCLUDED.categories,consent_version=EXCLUDED.consent_version,consent_at=EXCLUDED.consent_at,expires=EXCLUDED.expires,show_types=EXCLUDED.show_types,message_previews=EXCLUDED.message_previews,preview_choice_at=EXCLUDED.preview_choice_at,interaction_preview_at=EXCLUDED.interaction_preview_at`,device,id,hash,await pushEncrypt(env,device,sub),categories.join(','),consentVersion,t,expires,showTypes,messagePreviews,previewChoiceAt,interactionPreviewAt);
  return pushJson({id:device,expires,consentVersion,categories,showTypes,messagePreviews,previewChoiceAt,interactionPreviewAt});
 }
 return pushError('Not found.',404);
}
export async function pushCleanup(env){
 await pushRun(env.DB,'DELETE FROM push_events WHERE created<?',Date.now()-120000);
 await pushRun(env.DB,'DELETE FROM push_devices WHERE expires<=?',Date.now());
}
async function pushEventVisible(db,event,terms,t,env){
 const {target,actor,source,ref}=event;
 if(source==='teen-renewal')return !!env&&target===actor&&ref==='owner-renewal'&&event.category==='renewals'&&(await renewalOwner(db,env,terms))?.id===target&&await renewalPending(db);
 if(!await pushFirst(db,`SELECT 1 FROM profiles p JOIN profiles a ON a.id=? WHERE p.id=? AND p.age_confirmed=1 AND a.age_confirmed=1 AND p.accepted_version=? AND a.accepted_version=? AND member_visible(?,?) AND member_visible(?,?)`,actor,target,terms,terms,target,actor,actor,target))return false;
 if(source==='test')return target===actor;
 if(source==='follow')return !!await pushFirst(db,'SELECT 1 FROM follow_requests WHERE actor=? AND target=?',actor,target);
 if(source==='notice')return !!await pushFirst(db,`SELECT 1 FROM notices n WHERE n.id=? AND n.target=? AND n.actor=? AND n.created=? AND n.seen=0 AND n.mention_id IS NULL AND (n.kind<>'story-like' OR story_like_notice_visible(n.target,n.actor,n.story)) AND (n.kind<>'collab-invite' OR collab_invite_visible(n.target,n.actor,n.post)) AND (n.kind<>'guestbook-note' OR guestbook_notice_visible(n.target,n.actor,n.guestbook_note)) AND (n.kind NOT IN ('subscribed-post','subscribed-story') OR bell_notice_visible(n.target,n.actor,n.kind,n.post,n.story)) AND (n.kind<>'edit-review' OR EXISTS(SELECT 1 FROM post_edit_reviews er WHERE er.post=n.post AND er.actor=n.target AND er.expires>?)) AND (n.post IS NULL OR EXISTS(SELECT 1 FROM posts p WHERE p.id=n.post AND p.hidden=0 AND post_visible(?,p.id) AND (n.kind='edit-review' OR post_comment_visible(?,n.actor,p.id)) AND (n.comment_id IS NULL OR comment_thread_visible(?,n.comment_id,p.author)) AND (n.kind<>'like' OR EXISTS(SELECT 1 FROM likes l WHERE l.post=p.id AND l.actor=n.actor)) AND (n.kind<>'comment-reaction' OR EXISTS(SELECT 1 FROM comment_reactions c WHERE c.comment=n.comment_id AND c.actor=n.actor))))`,ref,target,actor,event.created,t,target,target,target);
 if(source==='group-message'){
  if(!await pushDmGate(db))return false;
  return !!await pushFirst(db,"SELECT 1 FROM chat_group_messages m JOIN chat_groups g ON g.id=m.group_id JOIN chat_group_members u ON u.group_id=g.id WHERE m.id=? AND m.author=? AND m.hidden=0 AND m.expires>? AND g.opened IS NOT NULL AND g.closed_at IS NULL AND u.profile_id=? AND u.accepted_at IS NOT NULL AND m.created>u.last_read AND group_roster_eligible(g.id) AND (SELECT mode='invite' FROM signup_control WHERE slot=1)",ref,actor,t,target);
 }
 if(source==='group-reaction'){
  if(!await pushDmGate(db))return false;
  return !!await pushFirst(db,"SELECT 1 FROM chat_group_reactions r JOIN chat_group_messages m ON m.id=r.message JOIN chat_groups g ON g.id=m.group_id JOIN chat_group_members u ON u.group_id=g.id AND u.profile_id=? WHERE r.message=? AND r.actor=? AND r.created=? AND m.author=? AND m.hidden=0 AND m.expires>? AND g.opened IS NOT NULL AND g.closed_at IS NULL AND u.accepted_at IS NOT NULL AND group_roster_eligible(g.id)",target,ref,actor,event.created,target,t);
 }
 if(source==='message'||source==='dm-reaction'){
  if(!await pushDmGate(db)||!await pushFirst(db,`SELECT 1 FROM profiles p JOIN profiles a ON a.id=? WHERE p.id=? AND p.dm_enabled AND a.dm_enabled AND approved_viewer(?,?) AND approved_viewer(?,?)`,actor,target,target,actor,actor,target))return false;
  if(source==='message')return !!await pushFirst(db,'SELECT 1 FROM direct_messages WHERE id=? AND author=? AND recipient=? AND NOT seen AND hidden=0 AND expires>?',ref,actor,target,t);
  return !!await pushFirst(db,`SELECT 1 FROM dm_reactions r JOIN direct_messages m ON m.id=r.message WHERE r.message=? AND r.actor=? AND r.created=? AND m.author=? AND m.recipient=? AND m.hidden=0 AND m.expires>?`,ref,actor,event.created,target,actor,t);
 }
 return false;
}
const pushReactionEmoji=v=>['❤️','👍','🥰','😊','😂','😮','😢'].includes(v)?v:null;
export function pushMediaKind(marker){
 if(typeof marker!=='string'||!marker)return null;
 if(/^art:e:[pg]:[a-f0-9-]{36}$/.test(marker))return 'emoji';
 if(/^art:s:g:[a-f0-9-]{36}$/.test(marker))return 'animated-sticker';
 if(/^art:s:p:[a-f0-9-]{36}$/.test(marker))return 'sticker';
 return /^[a-z0-9-]{1,40}$/.test(marker)?'gif':null;
}
async function pushReactionDetail(db,event){
 const {target,actor,source,ref,created}=event;
 if(source==='dm-reaction')return pushFirst(db,'SELECT r.emoji,p.handle FROM dm_reactions r JOIN direct_messages m ON m.id=r.message JOIN profiles p ON p.id=r.actor WHERE r.message=? AND r.actor=? AND r.created=? AND m.author=? AND m.recipient=?',ref,actor,created,target,actor);
 if(source==='group-reaction')return pushFirst(db,'SELECT r.emoji,p.handle FROM chat_group_reactions r JOIN chat_group_messages m ON m.id=r.message JOIN profiles p ON p.id=r.actor WHERE r.message=? AND r.actor=? AND r.created=? AND m.author=?',ref,actor,created,target);
 if(source==='notice')return pushFirst(db,"SELECT r.emoji,p.handle FROM notices n JOIN comment_reactions r ON r.comment=n.comment_id AND r.actor=n.actor JOIN profiles p ON p.id=n.actor WHERE n.id=? AND n.target=? AND n.actor=? AND n.kind='comment-reaction' AND n.created=? AND r.created<=n.created",ref,target,actor,created);
 return null;
}
const pushType=(source,notice)=>source==='message'?'message':source==='group-message'?'group-message':['dm-reaction','group-reaction'].includes(source)?'reaction':source==='follow'?'follow-request':source==='notice'?({'subscribed-post':'post','subscribed-story':'story','like':'like','story-like':'story-like','comment-reaction':'reaction','comment':'comment','reply':'reply','follow-approved':'follow-approved','edit-review':'edit-review'}[notice]||null):source==='teen-renewal'?'teen-renewal':null;
async function pushPopupSnapshot(db,env,profile,terms,t){
 const enabled=profile.in_app_popups!==false;if(!enabled||!await pushGate(db,env))return {enabled,items:[]};
 const id=profile.id,since=t-3*60000,items=[];
 // Only recent unseen events, and current visibility checked again; no private content or raw names on OS push.
 const noticeRows=await pushRows(db,"SELECT n.id,n.kind,n.actor,n.post,n.story,n.created,u.handle FROM notices n JOIN profiles u ON u.id=n.actor WHERE n.target=? AND n.seen=0 AND n.mention_id IS NULL AND n.created>? ORDER BY n.created DESC LIMIT 12",id,since);
 for(const n of noticeRows){const kind=pushType('notice',n.kind);if(kind&&await pushEventVisible(db,{target:id,actor:n.actor,source:'notice',ref:n.id,created:n.created},terms,t)){const reaction=kind==='reaction'?pushReactionEmoji((await pushReactionDetail(db,{target:id,actor:n.actor,source:'notice',ref:n.id,created:n.created}))?.emoji):null;items.push({id:'notice:'+n.id+(kind==='reaction'?':'+n.created:''),kind,actor:n.actor,handle:n.handle,post:n.post||null,story:n.story||null,created:n.created,...(reaction?{reaction}: {})});}}
 const followRows=await pushRows(db,'SELECT f.actor,f.created,p.handle FROM follow_requests f JOIN profiles p ON p.id=f.actor WHERE f.target=? AND f.created>? ORDER BY f.created DESC LIMIT 5',id,since);
 for(const f of followRows)if(await pushEventVisible(db,{target:id,actor:f.actor,source:'follow',ref:f.actor},terms,t))items.push({id:'follow:'+f.actor+':'+f.created,kind:'follow-request',actor:f.actor,handle:f.handle,created:f.created});
 if(await pushDmGate(db)&&profile.dm_enabled){
  const messages=await pushRows(db,'SELECT m.id,m.author,m.created,m.gif_id,p.handle FROM direct_messages m JOIN profiles p ON p.id=m.author WHERE m.recipient=? AND NOT m.seen AND m.hidden=0 AND m.expires>? AND m.created>? ORDER BY m.created DESC LIMIT 8',id,t,since);
  for(const m of messages)if(await pushEventVisible(db,{target:id,actor:m.author,source:'message',ref:m.id},terms,t))items.push({id:'message:'+m.id,kind:'message',actor:m.author,handle:m.handle,created:m.created,mediaKind:pushMediaKind(m.gif_id)});
  const groups=await pushRows(db,'SELECT m.id,m.author,m.created,m.group_id,m.gif_id,p.handle FROM chat_group_messages m JOIN profiles p ON p.id=m.author JOIN chat_group_members u ON u.group_id=m.group_id WHERE u.profile_id=? AND u.accepted_at IS NOT NULL AND m.author<>? AND m.hidden=0 AND m.expires>? AND m.created>? AND m.created>u.last_read ORDER BY m.created DESC LIMIT 8',id,id,t,since);
  for(const m of groups)if(await pushEventVisible(db,{target:id,actor:m.author,source:'group-message',ref:m.id},terms,t))items.push({id:'group-message:'+m.id,kind:'group-message',actor:m.author,handle:m.handle,group:m.group_id,created:m.created,mediaKind:pushMediaKind(m.gif_id)});
  const dmReactions=await pushRows(db,'SELECT r.message,r.actor,r.emoji,r.created,p.handle FROM dm_reactions r JOIN direct_messages m ON m.id=r.message JOIN profiles p ON p.id=r.actor WHERE m.author=? AND r.actor<>? AND r.created>? ORDER BY r.created DESC LIMIT 8',id,id,since);
  for(const r of dmReactions)if(pushReactionEmoji(r.emoji)&&await pushEventVisible(db,{target:id,actor:r.actor,source:'dm-reaction',ref:r.message,created:r.created},terms,t))items.push({id:'dm-reaction:'+r.message+':'+r.actor+':'+r.created,kind:'dm-reaction',actor:r.actor,handle:r.handle,reaction:r.emoji,created:r.created});
  const groupReactions=await pushRows(db,'SELECT r.message,r.actor,r.emoji,r.created,m.group_id,p.handle FROM chat_group_reactions r JOIN chat_group_messages m ON m.id=r.message JOIN profiles p ON p.id=r.actor WHERE m.author=? AND r.actor<>? AND r.created>? ORDER BY r.created DESC LIMIT 8',id,id,since);
  for(const r of groupReactions)if(pushReactionEmoji(r.emoji)&&await pushEventVisible(db,{target:id,actor:r.actor,source:'group-reaction',ref:r.message,created:r.created},terms,t))items.push({id:'group-reaction:'+r.message+':'+r.actor+':'+r.created,kind:'group-reaction',actor:r.actor,handle:r.handle,reaction:r.emoji,group:r.group_id,created:r.created});
 }
 return {enabled,items:items.sort((a,b)=>Number(b.created)-Number(a.created)).slice(0,12)};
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
    if(event.created<t-120000||!await pushEventVisible(db,event,terms,t,env))continue;
  const devices=await pushRows(db,`SELECT id,profile_id,subscription_cipher,show_types,message_previews,preview_choice_at,interaction_preview_at FROM push_devices WHERE profile_id=? AND (expires IS NULL OR expires>?) AND consent_at<=? AND consent_version IN (?,?) AND ?=ANY(categories) AND (?<>'test' OR id=?) AND last_sent<=? AND (day_start<=? OR day_count<120) FOR UPDATE SKIP LOCKED`,event.target,t,event.created,PUSH_CONSENT_LEGACY,PUSH_CONSENT,event.category,event.source,event.ref,t-10000,t-PUSH_DAY);
  if(!devices.length)continue;
  const counts=await pushCounts(db,event.target,terms,t);
  const route=event.source==='teen-renewal'?'moderation':['message','dm-reaction','group-message','group-reaction'].includes(event.source)?'messages':event.source==='follow'?'connections':'activity';
  const noticeKind=event.source==='notice'?(await pushFirst(db,'SELECT kind FROM notices WHERE id=?',event.ref))?.kind:null;
  const kind=pushType(event.source,noticeKind);
  for(const device of devices){
   try{
    const subscription=await pushDecrypt(env,device.id,device.subscription_cipher);
    if(!pushEndpoint(subscription.endpoint))continue;
    await pushRun(db,'UPDATE push_devices SET last_sent=?,day_count=CASE WHEN day_start<=? THEN 1 ELSE day_count+1 END,day_start=CASE WHEN day_start<=? THEN ? ELSE day_start END WHERE id=?',t,t-PUSH_DAY,t-PUSH_DAY,t,device.id);
    // Do not retrieve, cache or persist private text while claiming queued events. Only a strictly
    // post-consent message reference may be used for a just-before-delivery preview.
    const messageEvent=['message','group-message'].includes(event.source),reactionEvent=kind==='reaction'&&device.interaction_preview_at!=null&&Number(device.interaction_preview_at)<Number(event.created);
    const previewEvent=device.message_previews&&device.preview_choice_at!=null&&Number(device.preview_choice_at)<Number(event.created)&&(messageEvent||reactionEvent)?{target:event.target,actor:event.actor,source:event.source,ref:event.ref,created:Number(event.created),category:event.category}:null;
    const receiptEvent=event.source==='message'?{target:event.target,actor:event.actor,source:event.source,ref:event.ref,created:Number(event.created),category:event.category}:null;
    out.push({id:device.id,profileId:device.profile_id,subscription,...(event.source==='teen-renewal'?{renewalEvent:true,renewalClaimedAt:t}:{}),...(previewEvent?{previewEvent}:{}),...(receiptEvent?{receiptEvent}:{}),payload:{v:1,route,badge:counts.total,...(event.source==='test'?{test:true}:{}),...((device.show_types||event.source==='teen-renewal')&&kind?{kind}: {})}});
   }catch{/* Corrupt registration is never sent. */}
  }
 }
 return out;
}

// Preview body is an ephemeral, bounded plaintext snippet, read only immediately before
// encryption. No asset reference, raw URLs, control characters or obvious access tokens.
export function pushPreviewText(raw){
 if(typeof raw!=='string')return '';
 let text=raw.replace(/[\p{Cc}\p{Cf}]/gu,' ')
  .replace(/(?:[a-z][a-z0-9+.-]*:\/\/|(?:www\.|mailto:|data:|blob:|file:|javascript:)|\/media\/)[^\s]+/gi,'[link hidden]')
  .replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+/gi,'[contact hidden]')
  .replace(/\b(?:[a-z0-9-]+\.)+[a-z]{2,63}(?:[/?#][^\s]*)?/gi,'[link hidden]')
  .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:[/?#][^\s]*)?/g,'[link hidden]')
  .replace(/\b(?:avatars|banners|posts|stories|reels|art|scrapbooks)\/[a-z0-9_-]+/gi,'[media hidden]')
  .replace(/\b(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-z0-9_-]{24,})\b/gi,'[hidden]')
  .replace(/\s+/g,' ').trim();
 const points=Array.from(text);return points.length>100?points.slice(0,99).join('')+'…':text;
}
export async function pushPrepareForDelivery(item,env,terms){
 if(item.renewalEvent){const db=env.DB,t=Date.now();if(!await pushGate(db,env)||(await renewalOwner(db,env,terms))?.id!==item.profileId||!await renewalPending(db)||!await pushFirst(db,"SELECT 1 FROM push_devices WHERE id=? AND profile_id=? AND 'renewals'=ANY(categories) AND (expires IS NULL OR expires>?) AND endpoint_hash=?",item.id,item.profileId,t,await pushDigest(item.subscription.endpoint)))return null;return item;}
 const event=item.previewEvent||item.receiptEvent;if(!event)return item;
 const db=env.DB,t=Date.now();
 if(!await pushGate(db,env)||event.created<t-120000||!await pushEventVisible(db,event,terms,t))return null;
 const device=await pushFirst(db,"SELECT endpoint_hash,show_types,message_previews,preview_choice_at,interaction_preview_at FROM push_devices WHERE id=? AND profile_id=? AND (expires IS NULL OR expires>?) AND consent_at<=? AND consent_version IN (?,?) AND ?=ANY(categories)",item.id,item.profileId,t,event.created,PUSH_CONSENT_LEGACY,PUSH_CONSENT,event.category);
 if(!device||device.endpoint_hash!==await pushDigest(item.subscription.endpoint))return null;
 const {previewEvent,receiptEvent,...safeItem}=item,payload={...item.payload};
 // A notification can confirm ONLY the message version it represents. No raw
 // IDs, endpoints or text are added; the encrypted capability is opaque to the worker.
 if(receiptEvent&&await pushFirst(db,'SELECT 1 FROM direct_messages WHERE id=? AND author=? AND recipient=? AND created=? AND revision=1 AND edited_at IS NULL AND NOT delivered AND NOT seen AND hidden=0 AND expires>?',event.ref,event.actor,event.target,event.created,t)){
  payload.deliveryReceipt=await pushEncrypt(env,'jourstory:dm-receipt:v1',{v:1,device:item.id,endpointHash:device.endpoint_hash,recipient:event.target,author:event.actor,message:event.ref,revision:1,created:event.created,expires:t+5*60000});
 }
 if(!device.show_types)delete payload.kind;
 if(!previewEvent||!device.message_previews||device.preview_choice_at==null||Number(device.preview_choice_at)>=event.created)return {...safeItem,payload};
 // Revalidated device is explicitly opted in before this message was sent; edited messages
 // get no text preview, and group membership/block/hidden/read boundaries must still hold.
 const isReaction=event.category==='reactions';
 const m=isReaction?await pushReactionDetail(db,event):event.source==='message'?await pushFirst(db,`SELECT m.body,m.gif_id,p.handle,m.is_post_share,EXISTS(SELECT 1 FROM voice_notes v WHERE v.message=m.id) AS is_voice FROM direct_messages m JOIN profiles p ON p.id=m.author
  WHERE m.id=? AND m.author=? AND m.recipient=? AND m.created=? AND m.expires>? AND NOT m.seen AND m.hidden=0 AND m.revision=1 AND m.edited_at IS NULL`,event.ref,event.actor,event.target,event.created,t):
 event.source==='group-message'?await pushFirst(db,`SELECT m.body,m.gif_id,p.handle FROM chat_group_messages m JOIN profiles p ON p.id=m.author JOIN chat_group_members u ON u.group_id=m.group_id JOIN chat_groups g ON g.id=m.group_id
  WHERE m.id=? AND m.author=? AND m.created=? AND m.expires>? AND m.hidden=0 AND u.profile_id=? AND u.accepted_at IS NOT NULL AND m.created>u.last_read AND g.opened IS NOT NULL AND g.closed_at IS NULL AND group_roster_eligible(g.id)`,event.ref,event.actor,event.created,t,event.target):null;
 if(!m||!(/^[a-z0-9_]{3,24}$/.test(m.handle)))return {...safeItem,payload};
 // Verify again after the content read, then return only the bounded snippet to the
 // immediate encryption call. Already delivered/in-flight pushes cannot be recalled.
 const finalNow=Date.now();
 if(!await pushGate(db,env)||!await pushEventVisible(db,event,terms,finalNow))return null;
 const latest=await pushFirst(db,"SELECT endpoint_hash,show_types,message_previews,preview_choice_at,interaction_preview_at FROM push_devices WHERE id=? AND profile_id=? AND (expires IS NULL OR expires>?) AND consent_at<=? AND consent_version IN (?,?) AND ?=ANY(categories)",item.id,item.profileId,finalNow,event.created,PUSH_CONSENT_LEGACY,PUSH_CONSENT,event.category);
 if(!latest||latest.endpoint_hash!==device.endpoint_hash)return null;
 if(!latest.show_types)delete payload.kind;
 if(!latest.message_previews||latest.preview_choice_at==null||Number(latest.preview_choice_at)>=event.created)return {...safeItem,payload};
 if(event.source==='message'&&!await pushFirst(db,'SELECT 1 FROM direct_messages WHERE id=? AND revision=1 AND edited_at IS NULL',event.ref))return {...safeItem,payload};
 if(isReaction){
  if(latest.interaction_preview_at==null||Number(latest.interaction_preview_at)>=event.created)return {...safeItem,payload};
  const again=await pushReactionDetail(db,event),emoji=pushReactionEmoji(again?.emoji);
  if(!emoji||again.handle!==m.handle)return {...safeItem,payload};
  payload.kind=event.source==='notice'?'comment-reaction':event.source;
  payload.preview={handle:m.handle,text:''};payload.reactionEmoji=emoji;
 }else{
  payload.kind=pushType(event.source,null);
  if(m.is_post_share){
   const original=await pushFirst(db,`SELECT EXISTS(SELECT 1 FROM reels r WHERE r.post=m.shared_post_id) AS reel FROM direct_messages m WHERE m.id=? AND m.shared_post_id IS NOT NULL AND post_visible(m.author,m.shared_post_id) AND post_visible(m.recipient,m.shared_post_id)`,event.ref);
   payload.preview={handle:m.handle,text:original?.reel?'Shared a Reel':original?'Shared a post':'Shared content'};
  }else payload.preview={handle:m.handle,text:m.is_voice?'Voice note':pushPreviewText(m.body)};
  const mediaKind=pushMediaKind(m.gif_id);if(mediaKind)payload.mediaKind=mediaKind;
 }
 return {...safeItem,payload};
}
// Only a service-worker payload holder can acknowledge this exact receipt. The
// capability is encrypted/authenticated with domain-separated AAD, expires quickly,
// and cannot read messages, authorize an account, send a message or mark one Seen.
export async function pushAcknowledgeDmReceipt(env,token,terms,{lockPair,signal}){
 const invalid=()=>pushError('Invalid or expired delivery receipt.',400);
 if(!pushReady(env)||typeof token!=='string'||token.length>1200||!(/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{40,1180}$/).test(token))return invalid();
 let r;try{r=await pushDecrypt(env,'jourstory:dm-receipt:v1',token)}catch{return invalid()}
 const t=Date.now();if(r?.v!==1||!pushId(r.device)||!pushId(r.recipient)||!pushId(r.author)||!pushId(r.message)||r.author===r.recipient||!(/^[a-f0-9]{64}$/).test(r.endpointHash)||r.revision!==1||!Number.isSafeInteger(r.created)||!Number.isSafeInteger(r.expires)||r.expires<=t||r.expires>t+5*60000||r.created>t)return invalid();
 const db=env.DB;
 await lockPair(db,r.recipient,r.author);
 if(!await pushGate(db,env)||!await pushDmGate(db))return pushJson({ok:true});
 const device=await pushFirst(db,`SELECT 1 FROM push_devices WHERE id=? AND profile_id=? AND endpoint_hash=? AND consent_at<=? AND consent_version IN (?,?) AND 'messages'=ANY(categories) AND (expires IS NULL OR expires>?) FOR UPDATE`,r.device,r.recipient,r.endpointHash,r.created,PUSH_CONSENT_LEGACY,PUSH_CONSENT,t);
 if(!device)return pushJson({ok:true});
 const marked=await pushRun(db,`UPDATE direct_messages m SET delivered=true FROM profiles p,profiles a
  WHERE m.id=? AND m.author=? AND m.recipient=? AND m.created=? AND m.revision=? AND m.edited_at IS NULL AND NOT m.delivered AND m.hidden=0 AND m.expires>?
   AND p.id=m.recipient AND a.id=m.author AND p.dm_enabled AND a.dm_enabled AND p.age_confirmed=1 AND a.age_confirmed=1 AND p.accepted_version=? AND a.accepted_version=? AND approved_viewer(p.id,a.id) AND approved_viewer(a.id,p.id)`,r.message,r.author,r.recipient,r.created,r.revision,t,terms,terms);
 if(marked.meta?.changes)await signal(db,env,r.author);
 return pushJson({ok:true});
}
// Transport response is deliberately limited to status and known error codes.
export async function pushSendOne(item,env,generate,fetcher=fetch){
 let details;
 try{details=generate(item.subscription,JSON.stringify(item.payload),{
  vapidDetails:{subject:'mailto:jourhelp@icloud.com',publicKey:env.PUSH_PUBLIC_KEY,privateKey:env.PUSH_PRIVATE_KEY},TTL:item.renewalEvent?43200:60,urgency:'normal',contentEncoding:'aes128gcm'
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
