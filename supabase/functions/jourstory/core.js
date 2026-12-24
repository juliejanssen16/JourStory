import {shelvesRoute,shelvesFor,shelvesExport,shelvesCaptureReport,shelvesCleanup} from './profile-shelves.js';
import {protectedSafetyRoute} from './protected-safety.js';
import {queueRenewalReminder} from './protected-renewal.js';
import {protectedEnrollmentRoute,protectedInviteRoute,protectedManualReview} from './protected-enrollment.js';
import {birthdayOwn,birthdayFor,birthdayWithdraw,birthdayRoute} from './birthdays.js';
import {guestbookRoute,guestbookWithdraw,guestbookProfile,guestbookExport,guestbookCleanup,guestbookReportTarget,guestbookCaptureReport,guestbookModerate,guestbookRestore} from './guestbook.js';
import {voiceAvailable,voiceControl,voicePrepare,voiceAttach,voiceMeta,voiceHas,voiceCaptureReport,voiceCleanup,voiceExport,voiceMedia} from './voice-notes.js';
import {collabRoute,collabExport,collabCleanup} from './collab-posts.js';
import {verifiedRoute,verifiedOwner,verifiedCleanup} from './verified-badges.js';
import {waitlistPublicState,waitlistRequest,waitlistOwnerRoute,waitlistCleanup,waitlistComplete} from './access-waitlist.js';
import {inviteLinkRoute,inviteLinkCleanup,inviteLinkExport} from './invite-links.js';
import {syncMentions,mentionMaps,attachMentions,mentionSuggestions} from './mentions.js';
import {bellFor,bellNotify,bellRoute,bellExport} from './profile-bells.js';
import {presenceOwn,presenceRoute,presenceStop,presenceCleanup} from './online-presence.js';
import {letterRoute,letterCleanup,letterExport,letterEraseAll,letterReportTarget} from './open-when-letters.js';
import {plansRoute,plansCleanup,plansExport,plansReportTarget} from './jourplans.js';
import {scrapbookRoute,scrapbookMedia,scrapbookExport,scrapbookCleanup,scrapbookReportTarget,scrapbookCaptureReport} from './scrapbooks.js';
import {artBytes,artLimits,artMarker,artToken,artReady,artShareable,artVisible,artCaptureReport,artOwnExport} from './custom-art.js';
import {reelBytes,reelLimits} from './reels.js';
import {groupChatRoute,groupCleanup,groupExport,groupEraseAll,groupReportTarget,groupInbox} from './group-chats.js';
import {postRevisionMatches,lockPostEdit,pendingPostReview,postEditsCleanup,postEditExport,updatePostText,postEditReviewsRoute} from './post-edits.js';
import {pushReady,pushRoute,pushWithdraw,pushCleanup,pushExport,pushAcknowledgeDmReceipt} from './push.js';
import {spotifyPilot,spotifyRoute,spotifyDisconnect,spotifyCleanup,spotifyExport} from './spotify.js';
const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin','x-robots-tag':'noindex, nofollow'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,'content-type':'application/json; charset=utf-8'}});
const err=(message,status=400)=>json({error:message},status);
const now=()=>Date.now(), uid=()=>crypto.randomUUID();
const colors=['rose','lavender','peach','sage','blue','plum'];
const commentEmojis=['❤️','👍','🥰','😊','😂','😮','😢'];
const gifIds=new Set(['heart','hug','hello','good-morning','good-night','thank-you','proud','you-got-this','yay','laugh','wow','sad','thinking','sleepy','coffee','flowers','rainbow','sparkle','okay','celebrate']);
const validGif=id=>id===undefined||id===null||(typeof id==='string'&&gifIds.has(id));
const validSharedGif=async(db,env,id,value)=>validGif(value)||await artShareable(db,env,id,value);
const TERMS_VERSION='2026-12-22-safety-5';
const DAY=86400000;
const RECEIPT_VERSION='2026-12-23-views-1';
const receiptEnabled=p=>!!p?.receipt_consent_at&&p.receipt_consent_version===RECEIPT_VERSION;
async function codeDigest(value){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')}
const accepted=p=>!!p&&p.age_confirmed===1&&p.accepted_version===TERMS_VERSION;
const first=(db,s,...a)=>db.prepare(s).bind(...a).first();
const rows=async(db,s,...a)=>(await db.prepare(s).bind(...a).all()).results||[];
const run=(db,s,...a)=>db.prepare(s).bind(...a).run();
const gradientArray=raw=>typeof raw==='string'&&/^#[a-f0-9]{6},#[a-f0-9]{6}(,#[a-f0-9]{6})?$/.test(raw)?raw.split(','):[];
const publicProfile=p=>p&&({id:p.id,handle:p.handle,display_name:p.display_name,bio:p.bio,color:p.color,created:p.created,sensitive_profile:!!p.sensitive_profile,youtube_share_enabled:!!p.youtube_share_enabled,has_avatar:!!p.avatar_key,discoverable:!!p.discoverable,gradient:gradientArray(p.profile_gradient),has_banner:!!p.banner_key,banner_alt:p.banner_alt||'',banner_gif:p.banner_gif||null,receipt_opt_in:receiptEnabled(p),onlinePresence:presenceOwn(p),app_theme:p.app_theme||null,verified:!!p.verified});
const safeText=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim():null;
const sharingReviewed=d=>d.privacyReviewed===true;
const sharingError=()=>err('Check the privacy reminder before sharing. Do not include sensitive information or other people’s private details.');
const validId=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const statusEmojis=new Set(['','♡','💗','💕','✨','🌷','🌸','🌻','☀️','🌙','⭐','☁️','🌈','☕','🎧','📚','🎮','🎨','🐻','🐱','😊','🫶']);
const statusDurations={'1h':3600000,'8h':8*3600000,'24h':DAY,'until':null};
const statusSafeText=value=>typeof value==='string'&&value.trim().length<=80&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)?value.trim():null;
// Only direct profile access returns a bubble. Never add it to Discover/feed,
// activity, public-profile metadata, or push notifications.
async function statusFor(db,env,viewer,target,revision=false,reveal=null){
 if(env.JOURSTORY_COMMUNITY_PAUSED||!await discoveryOpen(db))return null;
 const row=await first(db,`SELECT s.id,s.profile_id,s.body,s.emoji,s.expires,s.sensitive AS individually_sensitive,(s.sensitive OR p.sensitive_profile) AS sensitive FROM profile_statuses s JOIN profiles p ON p.id=s.profile_id
  WHERE ${revision?'s.id':'s.profile_id'}=? AND s.hidden=0 AND (s.expires IS NULL OR s.expires>?)
  AND p.age_confirmed=1 AND p.accepted_version=?
  AND approved_viewer(?,s.profile_id) AND member_visible(s.profile_id,?)`,target,now(),TERMS_VERSION,viewer,viewer);
 if(!row)return null;
 const covered=!!row.sensitive&&viewer!==row.profile_id&&!revision&&reveal!==row.id;
 return {id:row.id,profile_id:row.profile_id,body:covered?'':row.body,emoji:covered?'':row.emoji,expires:row.expires==null?null:Number(row.expires),...(row.sensitive?{sensitive:true,sensitiveRevealed:!covered,individually_sensitive:!!row.individually_sensitive}:{})};
}
async function statusOwnExport(db,id){
 return await first(db,'SELECT id,body,emoji,created,expires,hidden,sensitive FROM profile_statuses WHERE profile_id=? AND (expires IS NULL OR expires>?)',id,now())||null;
}

const allowed=(alias='p')=>`post_visible(?,${alias}.id)`;
async function limited(db,actor,kind,cap,period=3600000){
 const bucket=Math.floor(now()/period)*period;
 const result=await first(db,`INSERT INTO interaction_limits(actor,kind,bucket,hits) VALUES(?,?,?,1)
 ON CONFLICT(actor,kind,bucket) DO UPDATE SET hits=interaction_limits.hits+1 WHERE interaction_limits.hits<? RETURNING hits`,actor,kind,bucket,cap);
 return !result;
}
async function lockPair(db,a,b){await first(db,'SELECT pg_advisory_xact_lock(hashtextextended(least(?,?) || \':\' || greatest(?,?),0))',a,b,a,b);}
async function connectionState(db,viewer,target){
 const r=await first(db,'SELECT approved_viewer(?,?) AS approved, EXISTS(SELECT 1 FROM follow_requests WHERE actor=? AND target=? AND created>?) AS requested',viewer,target,viewer,target,now()-30*DAY);
 return {approved:!!r?.approved,requested:!!r?.requested};
}
async function discoveryOpen(db){
 const c=await first(db,'SELECT mode,instant_operated,community_paused FROM signup_control WHERE slot=1');
 return !!c&&!c.instant_operated&&!c.community_paused&&c.mode!=='public';
}
// Circle lists are visible only to their owner. An explicit client preview of
// the exact eligible recipients must still match when sharing.
async function circleLock(db,owner){await first(db,"SELECT pg_advisory_xact_lock(hashtextextended('jourcircles:'||?,0))",owner);}
async function eligibleFollowers(db,id){
 return rows(db,'SELECT p.id,p.handle FROM following f JOIN profiles p ON p.id=f.actor WHERE f.target=? AND member_visible(?,p.id) AND p.age_confirmed=1 AND p.accepted_version=? ORDER BY p.handle',id,id,TERMS_VERSION);
}
async function ownCircles(db,id,{includeUnavailable=false}={}){
 const circles=await rows(db,'SELECT id,name,created,updated FROM circles WHERE owner=? ORDER BY lower(name),id',id);
 const members=await rows(db,'SELECT m.circle,p.id'+(includeUnavailable?'':',p.handle')+' FROM circle_members m JOIN profiles p ON p.id=m.recipient WHERE m.owner=?'+(includeUnavailable?'':' AND member_visible(?,p.id) AND p.age_confirmed=1 AND p.accepted_version=?')+(includeUnavailable?' ORDER BY p.id':' ORDER BY p.handle'),...(includeUnavailable?[id]:[id,id,TERMS_VERSION]));
 return circles.map(c=>({...c,members:members.filter(m=>m.circle===c.id).map(({id,handle})=>includeUnavailable?{id}:{id,handle})}));
}
const validRecipients=(recipients,id)=>Array.isArray(recipients)&&recipients.length<=99&&recipients.every(x=>validId(x)&&x!==id)&&new Set(recipients).size===recipients.length;
async function reviewRecipients(db,id,recipients){
 for(const recipient of [...recipients].sort()){
  await lockPair(db,id,recipient);
  if(!await first(db,'SELECT 1 WHERE approved_viewer(?,?) AND member_visible(?,?) AND EXISTS(SELECT 1 FROM profiles p WHERE p.id=? AND p.age_confirmed=1 AND p.accepted_version=?)',recipient,id,id,recipient,recipient,TERMS_VERSION))return false;
 }
 return true;
}
async function validateCircleShare(db,id,circleId,recipients){
 if(!validId(circleId))return false;
 await circleLock(db,id);
 const circle=(await ownCircles(db,id)).find(c=>c.id===circleId);
 if(!circle||!circle.members.length||circle.members.length!==recipients.length)return false;
 const ids=new Set(circle.members.map(m=>m.id));
 return recipients.every(r=>ids.has(r));
}
async function discoverableTo(db,viewer,target){
 return !!await first(db,'SELECT 1 WHERE member_visible(?,?) AND EXISTS(SELECT 1 FROM profiles WHERE id=? AND discoverable AND age_confirmed=1 AND accepted_version=?)',viewer,target,target,TERMS_VERSION)&&await discoveryOpen(db);
}
// The single-profile route checks access itself; list routes can supply the
// identical SQL-derived flags in one bounded query instead of an N+1 loop.
function profileWithVisibility(viewer,p,approved,requested,discovery,reveal=false){
 if(p.sensitive_profile&&p.id!==viewer&&!reveal)return {id:p.id,handle:p.handle,display_name:p.handle,bio:'',color:'rose',has_avatar:false,following:!!approved,requested:!!requested,private:!approved,discoverable:!!discovery,gradient:[],has_banner:false,banner_alt:'',banner_gif:null,verified:false,sensitive_profile:true,sensitiveRevealed:false};

 if(!approved)return {id:p.id,handle:p.handle,display_name:discovery?p.display_name:p.handle,bio:discovery?p.bio:'',color:discovery?p.color:'rose',has_avatar:discovery&&!!p.has_avatar,following:false,requested,private:true,discoverable:discovery,gradient:discovery?gradientArray(p.profile_gradient):[],has_banner:false,banner_alt:'',banner_gif:null,verified:discovery&&!!p.verified,...(p.sensitive_profile?{sensitive_profile:true,sensitiveRevealed:reveal}: {})};
 const {profile_gradient,...data}=p;return {...data,gradient:gradientArray(profile_gradient),following:viewer!==p.id,requested:false,private:false,discoverable:discovery};
}
async function profileFor(db,viewer,p,reveal=false){
 const {approved,requested}=await connectionState(db,viewer,p.id);
 return profileWithVisibility(viewer,p,approved,requested,await discoverableTo(db,viewer,p.id),reveal);
}
const REL_VERSION='2026-12-23-relationship-1';
const relLabels={partner:['partner'],fiance:['fiance','fiancee'],spouse:['husband','wife','spouse']};
const relStatuses=['hidden','single','relationship','engaged','married'];
const relKindStatus={partner:'relationship',fiance:'engaged',spouse:'married'};
async function relationshipGate(db,env){
 const g=await first(db,'SELECT r.enabled,r.reviewed_at,r.review_version,c.mode,c.instant_operated,c.community_paused FROM relationship_control r CROSS JOIN signup_control c WHERE r.slot=1 AND c.slot=1');
 return !!g?.enabled&&!!g.reviewed_at&&g.review_version===REL_VERSION&&g.mode!=='public'&&!g.instant_operated&&!g.community_paused&&!env.JOURSTORY_COMMUNITY_PAUSED;
}
async function relationLock(db){await first(db,'SELECT pg_advisory_xact_lock(4921290003)')}
async function relationshipPeer(db,a,b){
 return !!await first(db,'SELECT 1 WHERE approved_viewer(?,?) AND approved_viewer(?,?) AND EXISTS(SELECT 1 FROM profiles p JOIN relationship_preferences r ON r.profile_id=p.id WHERE p.id=? AND p.age_confirmed=1 AND p.accepted_version=? AND r.consent_version=?)',a,b,b,a,b,TERMS_VERSION,REL_VERSION);
}
async function ownRelationship(db,id){
 const pref=await first(db,'SELECT status,receive_requests,consent_version,consent_at FROM relationship_preferences WHERE profile_id=?',id);
 const link=await first(db,'SELECT id,requester,recipient,kind,requester_label,proposed_recipient_label,recipient_label,created,expires,accepted_at,request_consent_version,accept_consent_version FROM relationship_links WHERE (requester=? OR recipient=?) AND (accepted_at IS NOT NULL OR expires>?)',id,id,now());
 return {preference:pref||null,link:link||null};
}
async function relationshipFor(db,env,viewer,target){
 if(!await relationshipGate(db,env)||!await first(db,'SELECT 1 WHERE approved_viewer(?,?) AND EXISTS(SELECT 1 FROM profiles p WHERE p.id=? AND p.age_confirmed=1 AND p.accepted_version=?)',viewer,target,target,TERMS_VERSION))return null;
 const {preference,link}=await ownRelationship(db,target);if(!preference||preference.consent_version!==REL_VERSION)return null;
 const ownStatus=preference.status==='hidden'?null:preference.status;
 if(link?.accepted_at&&link.request_consent_version===REL_VERSION&&link.accept_consent_version===REL_VERSION){
  const peer=link.requester===target?link.recipient:link.requester;
  // The actual relationship is shown only to the pair and approved followers of BOTH.
  if(await relationshipPeer(db,target,peer)&&(viewer===target||viewer===peer||!!await first(db,'SELECT 1 WHERE approved_viewer(?,?)',viewer,peer))){
   const p=await first(db,'SELECT id,handle,display_name FROM profiles WHERE id=?',peer);
   if(p)return {status:relKindStatus[link.kind],partner:p,label:link.requester===target?link.requester_label:link.recipient_label};
  }
  return null;
 }
 return ownStatus?{status:ownStatus,partner:null}:null;
}
async function body(req,maxBytes=2600000){
 if(!req.headers.get('content-type')?.includes('application/json'))throw Object.assign(new Error('Use JSON.'),{status:415});
 if(Number(req.headers.get('content-length')||0)>maxBytes)throw Object.assign(new Error('Image or request is too large.'),{status:413});
 const reader=req.body?.getReader(),decoder=new TextDecoder();let raw='',size=0;
 if(reader){try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw Object.assign(new Error('Image or request is too large.'),{status:413});}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}}
 try{const data=JSON.parse(raw);if(!data||typeof data!=='object'||Array.isArray(data))throw new Error();return data}catch{throw Object.assign(new Error('Invalid request.'),{status:400})}
}
function isTrustedWrite(req,env){return req.headers.get('x-jourstory')==='1'&&env.ALLOWED_ORIGINS.includes(req.headers.get('origin')||'')}
async function canSee(db,me,id){
 return first(db,`SELECT p.* FROM posts p WHERE p.id=? AND p.hidden=0 AND ${allowed()}`,id,me);
}
async function unavailable(db,a,b){
 return !!await first(db,'SELECT 1 AS blocked FROM blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?) UNION ALL SELECT 1 FROM member_suspensions WHERE profile_id=? UNION ALL SELECT 1 FROM profiles WHERE id=? AND privacy_paused_at IS NOT NULL LIMIT 1',a,b,b,a,b,b);
}
function parsePoll(d,kind){
 if(d==null)return null;
 if(typeof d!=='object'||Array.isArray(d))throw new Error('Invalid poll.');
 const question=safeText(d.question,160),options=Array.isArray(d.options)?d.options.map(x=>safeText(x,90)):[];
 if(!question||options.length<2||options.length>5||options.some(x=>!x)||new Set(options.map(x=>x.toLocaleLowerCase())).size!==options.length||!['private','visible'].includes(d.visibility))throw new Error('Choose a question, 2–5 different options, and who can see votes.');
 const hours=kind==='story'?24:(d.hours??720);
 if(![24,72,168,720].includes(hours))throw new Error('Choose a poll duration of 1, 3, 7 or 30 days.');
 return {question,options,visibility:d.visibility,hours};
}
async function createPoll(db,kind,target,owner,d,created){
 if(!d)return; const closes=created+d.hours*3600000;
 await run(db,'INSERT INTO polls(id,post,story,owner,question,visibility,created,closes,purge_at) VALUES(?,?,?,?,?,?,?,?,?)',target,kind==='post'?target:null,kind==='story'?target:null,owner,d.question,d.visibility,created,closes,kind==='story'?closes:closes+30*DAY);
 for(const [i,label] of d.options.entries())await run(db,'INSERT INTO poll_options(poll,position,label) VALUES(?,?,?)',target,i+1,label);
}
async function pollCards(db,viewer,items,kind){
 if(!items.length)return items;
 const ids=items.map(x=>x.id),binds=ids.map(()=>'?').join(',');
 const list=await rows(db,`SELECT p.id,p.owner,p.question,p.visibility,p.closes,p.purge_at,p.has_voted,o.position,o.label,COUNT(v.voter) AS votes,COALESCE(bool_or(v.voter=?),false) AS selected FROM polls p JOIN poll_options o ON o.poll=p.id LEFT JOIN poll_votes v ON v.poll=o.poll AND v.position=o.position AND p.purge_at>? AND poll_visible(v.voter,p.id) AND member_visible(?,v.voter) WHERE p.${kind==='story'?'story':'post'} IN (${binds}) AND poll_visible(?,p.id) GROUP BY p.id,p.owner,p.question,p.visibility,p.closes,p.purge_at,p.has_voted,o.position,o.label ORDER BY p.id,o.position`,viewer,now(),viewer,...ids,viewer);
 const mapped=new Map();for(const r of list){let item=mapped.get(r.id);if(!item){item={id:r.id,question:r.question,visibility:r.visibility,closes:Number(r.closes),closed:Number(r.closes)<=now(),resultsExpired:Number(r.purge_at)<=now(),canVote:r.owner!==viewer&&Number(r.closes)>now(),textLocked:!!r.has_voted,options:[]};mapped.set(r.id,item)}item.options.push({position:r.position,label:r.label,votes:item.resultsExpired?null:Number(r.votes||0),selected:!!r.selected});}
 for(const item of mapped.values())item.total=item.resultsExpired?null:item.options.reduce((n,x)=>n+x.votes,0);
 return items.map(x=>({...x,poll:mapped.get(x.id)||null}));
}
async function pollExport(db,id){
 return {authored:await rows(db,`SELECT p.id,p.post,p.story,p.question,p.visibility,p.created,p.closes,p.purge_at,ARRAY(SELECT o.label FROM poll_options o WHERE o.poll=p.id ORDER BY o.position) AS options FROM polls p WHERE p.owner=? ORDER BY p.created DESC`,id),votes:await rows(db,'SELECT v.poll,p.post,p.story,v.position,v.voted_at,p.visibility FROM poll_votes v JOIN polls p ON p.id=v.poll WHERE v.voter=? AND p.purge_at>? ORDER BY v.voted_at DESC',id,now())};
}
async function pollReportEvidence(db,report,id){
 const p=await first(db,'SELECT question FROM polls WHERE id=?',id);if(!p)return;
 const options=await rows(db,'SELECT label FROM poll_options WHERE poll=? ORDER BY position',id);
 await run(db,'INSERT INTO poll_report_evidence(report,content,expires) VALUES(?,?,?)',report,'Poll: '+p.question+'\nOptions: '+options.map(o=>o.label).join(' | '),now()+30*DAY);
}
async function pollModerationRows(db,reports){if(!reports.length)return reports;const ids=reports.map(x=>x.id),evidence=await rows(db,'SELECT report,content FROM poll_report_evidence WHERE report IN ('+ids.map(()=>'?').join(',')+') AND expires>?',...ids,now());const byId=new Map(evidence.map(x=>[x.report,x.content]));return reports.map(r=>byId.has(r.id)?{...r,content:(r.content||'')+'\n'+byId.get(r.id)}:r);}
// Private, content-free invalidation; only members entitled to see the interaction
// receive a refresh hint. No post IDs, actor information or interaction values
// travel on the realtime channel. The authenticated endpoint supplies totals.
async function feedSignal(env,post,actor,comment=null){
 if(!env.FEED_SIGNAL)return;
 const db=env.DB;
 const viewers=await rows(db,`SELECT p.auth_id FROM profiles p JOIN signup_control g ON g.slot=1
 WHERE p.id<>? AND p.age_confirmed=1 AND p.accepted_version=g.policy_version
 AND member_visible(p.id,p.id) AND post_visible(p.id,?) AND post_comment_visible(p.id,?,?)
 AND (?::text IS NULL OR comment_thread_visible(p.id,?,(SELECT author FROM posts WHERE id=?))) LIMIT 100`,actor,post,actor,post,comment,comment,post);
 for(const v of viewers)env.FEED_SIGNAL(v.auth_id);
}
// Global Hype is separate from ordinary likes. Never disclose voter identities.
async function globalHypeRows(db,viewer,items){
 if(!items.length)return items;
 const ids=items.map(p=>p.id),marks=ids.map(()=>'?').join(',');
 const scores=await rows(db,`SELECT p.id,COALESCE(sum(v.vote),0) AS score,COALESCE(max(CASE WHEN v.actor=? THEN v.vote END),0) AS mine
 FROM posts p LEFT JOIN global_hype_votes v ON v.post=p.id AND v.revision=p.revision
 AND global_hype_visible(v.actor,p.id) AND member_visible(?,v.actor)
 WHERE p.id IN (${marks}) AND global_hype_visible(?,p.id) GROUP BY p.id`,viewer,viewer,...ids,viewer);
 const byId=new Map(scores.map(r=>[r.id,r]));
 return items.filter(p=>byId.has(p.id)).map(p=>({...p,hype:{score:Number(byId.get(p.id).score),mine:Number(byId.get(p.id).mine)}}));
}
async function feedInteractionRows(db,viewer,ids){
 if(!ids.length)return [];
 return rows(db,`SELECT p.id,p.revision,(p.sensitive OR EXISTS(SELECT 1 FROM profiles au WHERE au.id=p.author AND au.sensitive_profile)) AS sensitive,EXISTS(SELECT 1 FROM quote_reposts qr JOIN posts src ON src.id=qr.source JOIN profiles qu ON qu.id=src.author WHERE qr.post=p.id AND (src.sensitive OR qu.sensitive_profile)) AS quote_sensitive,collab_attribution(?,p.id) AS collaboration,
 (SELECT count(*) FROM likes l WHERE l.post=p.id AND post_comment_visible(?,l.actor,p.id)) AS likes,
 (SELECT count(*) FROM comments c WHERE c.post=p.id AND c.hidden=0 AND comment_thread_visible(?,c.id,p.author)) AS comments,
 EXISTS(SELECT 1 FROM likes l WHERE l.post=p.id AND l.actor=?) AS liked
 FROM posts p WHERE p.id IN (${ids.map(()=>'?').join(',')}) AND post_visible(?,p.id)`,viewer,viewer,viewer,viewer,...ids,viewer);
}
async function youtubeNow(db,viewer){
 const own=await first(db,'SELECT youtube_share_enabled FROM profiles WHERE id=? AND age_confirmed=1 AND accepted_version=?',viewer,TERMS_VERSION);
 if(!own?.youtube_share_enabled)return [];
 return rows(db,`SELECT a.video_id,a.title,a.expires,p.id,p.handle,
 CASE WHEN p.id=? THEN p.display_name ELSE p.handle END AS display_name
 FROM youtube_now a JOIN profiles p ON p.id=a.profile_id
 WHERE a.expires>? AND p.youtube_share_enabled AND p.age_confirmed=1 AND p.accepted_version=?
 AND EXISTS(SELECT 1 FROM profiles viewer WHERE viewer.id=? AND viewer.youtube_share_enabled AND viewer.age_confirmed=1 AND viewer.accepted_version=?)
 AND ((p.id=?) OR (NOT p.sensitive_profile AND member_visible(?,p.id) AND member_visible(p.id,?) AND approved_viewer(?,p.id) AND approved_viewer(p.id,?)))
 ORDER BY a.created DESC LIMIT 25`,viewer,now(),TERMS_VERSION,viewer,TERMS_VERSION,viewer,viewer,viewer,viewer,viewer);
}
async function postRows(db,me,where='',args=[],offset=0,repostContext=null,revealSensitive=false){
 const feedReposts=['reels','home'].includes(repostContext);
 const order=feedReposts?"GREATEST(p.created,COALESCE((SELECT max(q.created) FROM reel_reposts q WHERE q.post=p.id AND reel_repost_visible(?,q.actor,p.id)),0))":'p.created';
 const result=await rows(db,`SELECT p.id,p.author,p.body,(p.sensitive OR u.sensitive_profile) AS sensitive,u.sensitive_profile AS sensitive_profile,p.sensitive AS individually_sensitive,(SELECT jsonb_build_object('id',s.id,'revision',s.revision,'handle',v.handle,'sensitive',(v.sensitive_profile OR s.sensitive),'preview',CASE WHEN v.sensitive_profile OR s.sensitive THEN 'Sensitive original · open to reveal' ELSE left(s.body,280) END,'truncated',NOT(v.sensitive_profile OR s.sensitive) AND length(s.body)>280) FROM quote_reposts q JOIN posts s ON s.id=q.source JOIN profiles v ON v.id=s.author WHERE q.post=p.id AND q.source_revision=s.revision) AS quote,p.alt,p.created,p.audience,p.gif_id,p.revision,p.edited_at,collab_attribution(?,p.id) AS collaboration,EXISTS(SELECT 1 FROM post_edit_reviews er WHERE er.post=p.id AND er.actor=? AND er.expires>?) AS edit_review_pending,CASE WHEN p.author=? THEN (SELECT count(*) FROM post_view_receipts r JOIN profiles v ON v.id=r.viewer WHERE r.post=p.id AND r.viewed_at>? AND v.receipt_consent_at IS NOT NULL AND v.receipt_consent_version=? AND v.age_confirmed=1 AND v.accepted_version=(SELECT policy_version FROM signup_control WHERE slot=1) AND member_visible(p.author,r.viewer) AND post_visible(r.viewer,p.id)) ELSE NULL END AS view_count,CASE WHEN p.image_key IS NULL THEN 0 ELSE 1 END AS has_image, (SELECT seconds FROM reels WHERE post=p.id) AS reel_seconds, (SELECT repost_allowed FROM reels WHERE post=p.id) AS reel_repost_allowed,
   u.id AS user_id,u.handle,profile_verified(u.id) AS verified,
   CASE WHEN (approved_viewer(?,u.id) OR (u.discoverable AND u.age_confirmed=1 AND u.accepted_version=(SELECT policy_version FROM signup_control WHERE slot=1) AND EXISTS(SELECT 1 FROM signup_control WHERE slot=1 AND mode<>'public' AND NOT instant_operated AND NOT community_paused))) THEN u.display_name ELSE u.handle END AS display_name,
   CASE WHEN approved_viewer(?,u.id) THEN u.color ELSE 'rose' END AS color,
   (approved_viewer(?,u.id) AND u.avatar_key IS NOT NULL) AS has_avatar,
   (SELECT count(*) FROM likes l WHERE l.post=p.id AND post_comment_visible(?,l.actor,p.id)) AS likes,
   (SELECT count(*) FROM comments c WHERE c.post=p.id AND c.hidden=0 AND comment_thread_visible(?,c.id,p.author)) AS comments,
   EXISTS(SELECT 1 FROM likes l WHERE l.post=p.id AND l.actor=?) AS liked,
   EXISTS(SELECT 1 FROM bookmarks b WHERE b.post=p.id AND b.actor=?) AS saved
   FROM posts p JOIN profiles u ON u.id=p.author WHERE p.hidden=0 AND ${allowed()} ${where}
   ORDER BY ${order} DESC,p.id DESC LIMIT 25 OFFSET ?`,me,me,now(),me,now()-30*DAY,RECEIPT_VERSION,me,me,me,me,me,me,me,me,...args,...(feedReposts?[me]:[]),offset);
 const clipIds=result.filter(p=>p.reel_seconds).map(p=>p.id);
 if(clipIds.length){
  const marks=clipIds.map(()=>'?').join(',');
  const mine=await rows(db,`SELECT post FROM reel_reposts WHERE actor=? AND post IN (${marks})`,me,...clipIds);
  const ownSet=new Set(mine.map(r=>r.post));
  const attribution=repostContext?await rows(db,`SELECT DISTINCT ON (q.post) q.post,q.actor,u.handle,q.created,q.note FROM reel_reposts q JOIN profiles u ON u.id=q.actor WHERE q.post IN (${marks}) AND reel_repost_visible(?,q.actor,q.post) ${feedReposts?'':'AND q.actor=?'} ORDER BY q.post,q.created DESC,q.actor`,...clipIds,me,...(feedReposts?[]:[repostContext])):[];
  for(const p of result)if(p.reel_seconds){p.reposted=ownSet.has(p.id);let by=attribution.find(r=>r.post===p.id);p.repostedBy=by?{id:by.actor,handle:by.handle,created:by.created,note:by.note}:null;}
 }
 attachMentions(result,await mentionMaps(db,me,'post',result.map(p=>p.id)));
 const repostTags=await mentionMaps(db,me,'repost',result.filter(p=>p.repostedBy).map(p=>p.id));
 for(const p of result)if(p.repostedBy)p.repostedBy.mentions=repostTags.filter(m=>m.ref===p.id&&m.actor===p.repostedBy.id).map(({id,handle})=>({id,handle}));
 await attachCarouselPhotos(db,result);
 await voiceMeta(db,'post',result);
 const complete=await pollCards(db,me,result,'post');
 return complete.map(p=>{
  if(!p.sensitive)return p;
  if(revealSensitive)return {...p,sensitiveRevealed:true};
  // Legacy clients also get only a generic placeholder, never the text or
  // any media reference before the explicitly requested reveal.
  return {...p,sensitiveRevealed:false,body:'Sensitive content · open in the updated app to reveal.',alt:'',has_image:0,photos:null,gif_id:null,voice:null,poll:null,mentions:[],quote:null,...(p.sensitive_profile?{display_name:p.handle,color:'rose',has_avatar:false}: {})};
 });
}
// Extra image keys stay server-side; only authorized post metadata reaches the client.
async function attachCarouselPhotos(db,items,exporting=false){
 const ids=items.filter(p=>p.has_image).map(p=>p.id);
 if(!ids.length)return;
 const extra=await rows(db,'SELECT post,position,alt FROM post_carousel_photos WHERE post IN ('+ids.map(()=>'?').join(',')+') ORDER BY post,position',...ids);
 for(const p of items){
  const files=extra.filter(x=>x.post===p.id);
  if(!files.length)continue;
  p.photos=[{position:1,alt:p.alt},...files.map(({position,alt})=>({position:Number(position),alt}))];
  if(exporting)p.photos=p.photos.map(x=>({...x,media:p.hidden?null:'/media/export/carousel/'+x.position+'/'+p.id}));
 }
}
async function carouselKey(db,pid,position){
 if(position===1)return (await first(db,'SELECT image_key FROM posts WHERE id=?',pid))?.image_key;
 return (await first(db,'SELECT image_key FROM post_carousel_photos WHERE post=? AND position=?',pid,position))?.image_key;
}
// Pinning changes placement only; both profile approval and the original post
// visibility are checked by the database. Pinned cards are not duplicated.
async function profilePostRows(db,viewer,target){
 const normalWhere='AND (p.author=? OR reel_repost_visible(?,?,p.id) OR collab_visible(?,p.id,?))';
 const regular=await postRows(db,viewer,normalWhere,[target,viewer,target,viewer,target],0,target);
 const pins=await rows(db,`SELECT q.post,q.created FROM profile_pins q JOIN posts p ON p.id=q.post
 WHERE q.owner=? AND p.author=q.owner AND approved_viewer(?,q.owner) AND member_visible(q.owner,?) AND post_visible(?,q.post)
 ORDER BY q.created DESC,q.slot DESC`,target,viewer,viewer,viewer);
 if(!pins.length)return regular;
 const pinCards=await postRows(db,viewer,`AND p.author=? AND EXISTS(SELECT 1 FROM profile_pins q WHERE q.post=p.id AND q.owner=p.author AND approved_viewer(?,q.owner) AND member_visible(q.owner,?))`,[target,viewer,viewer],0,target);
 const sorted=pins.map(pin=>pinCards.find(card=>card.id===pin.post)).filter(Boolean).map(p=>({...p,profilePinned:true}));
 const pinnedIds=new Set(sorted.map(p=>p.id));
 return [...sorted,...regular.filter(p=>!pinnedIds.has(p.id))];
}
// Counts only disclose reactions visible in the intersection of the post and
// comment audiences; blocked, paused, suspended and revoked actors disappear.
async function commentReactionRows(db,viewer,postId,owner,commentId=null){
 return rows(db,`SELECT r.comment,r.emoji,count(*) AS count,bool_or(r.actor=?) AS selected
 FROM comment_reactions r JOIN comments c ON c.id=r.comment
 WHERE c.post=? AND c.hidden=0 AND comment_thread_visible(?,c.id,?)
 AND post_comment_visible(?,r.actor,c.post) AND comment_thread_visible(r.actor,c.id,?)
 ${commentId?'AND c.id=?':''} GROUP BY r.comment,r.emoji`,viewer,postId,viewer,owner,viewer,owner,...(commentId?[commentId]:[]));
}
const reactionList=rows=>rows.map(({emoji,count,selected})=>({emoji,count:Number(count),selected:!!selected}));
// Direct conversations require mutual approvals, both members opting in, and an
// owner-reviewed invitation-only beta. No operator endpoint can browse ordinary DMs.
async function dmGate(db,env){
 const g=await first(db,"SELECT d.enabled,d.reviewed_at,c.mode,c.instant_operated,c.community_paused FROM dm_control d CROSS JOIN signup_control c WHERE d.slot=1 AND c.slot=1");
 return !!g?.enabled&&!!g.reviewed_at&&g.mode!=='public'&&!g.instant_operated&&!g.community_paused&&!env.JOURSTORY_COMMUNITY_PAUSED;
}
async function dmPeer(db,id,peer){
 if(!validId(peer)||peer===id)return null;
 return first(db,`SELECT p.id,p.handle,p.display_name,p.color,profile_verified(p.id) AS verified,false AS has_avatar FROM profiles p
 WHERE p.id=? AND p.dm_enabled AND p.age_confirmed=1 AND p.accepted_version=?
 AND approved_viewer(?,p.id) AND approved_viewer(p.id,?)`,peer,TERMS_VERSION,id,id);
}
async function dmSignal(db,env,...ids){if(!env.DM_SIGNAL)return;for(const id of new Set(ids)){const p=await first(db,'SELECT auth_id FROM profiles WHERE id=?',id);if(p)env.DM_SIGNAL(p.auth_id);}}
async function dmReactionRows(db,viewer,messages){
 if(!messages.length)return [];
 return rows(db,`SELECT r.message,r.emoji,count(*) AS count,bool_or(r.actor=?) AS selected
 FROM dm_reactions r JOIN direct_messages m ON m.id=r.message
 WHERE r.message IN (${messages.map(()=>'?').join(',')}) AND (m.author=? OR m.recipient=?)
 AND (r.actor=m.author OR r.actor=m.recipient) AND m.hidden=0 AND m.expires>? GROUP BY r.message,r.emoji`,viewer,...messages,viewer,viewer,now());
}
const dmPairWhere=`((m.author=? AND m.recipient=?) OR (m.author=? AND m.recipient=?)) AND m.hidden=0 AND m.expires>?`;
async function dmConversationStamp(db,id,peer){
 const info=await first(db,`SELECT count(*) AS n,max(m.created) AS created,max(m.edited_at) AS edited,
  md5(COALESCE(string_agg(m.id||':'||CASE WHEN sp.id IS NULL THEN 'unavailable' ELSE sp.id||':'||sp.revision::text||':'||su.handle||':'||sp.sensitive::text||':'||su.sensitive_profile::text END,',' ORDER BY m.id) FILTER(WHERE m.is_post_share),'')) AS share_stamp
  FROM direct_messages m LEFT JOIN posts sp ON m.is_post_share AND sp.id=m.shared_post_id AND post_visible(m.author,sp.id) AND post_visible(m.recipient,sp.id)
  LEFT JOIN profiles su ON su.id=sp.author WHERE ${dmPairWhere}`,id,peer,peer,id,now());return [info.n,info.created||0,info.edited||0,info.share_stamp].join(':');
}
async function dmConversationRows(db,id,peer,mode='chat',query=''){
 const t=now();
 const extra=mode==='pins'?'AND p.message IS NOT NULL':mode==='search'?"AND strpos(lower(m.body),lower(?))>0":'';
 const list=await rows(db,`SELECT m.id,m.author,m.body,m.gif_id,m.created,m.expires,m.seen,m.delivered,m.revision,m.edited_at,m.is_reply,m.is_story_reply,m.is_post_share,
  sp.id AS shared_id,CASE WHEN sp.sensitive OR EXISTS(SELECT 1 FROM profiles au WHERE au.id=sp.author AND au.sensitive_profile) THEN 'Sensitive content · open original to reveal' ELSE left(sp.body,220) END AS shared_caption,su.handle AS shared_handle,(sr.post IS NOT NULL) AS shared_reel,
  CASE WHEN m.story_reply_to IS NOT NULL AND story_visible(m.author,m.story_reply_to) AND story_visible(m.recipient,m.story_reply_to) THEN m.story_reply_to ELSE NULL END AS story_ref,
  (p.message IS NOT NULL) AS pinned,
  q.id AS quoted_id,q.author AS quoted_author,q.is_post_share AS quoted_share,EXISTS(SELECT 1 FROM voice_notes v WHERE v.message=q.id AND q.revision=m.reply_revision) AS quoted_voice,
  CASE WHEN q.revision=m.reply_revision THEN left(q.body,220) ELSE NULL END AS quoted_body,
  CASE WHEN q.revision=m.reply_revision THEN q.gif_id ELSE NULL END AS quoted_gif,
  (q.id IS NOT NULL AND q.revision<>m.reply_revision) AS quoted_changed
  FROM direct_messages m
  LEFT JOIN posts sp ON sp.id=m.shared_post_id AND post_visible(m.author,sp.id) AND post_visible(m.recipient,sp.id)
  LEFT JOIN profiles su ON su.id=sp.author
  LEFT JOIN reels sr ON sr.post=sp.id
  LEFT JOIN direct_messages q ON q.id=m.reply_to AND q.hidden=0 AND q.expires>?
   AND ((q.author=m.author AND q.recipient=m.recipient) OR (q.author=m.recipient AND q.recipient=m.author))
  LEFT JOIN dm_private_pins p ON p.actor=? AND p.message=m.id
  WHERE ${dmPairWhere} ${extra}
  ORDER BY ${mode==='pins'?'p.created DESC,':'m.created DESC,'}m.id DESC LIMIT ${mode==='pins'?20:mode==='search'?51:100}`,t,id,id,peer,peer,id,t,...(mode==='search'?[query]:[]));
 const more=mode==='search'&&list.length>50;if(more)list.pop();
 const reactions=mode==='chat'?await dmReactionRows(db,id,list.map(m=>m.id)):[];
 const messages=list.map(m=>{const {is_reply,is_story_reply,story_ref,quoted_id,quoted_author,quoted_share,quoted_voice,quoted_body,quoted_gif,quoted_changed,delivered,is_post_share,shared_id,shared_caption,shared_handle,shared_reel,...data}=m;return {...data,sharedPost:is_post_share?(shared_id?{id:shared_id,caption:shared_caption||'',handle:shared_handle,reel:!!shared_reel}:{unavailable:true}):null,...(m.author===id?{delivered:!!delivered}:{deliveryPending:!delivered&&!m.seen}),storyReply:is_story_reply?{id:story_ref||null}:null,reply:is_reply?quoted_id?{id:quoted_id,author:quoted_author,body:quoted_body,gif_id:quoted_gif,shared:!!quoted_share,voice:!!quoted_voice,changed:!!quoted_changed}:{unavailable:true}:null,reactions:reactionList(reactions.filter(r=>r.message===m.id))}});
 await voiceMeta(db,'message',messages);return {messages:mode==='chat'?messages.reverse():messages,more};
}
async function notice(db,target,actor,kind,post=null,comment=null){
 if(actor===target)return;
 // At most one notice per matching interaction, so re-liking cannot flood a notification list.
 const prior=await first(db,'SELECT id FROM notices WHERE target=? AND actor=? AND kind=? AND post IS NOT DISTINCT FROM ? AND comment_id IS NOT DISTINCT FROM ?',target,actor,kind,post,comment);
 if(prior&&kind==='comment-reaction')await run(db,'UPDATE notices SET created=?,seen=0 WHERE id=?',now(),prior.id);
 if(!prior)await run(db,'INSERT INTO notices(id,target,actor,kind,post,created,comment_id) VALUES(?,?,?,?,?,?,?)',uid(),target,actor,kind,post,now(),comment);
}
function imageBytes(data){
 if(typeof data!=='string')throw new Error('Photo must be an image.');
 const m=data.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
 if(!m||m[2].length>2100000)throw new Error('Use a JPG, PNG or WebP under 1.5 MB.');
 let bytes;try{bytes=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0))}catch{throw new Error('Photo could not be decoded.')}
 if(bytes.length>1572864||bytes.length<12)throw new Error('Photo is too large or invalid.');
 const magic=m[1]==='jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:m[1]==='png'?bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10:bytes.slice(0,4).join(',')==='82,73,70,70'&&bytes.slice(8,12).join(',')==='87,69,66,80';
 if(!magic)throw new Error('File is not a supported photo.');
 // Remove or reject location-bearing metadata even on direct API uploads. Browser uploads are re-encoded through canvas.
 if(m[1]==='jpeg'){
  // Strip every APP/COM segment rather than reject harmless colour profiles generated
  // by a browser canvas. Walk every scan (including progressive JPEG), preserving
  // byte-stuffed entropy and restart markers; reject trailing bytes after EOI.
  let pos=2,foundEnd=false,scanned=false;
  const chunks=[bytes.slice(0,2)];
  while(pos<bytes.length){
   const begin=pos;if(bytes[pos++]!==255)throw new Error('Invalid JPEG.');
   while(pos<bytes.length&&bytes[pos]===255)pos++;
   if(pos>=bytes.length)throw new Error('Invalid JPEG.');
   const code=bytes[pos++];
   if(code===0xd9){chunks.push(bytes.slice(begin,pos));foundEnd=true;if(pos!==bytes.length)throw new Error('Invalid JPEG trailing data.');break}
   if(code===0||code===0xd8||(code>=0xd0&&code<=0xd7))throw new Error('Invalid JPEG marker.');
   if(code===1){chunks.push(bytes.slice(begin,pos));continue}
   if(pos+2>bytes.length)throw new Error('Invalid JPEG.');
   const length=(bytes[pos]<<8)|bytes[pos+1],end=pos+length;
   if(length<2||end>bytes.length)throw new Error('Invalid JPEG segment.');
   if(!(code>=0xe0&&code<=0xef)&&code!==0xfe)chunks.push(bytes.slice(begin,end));
   pos=end;
   if(code===0xda){
    scanned=true;const scanStart=pos;let marker=-1;
    while(pos<bytes.length){if(bytes[pos++]!==255)continue;const at=pos-1;while(pos<bytes.length&&bytes[pos]===255)pos++;if(pos>=bytes.length)break;const next=bytes[pos++];if(next===0||(next>=0xd0&&next<=0xd7))continue;marker=at;break}
    if(marker<0)throw new Error('Invalid JPEG scan.');
    chunks.push(bytes.slice(scanStart,marker));pos=marker;
   }
  }
  if(!foundEnd||!scanned)throw new Error('Incomplete JPEG.');
  const cleaned=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));let offset=0;for(const c of chunks){cleaned.set(c,offset);offset+=c.length}bytes=cleaned;
 }else if(m[1]==='png'){
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  for(let i=8;i+12<=bytes.length;){const n=dv.getUint32(i),type=String.fromCharCode(...bytes.slice(i+4,i+8));if(n>bytes.length-i-12)throw new Error('Invalid PNG.');if(['eXIf','tEXt','zTXt','iTXt','iCCP','tIME'].includes(type))throw new Error('Photo contains metadata. Please use the photo picker.');i+=12+n;if(type==='IEND')break}
 }else{
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  for(let i=12;i+8<=bytes.length;){const type=String.fromCharCode(...bytes.slice(i,i+4)),n=dv.getUint32(i+4,true);if(n>bytes.length-i-8)throw new Error('Invalid WebP.');if(['EXIF','XMP ','ICCP'].includes(type))throw new Error('Photo contains metadata. Please use the photo picker.');i+=8+n+(n%2)}
 }
 return {bytes,mime:'image/'+m[1]};
}
async function visibleStory(db,actor,storyId){
 return first(db,`SELECT s.* FROM stories s WHERE s.id=? AND s.hidden=0 AND s.expires>? AND story_visible(?,s.id)`,storyId,now(),actor);
}
async function isReferenced(db,key){
 return !!await first(db,'SELECT 1 AS yes FROM profiles WHERE avatar_key=? OR banner_key=? UNION ALL SELECT 1 FROM posts WHERE image_key=? UNION ALL SELECT 1 FROM stories WHERE image_key=? UNION ALL SELECT 1 FROM reels WHERE object_key=? UNION ALL SELECT 1 FROM custom_art WHERE object_key=? UNION ALL SELECT 1 FROM custom_art_reports WHERE object_key=? UNION ALL SELECT 1 FROM scrapbook_memories WHERE image_key=? UNION ALL SELECT 1 FROM scrapbook_report_evidence WHERE image_key=? UNION ALL SELECT 1 FROM voice_assets WHERE object_key=? UNION ALL SELECT 1 FROM post_carousel_photos WHERE image_key=? LIMIT 1',key,key,key,key,key,key,key,key,key,key,key);
}
async function drainMediaQueue(env){
 const db=env.DB,queue=await rows(db,'SELECT object_key FROM media_cleanup_queue ORDER BY queued,object_key LIMIT 25');
 let removed=0,errors=0;
 for(const {object_key:key} of queue){
  try{
   if(await isReferenced(db,key)){await run(db,'DELETE FROM media_cleanup_queue WHERE object_key=?',key);continue}
   if(!env.BUCKET)throw new Error('Storage unavailable');
   await env.BUCKET.delete(key);
   await run(db,'DELETE FROM media_cleanup_queue WHERE object_key=?',key);removed++;
  }catch{errors++}
 }
 return {removed,errors};
}
async function scanOrphanMedia(env){
 if(!env.BUCKET?.list)return {queued:0,errors:1};
 const db=env.DB,state=await first(db,'SELECT orphan_cursor FROM retention_state WHERE slot=1');
 try{
  const result=await env.BUCKET.list({limit:100,...(state?.orphan_cursor?{cursor:state.orphan_cursor}:{})});
  let queued=0;
  for(const obj of result.objects){
   // Only application-created unique image keys, and never an in-flight upload.
   if(!/^(avatars|banners|posts|stories|reels|art|scrapbooks|voice)\/[a-f0-9-]{36}$/.test(obj.key)||!(new Date(obj.uploaded).getTime()<=now()-DAY))continue;
   if(!await isReferenced(db,obj.key)){await run(db,'INSERT OR IGNORE INTO media_cleanup_queue(object_key,queued) VALUES(?,?)',obj.key,now());queued++}
  }
  await run(db,'UPDATE retention_state SET orphan_cursor=? WHERE slot=1',result.truncated&&result.cursor?result.cursor:null);
  return {queued,errors:0};
 }catch{return {queued:0,errors:1}}
}
async function pruneExpired(env,full=false){
 if(!env.DB)return {stories:0,notices:0,objects:0,pending:0,errors:1};const db=env.DB;
 // Remove visibility and persist the image cleanup queue atomically via database triggers.
 const expired=await rows(db,'SELECT id FROM stories WHERE expires<=? ORDER BY expires LIMIT 100',now());
 let removed=0;
 for(const story of expired)removed+=(await run(db,'DELETE FROM stories WHERE id=? AND expires<=?',story.id,now())).meta?.changes||0;
 await presenceCleanup(db);
 await verifiedCleanup(db);
 await collabCleanup(db);
 await guestbookCleanup(db);
 await spotifyCleanup(env);
 await pushCleanup(env);
 await postEditsCleanup(env);
 await run(db,'DELETE FROM poll_votes WHERE poll IN (SELECT id FROM polls WHERE purge_at<=?)',now());
 await run(db,'DELETE FROM poll_report_evidence WHERE expires<=?',now());
 await groupCleanup(env);
 await run(db,"DELETE FROM notices WHERE kind IN ('subscribed-post','subscribed-story') AND created<=?",now()-30*DAY);await letterCleanup(env);await run(db,'DELETE FROM content_mentions WHERE NOT active AND created<=?',now()-30*DAY);
 await plansCleanup(env);
 await scrapbookCleanup(env);await voiceCleanup(env);
 await run(db,'DELETE FROM reel_egress WHERE month_utc<?',new Date(now()).toISOString().slice(0,7));
 await run(db,'DELETE FROM custom_art_egress WHERE month_utc<?',new Date(now()).toISOString().slice(0,7));
 await run(db,'DELETE FROM custom_art_reports WHERE expires<=?',now());
 await run(db,'DELETE FROM dm_typing WHERE expires<=?',now());
 await run(db,'DELETE FROM post_view_receipts WHERE viewed_at<=?',now()-30*DAY);
 await run(db,'DELETE FROM relationship_links WHERE accepted_at IS NULL AND expires<=?',now());
 await run(db,'DELETE FROM direct_messages WHERE expires<=?',now());
 await run(db,'DELETE FROM dm_report_evidence WHERE expires<=?',now());
 await run(db,'DELETE FROM profile_statuses WHERE expires IS NOT NULL AND expires<=?',now());
 await run(db,'DELETE FROM youtube_now WHERE expires<=?',now());
 await run(db,'DELETE FROM status_report_evidence WHERE expires<=?',now());
 await shelvesCleanup(db,now());
 const n=await run(db,"DELETE FROM legal_notices WHERE status IN ('dismissed','actioned') AND GREATEST(reviewed,COALESCE(receipt_sent_at,0),COALESCE(decision_sent_at,0))<? AND (email='' OR (receipt_sent_at IS NOT NULL AND decision_sent_at IS NOT NULL))",now()-180*DAY);
 await run(db,"DELETE FROM reports WHERE status<>'open' AND created<?",now()-180*DAY);
 await run(db,"DELETE FROM protected_teen_codes WHERE expires<=clock_timestamp()");
 await run(db,"DELETE FROM protected_teen_connections WHERE NOT accepted AND created<clock_timestamp()-interval '7 days'");
 await run(db,"DELETE FROM protected_teen_messages WHERE created<clock_timestamp()-interval '7 days'");
 await run(db,"DELETE FROM protected_teen_posts WHERE created<clock_timestamp()-interval '30 days'");
 await run(db,"DELETE FROM protected_teen_reports WHERE created<clock_timestamp()-interval '30 days'");
 await run(db,"DELETE FROM protected_teen_limits WHERE bucket<floor(extract(epoch from clock_timestamp())/3600)::bigint-24");
 await run(db,"DELETE FROM protected_invites WHERE status<>'claimed' AND expires_at<clock_timestamp()-interval '7 days'");
 await run(db,'DELETE FROM signup_invites WHERE expires_at<=now()');await inviteLinkCleanup(env);await waitlistCleanup(env);
 await run(db,'DELETE FROM interaction_limits WHERE bucket<?',now()-2*DAY);
 await run(db,'DELETE FROM follow_requests WHERE created<?',now()-30*DAY);
 await run(db,'DELETE FROM connection_codes WHERE expires<=?',now());
 if(full)await run(db,'INSERT OR IGNORE INTO retention_state(slot) VALUES(1)');
 const orphan=full?await scanOrphanMedia(env):{queued:0,errors:0};
 const drained=await drainMediaQueue(env),errors=orphan.errors+drained.errors;
 const pending=(await first(db,'SELECT count(*) AS n FROM media_cleanup_queue')).n;
 if(full)await run(db,'UPDATE retention_state SET last_run=?,last_success=CASE WHEN ?=0 THEN ? ELSE last_success END,stories_removed=?,objects_removed=?,errors=? WHERE slot=1',now(),errors,now(),removed,drained.removed,errors);
 return {stories:removed,notices:n.meta?.changes||0,objects:drained.removed,pending,orphans:orphan.queued,errors};
}
async function fullMaintenance(env,source){
 if(!env.DB)return {ok:false,errors:1,pending:0};
 const db=env.DB,t=now();await run(db,'INSERT OR IGNORE INTO retention_state(slot) VALUES(1)');
 const external=source==='supabase-cron';
 const lease=await run(db,'UPDATE retention_state SET lease_until=?,last_source=? WHERE slot=1 AND lease_until<=?'+(external?' AND (last_run IS NULL OR last_run<=?)':''),t+10*60*1000,source,t,...(external?[t-10*60*1000]:[]));
 if(!lease.meta?.changes)return {ok:true,busy:true,errors:0,pending:0};
 try{const r=await pruneExpired(env,true);if(pushReady(env))await queueRenewalReminder(env,TERMS_VERSION);return {...r,ok:r.errors===0}}
 catch{await run(db,'UPDATE retention_state SET last_run=?,errors=1 WHERE slot=1',now());return {ok:false,errors:1,pending:0}}
 finally{await run(db,'UPDATE retention_state SET lease_until=0 WHERE slot=1 AND lease_until=?',t+10*60*1000)}
}
function signupOpen(env){return env.JOURSTORY_OPEN_REGISTRATION==='1'}
async function recordModeration(db,{recipient,type,target,reason,basis,action}){
 if(recipient)await run(db,'INSERT INTO moderation_actions(id,recipient,target_type,target_id,reason,basis,action,created) VALUES(?,?,?,?,?,?,?,?)',uid(),recipient,type,target,reason,basis,action,now());
}
async function handleLegalNotice(request,env,auth,contact=false){
 if(!env.DB)return err('Reporting is temporarily unavailable.',503);
 if(!isTrustedWrite(request,env))return err('Submit notices from JourStory.',403);
 const d=await body(request), kind=contact?d.kind:'illegal-content', name=safeText(d.name||'',100),email=safeText(d.email||'',254),location=contact?'Contact request: '+String(kind):safeText(d.location,500),explanation=safeText(d.explanation,2200),exception=!contact&&d.exception===true;
 if(contact&&(!['privacy','support','appeal','accessibility'].includes(kind)||d.acknowledged!==true))return err('Choose a contact topic and acknowledge the contact privacy notice.');
 if(!location||!explanation||(!contact&&d.goodFaith!==true)||name===null||email===null)return err(contact?'Describe your request, using only necessary information.':'Provide the exact location, explanation and good-faith declaration.');
 if(!exception&&((!contact&&!name)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return err(contact?'Provide a valid email address for a private reply.':'Provide your name and valid email unless the narrow child sexual abuse reporting exception applies.');
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return err('Email address is invalid.');
 const db=env.DB,recent=await first(db,`SELECT count(*) AS n FROM legal_notices WHERE lower(email)=lower(?) AND created>? AND ${contact?"kind<>'illegal-content'":"kind='illegal-content'"}`,email,now()-3600000);
 if(recent.n>=8)return err('Too many notices from this address. Please use the contact channel for urgent legal reports.',429);
 const global=await first(db,`SELECT count(*) AS n FROM legal_notices WHERE created>? AND ${contact?"kind<>'illegal-content'":"kind='illegal-content'"}`,now()-3600000);if(global.n>=60)return err('The reporting form is temporarily busy. Email jourhelp@icloud.com for a report or urgent legal notice.',429);
 const profile=auth?await first(db,'SELECT id FROM profiles WHERE auth_id=?',auth):null,ref=uid();
 await run(db,'INSERT INTO legal_notices(id,reporter,name,email,location,explanation,anonymous_exception,good_faith,created,kind) VALUES(?,?,?,?,?,?,?,?,?,?)',ref,profile?.id||null,name,email,location,explanation,exception?1:0,contact?0:1,now(),kind);
 return json({reference:ref,status:'received'},201);
}
// Owner-only video organizers contain references, not copies or access grants.
async function reelCollectionsExport(db,owner){
 const collections=await rows(db,'SELECT id,name,created,updated FROM reel_collections WHERE owner=? ORDER BY created,id',owner);
 const items=await rows(db,'SELECT collection,post,created FROM reel_collection_items WHERE owner=? ORDER BY created,post',owner);
 return collections.map(c=>({...c,items:items.filter(i=>i.collection===c.id).map(({post,created})=>({post,created}))}));
}
async function reelCollectionList(db,owner,available,reel=null){
 return rows(db,`SELECT c.id,c.name,c.created,c.updated,
 (SELECT count(*) FROM reel_collection_items i WHERE i.collection=c.id AND i.owner=c.owner AND ?::boolean AND post_visible(c.owner,i.post)) AS count,
 EXISTS(SELECT 1 FROM reel_collection_items i WHERE i.collection=c.id AND i.owner=c.owner AND i.post=? AND ?::boolean AND post_visible(c.owner,i.post)) AS contains
 FROM reel_collections c WHERE c.owner=? ORDER BY lower(c.name),c.id`,available,reel,available,owner);
}
async function reelCollectionVisible(db,owner,post,lock=false){
 if(!validId(post))return false;
 const clip=await first(db,'SELECT p.author FROM posts p JOIN reels r ON r.post=p.id WHERE p.id=? AND post_visible(?,p.id)',post,owner);
 if(!clip)return false;
 if(lock){
  await lockPair(db,owner,clip.author);
  return !!await first(db,'SELECT p.id FROM posts p JOIN reels r ON r.post=p.id WHERE p.id=? AND post_visible(?,p.id) FOR SHARE OF p,r',post,owner);
 }
 return true;
}
async function reelCollectionLock(db,owner){await first(db,"SELECT pg_advisory_xact_lock(hashtextextended('reel-collections:'||?,0))",owner)}
export async function handler(request,env,identity=null){
 const url=new URL(request.url),path=url.pathname,method=request.method;
 if(!path.startsWith('/api/')&&!path.startsWith('/media/'))return err('Not found.',404);
 const auth=identity?.id||null;
 if(path==='/api/maintenance-job'&&method==='POST'){
  if(!env.CRON_AUTHORIZED)return err('Maintenance authorization required.',403);
  const r=await fullMaintenance(env,'supabase-cron');
  return json({ok:r.ok,busy:!!r.busy,errors:r.errors,pending:r.pending},r.ok?200:503);
 }
 if(path==='/api/legal'&&method==='GET')return json({documents:env.LEGAL,version:TERMS_VERSION,age:18});
 if(path==='/api/legal/notice'&&method==='POST'){if(!auth&&env.JOURSTORY_VISITOR_NOTICES!=='1')return err('Online notices are not yet open to nonmembers. Contact jourhelp@icloud.com.',403);return handleLegalNotice(request,env,auth);}
 if(path==='/api/legal/contact'&&method==='POST'){if(!auth&&env.JOURSTORY_VISITOR_NOTICES!=='1')return err('Online contact is temporarily unavailable. Email jourhelp@icloud.com.',403);return handleLegalNotice(request,env,auth,true);}
 if(path==='/api/legal/notice-status'&&method==='POST'){
  if(!env.DB||!isTrustedWrite(request,env))return err('Use the JourStory reporting page.',403);
  const d=await body(request),ref=d.reference,email=typeof d.email==='string'?d.email.trim().toLowerCase():'';
  if(!validId(ref))return err('Notice not found.',404);
  const n=await first(env.DB,'SELECT status,resolution,reviewed FROM legal_notices WHERE id=? AND lower(email)=?',ref,email);
  if(!n)return err('Notice not found. Check the reference and email.',404);return json(n);
 }
 if(path==='/api/access-request'&&method==='POST'){if(!env.DB||!isTrustedWrite(request,env))return err('Use the JourStory access request page.',403);return waitlistRequest(request,env,identity,{body});}
 if(path==='/api/me'&&method==='GET'&&!auth){const state=await waitlistPublicState(env);return json({signedIn:false,profile:null,registrationOpen:signupOpen(env)&&!state.atCapacity,...state,termsRequired:true,termsVersion:TERMS_VERSION});}
 if(path==='/api/push/dm-delivered'&&method==='POST'){if(!env.DB||!isTrustedWrite(request,env))return err('Use the JourStory device notification service.',403);const d=await body(request,2048);return pushAcknowledgeDmReceipt(env,d.receipt,TERMS_VERSION,{lockPair,signal:dmSignal});}
 if(!auth)return err('Please sign in first.',401);
 if(!identity?.emailConfirmed)return err('Verify your account email before using JourStory.',403);
 if(!env.DB)return err('The JourStory database is not ready.',503);
 const db=env.DB;
 if(identity?.emailConfirmed&&env.OWNER_EMAIL&&identity.email?.toLowerCase()===env.OWNER_EMAIL.toLowerCase())await run(db,'INSERT OR IGNORE INTO site_admin(slot,auth_id) VALUES(1,?)',auth);
 const me=await first(db,'SELECT *,profile_verified(id) AS verified FROM profiles WHERE auth_id=?',auth);
 if(!me||path==='/api/protected/enrollment'){const protectedResponse=await protectedEnrollmentRoute(request,env,identity,{first,rows,run,json,err,body,isTrustedWrite});if(protectedResponse)return protectedResponse;}
 const suspension=me?await first(db,'SELECT basis,reason,created FROM member_suspensions WHERE profile_id=?',me.id):null;
 const admin=!!await first(db,'SELECT 1 AS yes FROM site_admin WHERE slot=1 AND auth_id=?',auth);
 if(path==='/api/me'&&method==='GET')return json({signedIn:true,profile:publicProfile(me),voiceAvailable:await voiceAvailable(env,me),spotifyPilot:spotifyPilot(env,me),pushReady:pushReady(env),admin,registrationOpen:!env.JOURSTORY_REGISTRATION_PAUSED&&(signupOpen(env)||admin),termsRequired:!accepted(me),termsVersion:TERMS_VERSION,suspension,privacyPaused:!!me?.privacy_paused_at,communityPaused:!!env.JOURSTORY_COMMUNITY_PAUSED&&!admin});
 if(method!=='GET'&&!isTrustedWrite(request,env))return err('That action must come from JourStory.',403);
 if((path==='/api/guestbooks/withdraw'&&method==='POST')||(path.startsWith('/api/guestbook-notes/')&&method==='DELETE'))return guestbookWithdraw(request,env,me,{body});
 if(path==='/api/preferences/theme'&&method==='POST'){if(!me)return err('No profile available.',404);const d=await body(request);if(d.profileId!==me.id)return err('Your account changed. Refresh JourStory and choose your theme again.',409);if(!['pink','white','dark','lavender','mint','peach','blue'].includes(d.theme))return err('Choose a valid app theme.');await run(db,'UPDATE profiles SET app_theme=? WHERE id=? AND auth_id=?',d.theme,me.id,auth);return json({theme:d.theme});}
 if(path==='/api/presence/stop'&&method==='POST'){if(me)await presenceStop(db,me.id);return json({ok:true});}
 if(path==='/api/birthday/withdraw'&&method==='POST')return birthdayWithdraw(request,env,me,{body});
 if(path==='/api/presence/withdraw'&&method==='POST'){if(!me)return err('No profile available.',404);await run(db,'UPDATE profiles SET presence_enabled=false,presence_notice_seen=true WHERE id=?',me.id);await presenceStop(db,me.id);return json({enabled:false,noticed:true});}
 if(path==='/api/push/withdraw'&&method==='POST')return pushWithdraw(request,env,me);
 if((path==='/api/youtube/disconnect'||path==='/api/youtube/stop')&&method==='POST'){
  if(!me)return err('No profile available.',404);
  await first(db,'SELECT id FROM profiles WHERE id=? FOR UPDATE',me.id);
  if(path.endsWith('/disconnect'))await run(db,'UPDATE profiles SET youtube_share_enabled=false,youtube_consent_at=NULL WHERE id=? AND auth_id=?',me.id,auth);
  await run(db,'DELETE FROM youtube_now WHERE profile_id=?',me.id);return json({enabled:path.endsWith('/disconnect')?false:!!me.youtube_share_enabled,activity:null});
 }
 if(path==='/api/spotify/disconnect'&&method==='POST'){if(!me)return err('No profile available.',404);return spotifyDisconnect(env,me);}
 if(path==='/api/status-bubble/withdraw'&&method==='POST'){if(!me)return err('No profile available.',404);await run(db,'DELETE FROM profile_statuses WHERE profile_id=?',me.id);return json({ok:true,status:null});}
 if(path==='/api/view-receipts/withdraw'&&method==='POST'){if(!me)return err('No profile available.',404);await run(db,'UPDATE profiles SET receipt_consent_at=NULL,receipt_consent_version=NULL WHERE id=?',me.id);await run(db,'DELETE FROM post_view_receipts WHERE viewer=?',me.id);await run(db,'DELETE FROM story_view_receipts WHERE viewer=?',me.id);return json({enabled:false});}
 if(path==='/api/relationships/withdraw'&&method==='POST'){
  if(!me)return err('No profile available.',404);
  await relationLock(db);await run(db,'DELETE FROM relationship_preferences WHERE profile_id=?',me.id);return json({ok:true});
 }
 if(path.startsWith('/api/art/')&&method==='DELETE'){if(!me)return err('No profile available.',404);const asset=path.split('/').pop();if(!validId(asset))return err('Not found.',404);const removed=await run(db,'DELETE FROM custom_art WHERE id=? AND owner=?',asset,me.id);if(!removed.meta?.changes)return err('Artwork unavailable.',404);return json({ok:true});}
 if(env.JOURSTORY_COMMUNITY_PAUSED&&!admin&&!['/api/export','/api/account','/api/safety','/api/privacy-pause','/api/accept'].includes(path)&&!path.startsWith('/api/appeal/')&&!path.startsWith('/media/export/'))return err('The community is temporarily paused. Your privacy rights remain available.',503);
 if(!me&&path==='/api/account'&&method==='DELETE'){const d=await body(request);if(d.confirm!=='DELETE')return err('Type DELETE to confirm.');await run(db,'DELETE FROM signup_links WHERE claimed_auth_id=?',auth);await run(db,'DELETE FROM site_admin WHERE auth_id=?',auth);return json({ok:true,authDeletionRequired:true});}
 if(!me&&path==='/api/export'&&method==='GET')return json({exported:new Date().toISOString(),accountConfirmed:true,account:{email:identity.email,auth_id:identity.id,emailVerified:identity.emailConfirmed},profile:null,inviteClaim:await first(db,'SELECT created_at,expires_at,revoked_at,claimed_at,completed_at FROM signup_links WHERE claimed_auth_id=?',auth),note:'No JourStory profile has been created. Contact jourhelp@icloud.com for other account data.'});
 if(suspension&&!['/api/export','/api/account','/api/safety','/api/privacy-pause'].includes(path)&&!path.startsWith('/api/appeal/')&&!path.startsWith('/media/export/'))return err('Your membership is paused. You can export or delete your data, review the decision or contact jourhelp@icloud.com.',403);
 if(path==='/api/privacy-pause'&&method==='POST'){if(!me)return err('Create your profile first.',403);const d=await body(request);if(typeof d.active!=='boolean')return err('Choose whether to pause your profile.');await run(db,'UPDATE profiles SET privacy_paused_at=? WHERE id=? AND auth_id=?',d.active?now():null,me.id,auth);if(d.active)await run(db,'DELETE FROM connection_codes WHERE target=?',me.id);return json({ok:true,privacyPaused:d.active});}
 if(me?.privacy_paused_at&&!['/api/export','/api/account','/api/safety','/api/accept'].includes(path)&&!path.startsWith('/api/appeal/')&&!path.startsWith('/media/export/'))return err('Your profile is privately paused. Resume it or use your data rights.',403);
 if(path==='/api/accept'&&method==='POST'){
  if(!me)return err('Create your profile first.',403);const d=await body(request);
  if(d.version!==TERMS_VERSION)return err('The policy has changed. Reload JourStory to review the current version and confirm again.',409);
  if(d.ageConfirmed!==true||d.acceptTerms!==true||d.privacyAcknowledged!==true)return err('Check all three required boxes before continuing.');
  await run(db,'UPDATE profiles SET age_confirmed=1,accepted_version=?,accepted_at=? WHERE id=?',TERMS_VERSION,now(),me.id);
  return json({ok:true});
 }
 if(path==='/api/profile'&&method==='POST'){
  if(!me){await first(db,'SELECT pg_advisory_xact_lock(4921290001)');const gate=await first(db,'SELECT registration_paused,max_accounts FROM signup_control WHERE slot=1');if(gate?.registration_paused||env.JOURSTORY_REGISTRATION_PAUSED||!admin&&!signupOpen(env))return err('New account registration is currently paused.',403);const count=await first(db,'SELECT count(*) AS n FROM profiles');if(Number(count.n)>=Math.min(Number(gate?.max_accounts)||250,250))return err('JourStory has reached its beta membership limit.',429);}
  const d=await body(request);if(!sharingReviewed(d))return sharingError();const handle=typeof d.handle==='string'?d.handle.trim().toLowerCase():'',display=safeText(d.display_name,45),bio=safeText(d.bio||'',220),color=colors.includes(d.color)?d.color:'rose';
  if(!/^[a-z0-9_]{3,24}$/.test(handle))return err('Choose a handle with 3–24 letters, numbers or underscores.');
  if(!display||bio===null)return err('Enter a display name and a bio of at most 220 characters.');
  if(!accepted(me)){if(d.version!==TERMS_VERSION)return err('The policy has changed. Reload JourStory to review the current version and confirm again.',409);if(d.ageConfirmed!==true||d.acceptTerms!==true||d.privacyAcknowledged!==true)return err('Check all three required boxes before continuing.');}
  const existing=await first(db,'SELECT id FROM profiles WHERE handle=?',handle);
  if(existing&&existing.id!==me?.id)return err('That handle is already taken.',409);
  try{
   if(me)await run(db,'UPDATE profiles SET handle=?,display_name=?,bio=?,color=?,accepted_version=?,accepted_at=CASE WHEN accepted_version=? THEN COALESCE(accepted_at,?) ELSE ? END,age_confirmed=1 WHERE id=?',handle,display,bio,color,TERMS_VERSION,TERMS_VERSION,now(),now(),me.id);
   else {const added=await run(db,'INSERT OR IGNORE INTO profiles(id,auth_id,handle,display_name,bio,color,created,accepted_version,accepted_at,age_confirmed) VALUES(?,?,?,?,?,?,?,?,?,1)',uid(),auth,handle,display,bio,color,now(),TERMS_VERSION,now());if(!added.meta?.changes)return err('That handle is already taken.',409);await run(db,'UPDATE signup_links SET completed_at=now(),claimed_email=NULL WHERE claimed_auth_id=? AND claimed_email=lower(?) AND completed_at IS NULL',auth,identity.email);await waitlistComplete(env,identity.email)}
  }catch(e){if(e?.code==='23505'||String(e).includes('UNIQUE'))return err('That handle is already taken.',409);throw e}
  return json({profile:publicProfile(await first(db,'SELECT *,profile_verified(id) AS verified FROM profiles WHERE auth_id=?',auth)),admin:!!await first(db,'SELECT 1 FROM site_admin WHERE auth_id=?',auth),termsRequired:false,termsVersion:TERMS_VERSION});
 }
 if(!me)return err('Create your profile first.',403);
 const id=me.id;
 if(path==='/api/moderation/access-requests')return waitlistOwnerRoute(request,env,verifiedOwner(identity,env,admin),{body});
 if(path==='/api/invite-links'||path==='/api/moderation/invite-links')return inviteLinkRoute(request,env,me,admin,{body,ownerUnlimited:verifiedOwner(identity,env,admin)});
 if(path==='/api/export'&&method==='GET'){
  const profile={...publicProfile(me),accepted_version:me.accepted_version,accepted_at:me.accepted_at,age_confirmed:!!me.age_confirmed,privacy_paused_at:me.privacy_paused_at||null,avatar:me.avatar_key?'/media/export/avatar/'+id:null,banner:me.banner_key?'/media/export/banner/'+id:null,dm_enabled:!!me.dm_enabled};
  const posts=await rows(db,'SELECT p.id,p.body,p.alt,p.created,p.hidden,p.audience,p.gif_id,p.revision,p.edited_at,p.sensitive,(p.image_key IS NOT NULL) AS has_image,(SELECT seconds FROM reels WHERE post=p.id) AS reel_seconds, (SELECT repost_allowed FROM reels WHERE post=p.id) AS reel_repost_allowed,ARRAY(SELECT m.recipient FROM post_audience_members m WHERE m.post=p.id ORDER BY m.recipient) AS selected_recipients FROM posts p WHERE p.author=?',id);
  await attachCarouselPhotos(db,posts,true);
  const stories=await rows(db,'SELECT s.id,s.body,s.alt,s.created,s.expires,s.hidden,s.audience,s.highlighted,s.sensitive,(s.image_key IS NOT NULL) AS has_image,ARRAY(SELECT m.recipient FROM story_audience_members m WHERE m.story=s.id ORDER BY m.recipient) AS selected_recipients FROM stories s WHERE s.author=? AND s.expires>?',id,now());
  return json({exported:new Date().toISOString(),account:{email:identity.email,auth_id:identity.id,emailVerified:identity.emailConfirmed},profile,youtubeConsent:me.youtube_share_enabled?{enabled:true,at:me.youtube_consent_at}:null,youtubeNow:await first(db,'SELECT video_id,title,created,expires FROM youtube_now WHERE profile_id=? AND expires>?',id,now()),birthday:await birthdayOwn(env,id),profileShelves:await shelvesExport(db,id),voiceNotes:await voiceExport(env,id),collaborations:await collabExport(db,id),guestbook:await guestbookExport(db,id),inviteLinks:await inviteLinkExport(env,id),notificationPreferences:await bellExport(db,id),sharedScrapbooks:await scrapbookExport(db,id),customArtwork:await artOwnExport(db,id),jourPlans:await plansExport(env,id),groupChats:await groupExport(env,id),openWhenLetters:await letterExport(env,id),globalHypeVotes:await rows(db,'SELECT post,vote,revision,changed FROM global_hype_votes WHERE actor=?',id),reelCollections:await reelCollectionsExport(db,id),reelReposts:await rows(db,'SELECT post,revision,created,note FROM reel_reposts WHERE actor=?',id),mentions:await rows(db,'SELECT id,actor,target,handle,kind,ref,active,created FROM content_mentions WHERE (actor=? OR target=?) AND mention_visible(?,id) ORDER BY created',id,id,id),profilePins:await rows(db,'SELECT post,created FROM profile_pins WHERE owner=? ORDER BY created DESC,slot DESC',id),storyLikes:await rows(db,'SELECT l.story,l.created FROM story_likes l JOIN stories s ON s.id=l.story WHERE l.actor=? AND s.expires>? AND story_visible(?,s.id)',id,now(),id),polls:await pollExport(db,id),statusBubble:await statusOwnExport(db,id),circles:await ownCircles(db,id,{includeUnavailable:true}),postEdits:await postEditExport(env,me),pushDevices:await pushExport(env,me),spotify:await spotifyExport(env,me),relationship:await ownRelationship(db,id),viewReceiptConsent:receiptEnabled(me)?{version:me.receipt_consent_version,at:me.receipt_consent_at}:null,viewedPosts:await rows(db,'SELECT post,viewed_at FROM post_view_receipts WHERE viewer=? AND viewed_at>?',id,now()-30*DAY),viewedStories:await rows(db,'SELECT r.story,r.viewed_at FROM story_view_receipts r JOIN stories s ON s.id=r.story WHERE r.viewer=? AND s.expires>?',id,now()),posts:posts.map(p=>({...p,media:!p.hidden?(p.reel_seconds?'/media/export/reel/'+p.id:p.has_image?'/media/export/post/'+p.id:null):null})),stories:stories.map(p=>({...p,media:p.has_image&&!p.hidden?'/media/export/story/'+p.id:null})),comments:await rows(db,'SELECT id,post,parent_id,reply_depth,body,gif_id,created,hidden,edit_state,sensitive FROM comments WHERE author=?',id),likes:await rows(db,'SELECT post,created FROM likes WHERE actor=?',id),commentReactions:await rows(db,'SELECT comment,emoji,created FROM comment_reactions WHERE actor=?',id),directMessages:await rows(db,'SELECT id,author,recipient,body,gif_id,created,expires,seen,delivered,revision,edited_at,is_reply,is_story_reply,is_post_share,reply_to,reply_revision FROM direct_messages WHERE (author=? OR recipient=?) AND expires>? AND (hidden=0 OR author=?)',id,id,now(),id),directMessagePins:await rows(db,'SELECT p.message,p.created FROM dm_private_pins p JOIN direct_messages m ON m.id=p.message WHERE p.actor=? AND m.expires>? AND m.hidden=0',id,now()),directMessageReactions:await rows(db,'SELECT r.message,r.emoji,r.created FROM dm_reactions r JOIN direct_messages m ON m.id=r.message WHERE r.actor=? AND m.expires>?',id,now()),bookmarks:await rows(db,'SELECT post,created FROM bookmarks WHERE actor=?',id),following:await rows(db,'SELECT target,created FROM following WHERE actor=?',id),followers:await rows(db,'SELECT actor,created FROM following WHERE target=?',id),followRequests:await rows(db,'SELECT actor,target,created FROM follow_requests WHERE actor=? OR target=?',id,id),connectionCode:await first(db,'SELECT created,expires FROM connection_codes WHERE target=? AND expires>?',id,now()),blocks:await rows(db,'SELECT target FROM blocks WHERE actor=?',id),reports:await rows(db,'SELECT id,target_type,target_id,reason,status,created FROM reports WHERE reporter=?',id),legal_notices:await rows(db,'SELECT id,kind,name,email,location,explanation,status,resolution,created,reviewed FROM legal_notices WHERE reporter=?',id),moderation:await rows(db,'SELECT * FROM moderation_actions WHERE recipient=?',id),note:'Media links require your signed-in account and are restricted to your own media. Expired and hidden media are not available through these links; use the privacy contact if you need other retained information.'});
 }
 if(path.startsWith('/media/export/voice/')&&method==='GET')return voiceMedia(request,env,me,admin,{exporting:true});
 if(path.startsWith('/media/export/scrapbook/')&&method==='GET')return scrapbookMedia(request,env,me,admin,{exporting:true});
 if(path.startsWith('/media/export/art/')&&method==='GET'){
  const asset=path.split('/').pop(),a=validId(asset)&&await first(db,'SELECT * FROM custom_art WHERE id=? AND owner=?',asset,id);
  if(!a||!env.BUCKET)return err('Artwork unavailable.',404);
  if(await limited(db,id,'art-export',60))return err('Please wait before opening more artwork.',429);
  const object=await env.BUCKET.get(a.object_key);if(!object)return err('Artwork unavailable.',404);
  return new Response(object.body,{headers:{...headers,'content-type':a.format==='g'?'image/gif':'image/png','content-disposition':'attachment','cache-control':'private, no-store'}});
 }
 if(path.startsWith('/media/export/carousel/')&&method==='GET'){
  const m=path.match(/^\/media\/export\/carousel\/([1-5])\/([a-f0-9-]{36})$/);
  if(!m||!env.BUCKET||!await first(db,'SELECT 1 FROM posts WHERE id=? AND author=? AND hidden=0',m[2],id))return err('Not found.',404);
  const position=Number(m[1]),key=await carouselKey(db,m[2],position);
  if(!key)return err('Not found.',404);const o=await env.BUCKET.get(key);
  if(!o||!await first(db,'SELECT 1 FROM posts WHERE id=? AND author=? AND hidden=0',m[2],id))return err('Not found.',404);
  return new Response(o.body,{headers:{...headers,'content-type':o.httpMetadata?.contentType||'image/jpeg','cache-control':'private, no-store','content-disposition':'attachment'}});
 }
 if(path.startsWith('/media/export/')&&method==='GET'){const m=path.match(/^\/media\/export\/(avatar|banner|post|story|reel)\/([a-f0-9-]{36})$/);if(!m||!env.BUCKET)return err('Not found.',404);let key;if(m[1]==='avatar'&&m[2]===id)key=me.avatar_key;else if(m[1]==='banner'&&m[2]===id)key=me.banner_key;else if(m[1]==='post')key=(await first(db,'SELECT image_key FROM posts WHERE id=? AND author=? AND hidden=0',m[2],id))?.image_key;else if(m[1]==='story')key=(await first(db,'SELECT image_key FROM stories WHERE id=? AND author=? AND hidden=0 AND expires>?',m[2],id,now()))?.image_key;else if(m[1]==='reel'){key=(await first(db,'SELECT r.object_key FROM reels r JOIN posts p ON p.id=r.post WHERE r.post=? AND p.author=? AND p.hidden=0',m[2],id))?.object_key;if(key&&await limited(db,id,'reel-export',20))return err('Please wait before downloading more clips.',429);}if(!key)return err('Not found.',404);const o=await env.BUCKET.get(key);if(!o)return err('Not found.',404);return new Response(o.body,{headers:{...headers,'content-type':m[1]==='reel'?'video/mp4':o.httpMetadata?.contentType||'image/jpeg','cache-control':'private, no-store','content-disposition':'attachment'}});}
 if(!['/api/account','/api/safety'].includes(path)&&!path.startsWith('/api/appeal/')&&!accepted(me)){
  let ownMedia=false;
  if(method==='GET'&&path.startsWith('/media/')){
   const target=path.split('/').pop();
   if(path.startsWith('/media/avatar/')||path.startsWith('/media/banner/'))ownMedia=target===id;
   else if(path.startsWith('/media/story/'))ownMedia=!!await first(db,'SELECT 1 FROM stories WHERE id=? AND author=? AND expires>?',target,id,now());
   else ownMedia=!!await first(db,'SELECT 1 FROM posts WHERE id=? AND author=?',target,id);
  }
  if(!ownMedia)return err('Review the updated terms and confirm you are 18 or older before using JourStory.',403);
 }

 if(path==='/api/preferences/sensitive-profile'&&method==='POST'){
  const d=await body(request);
  if(typeof d.active!=='boolean'||Object.keys(d).some(k=>!['active'].includes(k)))return err('Choose a valid sensitive-profile setting.');
  if(await limited(db,id,'sensitive-profile',20))return err('Please wait before changing the setting again.',429);
  await run(db,'UPDATE profiles SET sensitive_profile=? WHERE id=? AND auth_id=?',d.active,id,auth);
  return json({sensitive_profile:d.active});
 }
 if(['/api/teen-safe/profile','/api/teen-safe/posts','/api/moderation/teen-safe','/api/moderation/teen-reports','/api/moderation/teen-photos'].includes(path))return protectedSafetyRoute(request,env,me,verifiedOwner(identity,env,admin),{first,rows,run,json,err,body});
 if(path==='/api/moderation/teen-enrollment')return protectedManualReview(request,env,me,verifiedOwner(identity,env,admin),{first,rows,run,json,err,body});
 if(path==='/api/teen-invites'||path==='/api/moderation/teen-invites')return protectedInviteRoute(request,env,me,verifiedOwner(identity,env,admin),{first,rows,run,json,err,body});
 if(path==='/api/profile-shelves')return shelvesRoute(request,env,me,TERMS_VERSION,{body,limited});
 if(path==='/api/voice/owner')return voiceControl(request,env,verifiedOwner(identity,env,admin),{body});
 if(path.startsWith('/media/voice-report/')&&method==='GET')return voiceMedia(request,env,me,verifiedOwner(identity,env,admin),{reports:true});
 if(path.startsWith('/media/voice/')&&method==='GET')return voiceMedia(request,env,me,admin);
 if(path==='/api/birthday'||path==='/api/birthday/today')return birthdayRoute(request,env,me,{body});
 if(path==='/api/presence/preference'||path==='/api/presence/sync')return presenceRoute(request,env,me,TERMS_VERSION,{body});
 if(path==='/api/scrapbooks'||path.startsWith('/api/scrapbooks/'))return scrapbookRoute(request,env,me,TERMS_VERSION,{body,imageBytes});
 if(path.startsWith('/media/scrapbook-report/')&&method==='GET')return scrapbookMedia(request,env,me,admin,{reports:true});
 if(path.startsWith('/media/scrapbook/')&&method==='GET')return scrapbookMedia(request,env,me,admin);
 if(path==='/api/status-bubble'&&method==='POST'){
  if(env.JOURSTORY_COMMUNITY_PAUSED||!await discoveryOpen(db))return err('Status bubbles are not available in the current beta.',403);
  const d=await body(request),content=statusSafeText(d.text),emoji=d.emoji;
  if(d.sensitive!==undefined&&typeof d.sensitive!=='boolean')return err('Choose a valid sensitive-content setting.');
  if(content===null||typeof emoji!=='string'||!statusEmojis.has(emoji)||(!content&&!emoji)||typeof d.duration!=='string'||!Object.hasOwn(statusDurations,d.duration)||d.shareWithFollowers!==true||!sharingReviewed(d))return err('Choose a short status, emoji and expiry, then review what your approved followers can see.');
  if(await limited(db,id,'status-bubble',12))return err('Please wait before changing your status again.',429);
  const t=now(),duration=statusDurations[d.duration],statusId=uid();
  // Fresh revision ID ensures a report on older text never removes its replacement.
  await run(db,'INSERT INTO profile_statuses(profile_id,id,body,emoji,created,expires,sensitive) VALUES(?,?,?,?,?,?,?) ON CONFLICT(profile_id) DO UPDATE SET id=excluded.id,body=excluded.body,emoji=excluded.emoji,created=excluded.created,expires=excluded.expires,hidden=0,sensitive=excluded.sensitive',id,statusId,content,emoji,t,duration===null?null:t+duration,d.sensitive===true);
  return json({status:await statusFor(db,env,id,id)},201);
 }
 if(path.startsWith('/api/status-bubble/')&&method==='GET'){
  const target=path.split('/').pop();
  if(!validId(target)||await unavailable(db,id,target)||!await first(db,'SELECT 1 WHERE approved_viewer(?,?)',id,target))return err('Status is unavailable.',404);
  return json({status:await statusFor(db,env,id,target,false,url.searchParams.get('reveal'))});
 }
 if(path==='/api/edit-reviews'||path.startsWith('/api/edit-reviews/'))return postEditReviewsRoute(request,env,me);
 if(path==='/api/notification-preferences'||path.startsWith('/api/profile-bell/'))return bellRoute(request,env,me,body);
 if(path.startsWith('/api/push/'))return pushRoute(request,env,me,TERMS_VERSION,verifiedOwner(identity,env,admin));
 if(path==='/api/youtube/live'&&method==='GET'){
  if(!await discoveryOpen(db))return json({items:[]});
  return json({items:await youtubeNow(db,id)});
 }
 if(path==='/api/youtube/preference'&&method==='POST'){
  const d=await body(request);
  if(d.enabled!==true||d.consent!==true||!await discoveryOpen(db))return err('Confirm optional adult mutual-only video sharing.',403);
  if(await limited(db,id,'youtube-pref',12))return err('Please wait before changing the setting again.',429);
  await run(db,'UPDATE profiles SET youtube_share_enabled=true,youtube_consent_at=? WHERE id=? AND auth_id=?',now(),id,auth);
  return json({enabled:true});
 }
 if(path==='/api/youtube/activity'&&method==='POST'){
  const d=await body(request);
  if(!me.youtube_share_enabled||!await discoveryOpen(db)||me.sensitive_profile)return err('Enable watching activity and turn off sensitive-profile sharing before choosing a public video.',403);
  if(d.publicReviewed!==true||typeof d.videoId!=='string'||!/^[A-Za-z0-9_-]{11}$/.test(d.videoId)||![15,30,60].includes(d.minutes))return err('Choose a public YouTube video and sharing duration.');
  const title=safeText(d.title??'',100);if(title===null)return err('Use a title of up to 100 characters.');
  if(await limited(db,id,'youtube-share',15))return err('Please wait before sharing another video.',429);
  const t=now();
  const current=await first(db,'SELECT youtube_share_enabled,sensitive_profile,privacy_paused_at FROM profiles WHERE id=? FOR UPDATE',id);
  if(!current?.youtube_share_enabled||current.sensitive_profile||current.privacy_paused_at)return err('Watching activity is no longer available.',403);
  const result=await run(db,`INSERT INTO youtube_now(profile_id,video_id,title,created,expires)
   SELECT id,?,?,?,? FROM profiles WHERE id=? AND youtube_share_enabled AND NOT sensitive_profile AND privacy_paused_at IS NULL
   ON CONFLICT(profile_id) DO UPDATE SET video_id=excluded.video_id,title=excluded.title,created=excluded.created,expires=excluded.expires`,d.videoId,title,t,t+d.minutes*60000,id);
  if(!result.meta?.changes)return err('Watching activity is no longer available.',403);
  return json({ok:true});
 }
 if(path.startsWith('/api/spotify/'))return spotifyRoute(request,env,me,TERMS_VERSION);
 if(path==='/api/view-receipts'&&method==='GET')return json({enabled:receiptEnabled(me),version:RECEIPT_VERSION});
 if(path==='/api/view-receipts'&&method==='POST'){
  const d=await body(request);if(d.consent!==true||d.version!==RECEIPT_VERSION)return err('Review and explicitly enable optional view receipts.');
  await run(db,'UPDATE profiles SET receipt_consent_at=?,receipt_consent_version=? WHERE id=?',now(),RECEIPT_VERSION,id);return json({enabled:true});
 }
 const receiptRoute=path.match(/^\/api\/view-receipts\/(post|story)\/([a-f0-9-]{36})$/);
 if(receiptRoute){
  const [,kind,target]=receiptRoute,isPost=kind==='post',item=isPost?await canSee(db,id,target):await visibleStory(db,id,target);
  if(!item)return err('This item is unavailable.',404);
  if(method==='GET'){
   if(item.author!==id)return err('Only the author can view receipts.',403);
   const viewers=isPost?await rows(db,`SELECT v.handle FROM post_view_receipts r JOIN profiles v ON v.id=r.viewer WHERE r.post=? AND r.viewed_at>? AND v.receipt_consent_at IS NOT NULL AND v.receipt_consent_version=? AND v.age_confirmed=1 AND v.accepted_version=? AND member_visible(?,r.viewer) AND post_visible(r.viewer,r.post) ORDER BY v.handle`,target,now()-30*DAY,RECEIPT_VERSION,TERMS_VERSION,id):await rows(db,`SELECT v.handle FROM story_view_receipts r JOIN profiles v ON v.id=r.viewer WHERE r.story=? AND v.receipt_consent_at IS NOT NULL AND v.receipt_consent_version=? AND v.age_confirmed=1 AND v.accepted_version=? AND member_visible(?,r.viewer) AND story_visible(r.viewer,r.story) ORDER BY v.handle`,target,RECEIPT_VERSION,TERMS_VERSION,id);
   return json({viewers, count:viewers.length});
  }
  if(method==='POST'){
   if(item.author===id)return json({recorded:false});
   const seenRevision=isPost?(await body(request)).revision:undefined;
   if(isPost){const locked=await lockPostEdit(db,target);if(!locked||!postRevisionMatches(locked,seenRevision))return json({recorded:false});}
   const pref=await first(db,'SELECT receipt_consent_at,receipt_consent_version FROM profiles WHERE id=? FOR UPDATE',id);if(!receiptEnabled(pref))return json({recorded:false});
   if(await limited(db,id,'view-receipt',180))return err('Please slow down.',429);
   await lockPair(db,id,item.author);
   const fresh=isPost?await canSee(db,id,target):await visibleStory(db,id,target);if(!fresh||!await first(db,'SELECT 1 WHERE member_visible(?,?)',item.author,id))return err('This item is unavailable.',404);
   if(isPost)await run(db,'INSERT INTO post_view_receipts(post,viewer,viewed_at) VALUES(?,?,?) ON CONFLICT(post,viewer) DO NOTHING',target,id,now());else await run(db,'INSERT INTO story_view_receipts(story,viewer,viewed_at) VALUES(?,?,?) ON CONFLICT(story,viewer) DO NOTHING',target,id,now());
   return json({recorded:true});
  }
 }
 if(path==='/api/discoverability'&&method==='POST'){
  const d=await body(request);
  if(typeof d.active!=='boolean')return err('Choose a visibility setting.');
  if(d.active&&(d.informed!==true||!await discoveryOpen(db)))return err('Read the Discover notice first. Discovery is limited to the invited adult beta.');
  await run(db,'UPDATE profiles SET discoverable=? WHERE id=?',d.active,id);
  return json({profile:publicProfile(await first(db,'SELECT *,profile_verified(id) AS verified FROM profiles WHERE id=?',id))});
 }
 if(path==='/api/appearance'&&method==='POST'){
  const d=await body(request),g=d.gradient;
  if(!validGif(d.bannerGif))return err('Choose a GIF from the JourStory library.');
  if(!Array.isArray(g)||![0,2,3].includes(g.length)||g.some(c=>typeof c!=='string'||!/^#[0-9a-fA-F]{6}$/.test(c)))return err('Use the default gradient or exactly two or three valid colours.');
  if(d.banner!==undefined&&d.banner!==null&&typeof d.banner!=='string')return err('Choose a banner image or remove it.');
  if(d.banner&&(!sharingReviewed(d)||!env.BUCKET))return err(env.BUCKET?'Confirm the privacy reminder before uploading a banner.':'Photo storage is not ready.');
  let key=me.banner_key,alt=me.banner_alt||'';
  if(d.banner===null){key=null;alt='';}
  else if(d.banner!==undefined||d.bannerAlt!==undefined){
   alt=safeText(d.bannerAlt||'',220);if(alt===null||((d.banner||key)&&!alt))return err('Describe the banner image for accessibility (up to 220 characters).');if(!d.banner&&!key)alt='';
  }
  if(await limited(db,id,'appearance',12))return err('Please wait before changing your appearance again.',429);
  if(d.banner){let img;try{img=imageBytes(d.banner)}catch(error){return err(error.message)}key='banners/'+uid();await env.BUCKET.put(key,img.bytes,{httpMetadata:{contentType:img.mime}})}
  try{await run(db,'UPDATE profiles SET profile_gradient=?,banner_key=?,banner_alt=?,banner_gif=? WHERE id=?',g.map(c=>c.toLowerCase()).join(','),key,alt,d.bannerGif===undefined?(me.banner_gif||null):d.bannerGif,id)}catch(error){if(d.banner&&key)await run(db,'INSERT OR IGNORE INTO media_cleanup_queue(object_key,queued) VALUES(?,?)',key,now());throw error}
  return json({profile:publicProfile(await first(db,'SELECT *,profile_verified(id) AS verified FROM profiles WHERE id=?',id))});
 }
 if(path==='/api/avatar'&&method==='POST'){
  const d=await body(request);if(d.photo&&!sharingReviewed(d))return sharingError();if(d.photo!==null&&typeof d.photo!=='string')return err('Choose a photo or remove it.');
  if(d.photo&&!env.BUCKET)return err('Photo storage is not ready.',503);
  if(await limited(db,id,'avatar',4))return err('Please wait before changing your photo again.',429);
  let key=null;
  if(d.photo){let img;try{img=imageBytes(d.photo)}catch(error){return err(error.message)}key='avatars/'+uid();await env.BUCKET.put(key,img.bytes,{httpMetadata:{contentType:img.mime}})}
  try{await run(db,'UPDATE profiles SET avatar_key=? WHERE id=?',key,id)}catch(error){if(key)await run(db,'INSERT OR IGNORE INTO media_cleanup_queue(object_key,queued) VALUES(?,?)',key,now());throw error}
  return json({profile:publicProfile(await first(db,'SELECT *,profile_verified(id) AS verified FROM profiles WHERE id=?',id))});
 }
 const pollRoute=path.match(/^\/api\/poll\/([a-f0-9-]{36})(?:\/(vote|voters))?$/);
 if(pollRoute){
  const [,pid,action]=pollRoute;
  let p=await first(db,'SELECT * FROM polls WHERE id=? AND poll_visible(?,id)',pid,id);
  if(!p)return err('This poll is unavailable.',404);
  if(action==='vote'&&method==='POST'){
   const d=await body(request);
   await lockPair(db,id,p.owner);
   if(p.post)await lockPostEdit(db,p.post);else await first(db,'SELECT id FROM stories WHERE id=? FOR UPDATE',p.story);
   p=await first(db,'SELECT * FROM polls WHERE id=? AND poll_visible(?,id) FOR UPDATE',pid,id);
   if(!p)return err('This poll is unavailable.',404);
   if(p.owner===id)return err('Poll authors cannot vote in their own poll.',403);
   if(Number(p.closes)<=now())return err('Voting has closed.',409);
   if(p.post){const fresh=await canSee(db,id,p.post);if(!fresh||!postRevisionMatches(fresh,d.revision))return err('This post has changed. Refresh first.',409);}
   if(d.visibility!==p.visibility||d.acknowledged!==true)return err('Review who can see your answer before voting.');
   if(d.position!==null&&(!Number.isInteger(d.position)||d.position<1||d.position>5||!await first(db,'SELECT 1 FROM poll_options WHERE poll=? AND position=?',pid,d.position)))return err('Choose a valid option.');
   if(await limited(db,id,'poll-vote',60))return err('Please slow down your voting.',429);
   if(d.position===null)await run(db,'DELETE FROM poll_votes WHERE poll=? AND voter=?',pid,id);
   else{await run(db,'INSERT INTO poll_votes(poll,voter,position,voted_at) VALUES(?,?,?,?) ON CONFLICT(poll,voter) DO UPDATE SET position=EXCLUDED.position,voted_at=EXCLUDED.voted_at',pid,id,d.position,now());await run(db,'UPDATE polls SET has_voted=true WHERE id=?',pid);}
  }else if(action==='voters'&&method==='GET'){
   if(p.owner!==id||p.visibility!=='visible')return err('This voter list is private.',403);
   return json({voters:p.purge_at<=now()?[]:await rows(db,'SELECT u.handle,v.position FROM poll_votes v JOIN profiles u ON u.id=v.voter WHERE v.poll=? AND poll_visible(v.voter,v.poll) AND member_visible(?,v.voter) ORDER BY v.position,u.handle',pid,id)});
  }else if(action||method!=='GET')return err('Not found.',404);
  const items=await pollCards(db,id,[{id:pid}],p.story?'story':'post');
  if(!items[0]?.poll)return err('This poll is unavailable.',404);
  return json({poll:items[0].poll});
 }
 if(path==='/api/stories'&&method==='GET'){
  const storySocial=await discoveryOpen(db)&&!env.JOURSTORY_COMMUNITY_PAUSED;const replyEnabled=storySocial&&!!me.dm_enabled&&await dmGate(db,env);
  const stories=await pollCards(db,id,await rows(db,`SELECT s.id,s.author,s.body,s.alt,s.created,s.expires,s.audience,s.highlighted,u.sensitive_profile,s.sensitive AS individually_sensitive,(s.sensitive OR u.sensitive_profile) AS sensitive,?::boolean AS interactions_available,CASE WHEN ?::boolean AND s.author<>? THEN EXISTS(SELECT 1 FROM story_likes l WHERE l.story=s.id AND l.actor=?) ELSE false END AS liked,CASE WHEN ?::boolean AND s.author=? THEN (SELECT count(*) FROM story_likes l WHERE l.story=s.id AND story_like_notice_visible(s.author,l.actor,s.id)) ELSE NULL END AS like_count,CASE WHEN ?::boolean AND s.author<>? AND u.dm_enabled AND u.age_confirmed=1 AND u.accepted_version=? AND approved_viewer(s.author,?) THEN true ELSE false END AS can_reply,CASE WHEN s.author=? THEN (SELECT count(*) FROM story_view_receipts r JOIN profiles v ON v.id=r.viewer WHERE r.story=s.id AND v.receipt_consent_at IS NOT NULL AND v.receipt_consent_version=? AND v.age_confirmed=1 AND v.accepted_version=(SELECT policy_version FROM signup_control WHERE slot=1) AND member_visible(s.author,r.viewer) AND story_visible(r.viewer,s.id)) ELSE NULL END AS view_count,(s.image_key IS NOT NULL) AS has_image,u.display_name,u.handle,u.color,profile_verified(u.id) AS verified,(u.avatar_key IS NOT NULL) AS has_avatar FROM stories s JOIN profiles u ON u.id=s.author WHERE s.hidden=0 AND s.expires>? AND story_visible(?,s.id) ORDER BY s.created DESC LIMIT 100`,storySocial,storySocial,id,id,storySocial,id,replyEnabled,id,TERMS_VERSION,id,id,RECEIPT_VERSION,now(),id),'story');
  const reveal=url.searchParams.get('reveal');
  return json({stories:stories.map(s=>!s.sensitive||s.author===id||s.id===reveal?{...s,...(s.sensitive?{sensitiveRevealed:true}:{})}:{...s,sensitiveRevealed:false,body:'',alt:'',has_image:false,has_avatar:s.sensitive_profile?false:s.has_avatar,display_name:s.sensitive_profile?s.handle:s.display_name,color:s.sensitive_profile?'rose':s.color,poll:null})});
 }
 if(path==='/api/stories'&&method==='POST'){
  const d=await body(request);if(!sharingReviewed(d))return sharingError();const text=safeText(d.text||'',550),alt=safeText(d.alt||'',220);
  if(d.sensitive!==undefined&&typeof d.sensitive!=='boolean')return err('Choose a valid sensitive-content setting.');
  let poll;try{poll=parsePoll(d.poll,'story')}catch(e){return err(e.message)}if(poll&&!await discoveryOpen(db))return err('Polls are only available in the private beta.',403);
  if(text===null||alt===null||(!text&&!d.photo&&!poll))return err('Write a short story or choose a photo.');
  if(d.photo&&!alt)return err('Describe the photo for accessibility.');
  const audience=d.audience??'followers',recipients=d.recipients??[];
  if(!['followers','selected'].includes(audience)||!validRecipients(recipients,id)||(audience==='followers'&&(recipients.length||d.circleId!=null))||(audience==='selected'&&(!recipients.length||!d.circleId)))return err('Choose all approved followers or a non-empty JourCircle.');
  if(audience==='selected'&&(!await discoveryOpen(db)||d.audienceConfirmed!==true||!await validateCircleShare(db,id,d.circleId,recipients)||!await reviewRecipients(db,id,recipients)))return err('This circle changed or is no longer available. Review its members before sharing.');
  if(await limited(db,id,'story',4))return err('You can share up to four stories per hour.',429);
  const storyId=uid(),created=now();let key=null;
  if(d.photo){if(!env.BUCKET)return err('Photo storage is not ready.',503);let img;try{img=imageBytes(d.photo)}catch(e){return err(e.message)}key='stories/'+storyId;await env.BUCKET.put(key,img.bytes,{httpMetadata:{contentType:img.mime}})}
  try{await run(db,'INSERT INTO stories(id,author,body,image_key,alt,created,expires,audience,sensitive) VALUES(?,?,?,?,?,?,?,?,?)',storyId,id,text,key,alt,created,created+DAY,audience,d.sensitive===true);for(const recipient of recipients)await run(db,'INSERT INTO story_audience_members(story,recipient) VALUES(?,?)',storyId,recipient);await createPoll(db,'story',storyId,id,poll,created);await bellNotify(db,env,id,'subscribed-story',storyId)}catch(e){if(key)await run(db,'INSERT OR IGNORE INTO media_cleanup_queue(object_key,queued) VALUES(?,?)',key,now());throw e}
  return json({id:storyId},201);
 }
 const storyAction=path.match(/^\/api\/story\/([a-f0-9-]{36})\/(like|likes|reply|highlight)$/);
 if(storyAction){
  const [,sid,action]=storyAction;
  if(!await discoveryOpen(db)||env.JOURSTORY_COMMUNITY_PAUSED)return err('Story interactions are available only in the private beta.',403);
  let story=await visibleStory(db,id,sid);if(!story)return err('This story has expired or is unavailable.',404);
  if(action==='likes'&&method==='GET'){
   if(story.author!==id)return err('Only the author can see story likes.',403);
   return json({likers:await rows(db,'SELECT p.handle FROM story_likes l JOIN profiles p ON p.id=l.actor WHERE l.story=? AND story_like_notice_visible(?,l.actor,l.story) ORDER BY l.created DESC,p.handle',sid,id)});
  }
  if(method!=='POST')return err('Not found.',404);
  const d=await body(request);
  if(action==='highlight'){
   if(story.author!==id)return err('Only the author can highlight this story.',403);
   if(d.confirm!==true)return err('Confirm the 48-hour visibility and frozen audience first.');
   story=await first(db,'SELECT * FROM stories WHERE id=? AND author=? AND hidden=0 AND expires>? FOR UPDATE',sid,id,now());
   if(!story)return err('This story has expired or is unavailable.',404);
   if(story.highlighted)return json({highlighted:true,expires:story.expires});
   // Snapshot the currently eligible approved followers; selected-circle grants are already frozen.
   // Lock the following rows so revocation cannot leave a stale grant in a concurrent transaction.
   if(story.audience==='followers'){
    await run(db,`INSERT INTO story_audience_members(story,recipient) SELECT ?,f.actor FROM following f JOIN profiles p ON p.id=f.actor WHERE f.target=? AND p.age_confirmed=1 AND p.accepted_version=? AND member_visible(?,f.actor) AND member_visible(f.actor,?) FOR KEY SHARE OF f ON CONFLICT DO NOTHING`,sid,id,TERMS_VERSION,id,id);
   }
   const expiry=Number(story.created)+2*DAY;
   await run(db,'UPDATE stories SET highlighted=true,expires=? WHERE id=?',expiry,sid);
   // Original voting/retention promise is 24h; extending story visibility never prolongs ballots.
   return json({highlighted:true,expires:expiry});
  }
  if(story.author===id)return err('You cannot like or reply to your own story.',403);
  if(action!=='like'&&action!=='reply')return err('Not found.',404);
  await lockPair(db,id,story.author);
  story=await first(db,'SELECT * FROM stories WHERE id=? AND hidden=0 AND expires>? AND story_visible(?,id) FOR UPDATE',sid,now(),id);
  if(!story||!await first(db,'SELECT 1 WHERE member_visible(?,?)',story.author,id))return err('This story has expired or is unavailable.',404);
  if(action==='like'){
   if(typeof d.active!=='boolean'||(d.active&&d.acknowledged!==true))return err('Choose whether to like the story. Only the author will see your username.');
   if(await limited(db,id,'story-like',60))return err('Please slow down your interactions.',429);
   if(d.active){
    await run(db,'INSERT INTO story_likes(story,actor,created) VALUES(?,?,?) ON CONFLICT DO NOTHING',sid,id,now());
    await run(db,"INSERT INTO notices(id,target,actor,kind,story,created) VALUES(?,?,?,'story-like',?,?) ON CONFLICT DO NOTHING",uid(),story.author,id,sid,now());
   }else{
    await run(db,'DELETE FROM story_likes WHERE story=? AND actor=?',sid,id);
    await run(db,"DELETE FROM notices WHERE story=? AND actor=? AND kind='story-like'",sid,id);
   }
   return json({liked:d.active});
  }
  const text=safeText(d.text??'',1000);
  if(!text||!sharingReviewed(d))return err('Write up to 1,000 characters and check the privacy reminder.');
  if(/https?:\/\/|www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|nl|io|gg)\b/i.test(text))return err('Links are not supported in private beta messages.');
  if(!me.dm_enabled||!await dmGate(db,env)||!await dmPeer(db,id,story.author))return err('Both of you must mutually follow each other and enable private messaging to reply.',403);
  if(await limited(db,id,'dm-send',40)||await limited(db,id,'dm-minute',8,60000))return err('Please slow down and try again later.',429);
  const t=now();
  await run(db,'INSERT INTO direct_messages(id,author,recipient,body,created,expires,is_story_reply,story_reply_to) VALUES(?,?,?,?,?,?,true,?)',uid(),id,story.author,text,t,t+30*DAY,sid);
  await dmSignal(db,env,id,story.author);return json({ok:true},201);
 }
 if(path.startsWith('/api/story/')&&method==='DELETE'){
  const storyId=path.split('/').pop(),story=await first(db,'SELECT * FROM stories WHERE id=? AND author=?',storyId,id);if(!story)return err('Story is unavailable.',404);
  await run(db,'DELETE FROM stories WHERE id=? AND author=?',storyId,id);return json({ok:true});
 }
 if(path.startsWith('/media/banner/')&&method==='GET'){
  const target=path.split('/').pop();if(!validId(target)||!(await connectionState(db,id,target)).approved)return err('Not found.',404);
  const u=await first(db,'SELECT banner_key,sensitive_profile FROM profiles WHERE id=?',target);if(!u?.banner_key||!env.BUCKET||(u.sensitive_profile&&target!==id&&url.searchParams.get('reveal')!=='sensitive'))return err('Not found.',404);
  const o=await env.BUCKET.get(u.banner_key);if(!o)return err('Not found.',404);
  return new Response(o.body,{headers:{...headers,'content-type':o.httpMetadata?.contentType||'image/jpeg','cache-control':'private, no-store'}});
 }
 if(path.startsWith('/media/avatar/')&&method==='GET'){
  const target=path.split('/').pop();if(!validId(target)||(!(await connectionState(db,id,target)).approved&&!await discoverableTo(db,id,target)))return err('Not found.',404);
  const u=await first(db,'SELECT avatar_key,sensitive_profile FROM profiles WHERE id=?',target);if(!u?.avatar_key||!env.BUCKET||(u.sensitive_profile&&target!==id&&url.searchParams.get('reveal')!=='sensitive'))return err('Not found.',404);
  const o=await env.BUCKET.get(u.avatar_key);if(!o)return err('Not found.',404);
  return new Response(o.body,{headers:{...headers,'content-type':o.httpMetadata?.contentType||'image/jpeg','cache-control':'private, no-store'}});
 }
 if(path.startsWith('/media/story/')&&method==='GET'){
  const storyId=path.split('/').pop(),story=validId(storyId)&&await visibleStory(db,id,storyId);if(!story?.image_key||!env.BUCKET)return err('Story has expired or is unavailable.',404);
  const o=await env.BUCKET.get(story.image_key);if(!o)return err('Not found.',404);
  return new Response(o.body,{headers:{...headers,'content-type':o.httpMetadata?.contentType||'image/jpeg','cache-control':'private, no-store'}});
 }
 if(path==='/api/reel-collections'||path.startsWith('/api/reel-collections/')){
  const available=!env.JOURSTORY_COMMUNITY_PAUSED&&!!(await first(db,'SELECT reels_ready() AS ready'))?.ready;
  const collectionRoute=path.match(/^\/api\/reel-collections\/([a-f0-9-]{36})(?:\/items\/([a-f0-9-]{36}))?$/);
  if(path==='/api/reel-collections'&&method==='GET'){
   const reel=url.searchParams.get('reel');
   if(reel!==null&&(!available||!await reelCollectionVisible(db,id,reel)))return err('Clip unavailable.',404);
   return json({available,collections:await reelCollectionList(db,id,available,reel)});
  }
  if(path==='/api/reel-collections'&&method==='POST'){
   const d=await body(request),name=safeText(d.name,40),reel=d.reelId??null;
   if(!name||/[\u0000-\u001f\u007f]/.test(name))return err('Enter a collection name between 1 and 40 characters.');
   if(reel!==null&&(!available||!await reelCollectionVisible(db,id,reel,true)))return err('Clip unavailable.',404);
   await reelCollectionLock(db,id);
   if(await limited(db,id,'reel-collection-write',100))return err('Please slow down and try again later.',429);
   if(await first(db,'SELECT 1 FROM reel_collections WHERE owner=? AND lower(name)=lower(?)',id,name))return err('You already have a collection with that name.',409);
   if(Number((await first(db,'SELECT count(*) AS n FROM reel_collections WHERE owner=?',id)).n)>=20)return err('You can keep up to 20 private video collections.',429);
   const cid=uid(),t=now();
   await run(db,'INSERT INTO reel_collections(id,owner,name,created,updated) VALUES(?,?,?,?,?)',cid,id,name,t,t);
   if(reel!==null)await run(db,'INSERT INTO reel_collection_items(collection,owner,post,created) VALUES(?,?,?,?)',cid,id,reel,t);
   return json({id:cid},201);
  }
  if(!collectionRoute)return err('Collection unavailable.',404);
  const [,cid,reel]=collectionRoute;
  const c=await first(db,'SELECT id,name,created,updated FROM reel_collections WHERE owner=? AND id=?',id,cid);
  if(!c)return err('Collection unavailable.',404);
  if(!reel&&method==='GET'){
   const items=available?await rows(db,`SELECT p.id,CASE WHEN u.sensitive_profile OR p.sensitive THEN 'Sensitive content' ELSE p.body END AS body,CASE WHEN u.sensitive_profile OR p.sensitive THEN '' ELSE p.alt END AS alt,u.handle,r.seconds,i.created AS added
    FROM reel_collection_items i JOIN reels r ON r.post=i.post JOIN posts p ON p.id=i.post JOIN profiles u ON u.id=p.author
    WHERE i.owner=? AND i.collection=? AND post_visible(?,p.id) ORDER BY i.created DESC,p.id`,id,cid,id):[];
   return json({collection:c,available,items});
  }
  if(!reel&&method==='DELETE'){
   await run(db,'DELETE FROM reel_collections WHERE owner=? AND id=?',id,cid);return json({ok:true});
  }
  if(!reel&&method==='POST'){
   const d=await body(request),name=safeText(d.name,40);
   if(!name||/[\u0000-\u001f\u007f]/.test(name))return err('Enter a collection name between 1 and 40 characters.');
   await reelCollectionLock(db,id);
   if(await limited(db,id,'reel-collection-write',100))return err('Please slow down and try again later.',429);
   if(await first(db,'SELECT 1 FROM reel_collections WHERE owner=? AND lower(name)=lower(?) AND id<>?',id,name,cid))return err('You already have a collection with that name.',409);
   const changed=await run(db,'UPDATE reel_collections SET name=?,updated=? WHERE owner=? AND id=?',name,now(),id,cid);
   if(!changed.meta?.changes)return err('Collection unavailable.',404);return json({ok:true});
  }
  if(reel&&method==='POST'){
   const d=await body(request);
   if(typeof d.active!=='boolean')return err('Choose whether to save this clip.');
   if(!d.active){await run(db,'DELETE FROM reel_collection_items WHERE collection=? AND owner=? AND post=?',cid,id,reel);return json({saved:false})}
   if(!available||!await reelCollectionVisible(db,id,reel,true))return err('Clip unavailable.',404);
   await reelCollectionLock(db,id);
   if(!await first(db,'SELECT 1 FROM reel_collections WHERE owner=? AND id=? FOR UPDATE',id,cid))return err('Collection unavailable.',404);
   if(await first(db,'SELECT 1 FROM reel_collection_items WHERE collection=? AND owner=? AND post=?',cid,id,reel))return json({saved:true});
   if(await limited(db,id,'reel-collection-write',100))return err('Please slow down and try again later.',429);
   if(Number((await first(db,'SELECT count(*) AS n FROM reel_collection_items WHERE owner=? AND collection=?',id,cid)).n)>=30)return err('You can save up to 30 clips per collection.',429);
   await run(db,'INSERT INTO reel_collection_items(collection,owner,post,created) VALUES(?,?,?,?)',cid,id,reel,now());
   return json({saved:true});
  }
  return err('Collection unavailable.',404);
 }
 if(path==='/api/reels'&&method==='GET'){
  const ready=!!(await first(db,'SELECT reels_ready() AS ready'))?.ready&&!env.JOURSTORY_COMMUNITY_PAUSED;
  const control=await first(db,'SELECT enabled,reviewed_at FROM reel_control WHERE slot=1');
  const own=await rows(db,'SELECT p.id,p.body,p.created,p.hidden,r.seconds,r.repost_allowed FROM reels r JOIN posts p ON p.id=r.post WHERE p.author=? ORDER BY p.created DESC',id);
  const offset=Math.max(0,Math.min(reelLimits.globalCount,Number(url.searchParams.get('offset'))||0));
  return json({available:ready,enabled:!!control?.enabled,limits:reelLimits,own,posts:ready?await postRows(db,id,'AND EXISTS(SELECT 1 FROM reels WHERE post=p.id)',[],offset,'reels'):[]});
 }
 if(path==='/api/reels/owner'&&method==='POST'&&admin){
  const d=await body(request);
  if(typeof d.enabled!=='boolean')return err('Choose whether to enable clips.');
  if(d.enabled){
   const g=await first(db,'SELECT mode,instant_operated,community_paused,controller_reviewed_at,controller_review_version,policy_version,safety_checked_at FROM signup_control WHERE slot=1');
   if(d.reviewed!==true||d.monitor!==true||d.bounds!==true||!g||g.mode!=='invite'||g.instant_operated||g.community_paused||env.JOURSTORY_COMMUNITY_PAUSED||!g.controller_reviewed_at||g.controller_review_version!==g.policy_version||!g.safety_checked_at||g.safety_checked_at<=now()-DAY)return err('Complete the current invited-adult beta review and daily safety check, and confirm the video risks and usage limits.',403);
  }
  await run(db,'UPDATE reel_control SET enabled=?,reviewed_at=? WHERE slot=1',d.enabled,d.enabled?now():null);return json({ok:true});
 }
 if(path==='/api/reels'&&method==='POST'){
  if(env.JOURSTORY_COMMUNITY_PAUSED||!(await first(db,'SELECT reels_ready() AS ready'))?.ready)return err('Short clips are paused in the private beta.',403);
  const d=await body(request,17000000),text=safeText(d.text??'',800),alt=safeText(d.alt??'',220);
  if(!sharingReviewed(d)||d.videoReviewed!==true||d.audienceConfirmed!==true||text===null||!alt)return err('Describe the video and confirm the private audience, content rights and privacy reminder.');
  if(!env.BUCKET)return err('Private video storage is unavailable.',503);
  if(await limited(db,id,'reel-upload',3))return err('Please wait before uploading more clips.',429);
  let clip;try{clip=reelBytes(d.video)}catch{return err('Choose a standard, non-fragmented H.264 MP4 (optional AAC sound), up to 60 seconds, 1080p and 12 MiB. Export a small MP4 if your camera format is unsupported.')}
  // Serialize all video quota changes; the storage adapter also checks physical object bytes.
  await first(db,'SELECT pg_advisory_xact_lock(4921290004)');
  const totals=await first(db,'SELECT count(*) AS total,count(*) FILTER(WHERE p.author=?) AS own,COALESCE(sum(r.bytes),0) AS bytes FROM reels r JOIN posts p ON p.id=r.post',id);
  if(Number(totals.own)>=reelLimits.memberCount)return err('Your '+reelLimits.memberCount+'-clip limit is reached. Delete one of your clips before sharing another.',429);
  if(Number(totals.total)>=reelLimits.globalCount)return err('The shared beta limit of '+reelLimits.globalCount+' clips is reached. A slot must become available before sharing another.',429);
  if(Number(totals.bytes)+clip.bytes.length>reelLimits.storageBytes)return err('Private clip storage is full; remove unused clips and wait for cleanup.',507);
  const postId=uid(),key='reels/'+postId;
  await env.BUCKET.put(key,clip.bytes,{httpMetadata:{contentType:'video/mp4'}});
  try{await run(db,'INSERT INTO posts(id,author,body,alt,created,audience) VALUES(?,?,?,?,?,?)',postId,id,text,alt,now(),'followers');await run(db,'INSERT INTO reels(post,object_key,bytes,seconds,repost_allowed) VALUES(?,?,?,?,?)',postId,key,clip.bytes.length,clip.seconds,d.repostAllowed===true);await syncMentions(db,id,'post',postId,text,postId);await bellNotify(db,env,id,'subscribed-post',postId)}catch(error){try{await env.BUCKET.delete(key)}catch{}throw error}
  return json({id:postId},201);
 }
 const repostRoute=path.match(/^\/api\/reels\/([a-f0-9-]{36})\/(repost|repost-permission)$/);
 if(repostRoute&&method==='POST'){
  const [,pid,action]=repostRoute,d=await body(request);
  if(typeof d.active!=='boolean')return err('Choose a repost setting.');
  if(action==='repost'&&!d.active){await run(db,'DELETE FROM reel_reposts WHERE post=? AND actor=?',pid,id);return json({reposted:false});}
  const original=await first(db,'SELECT p.author FROM posts p JOIN reels r ON r.post=p.id WHERE p.id=? AND (p.author=? OR post_visible(?,p.id))',pid,id,id);
  if(!original)return err('Clip unavailable.',404);
  await lockPair(db,id,original.author);
  const reel=await first(db,'SELECT p.*,r.repost_allowed FROM posts p JOIN reels r ON r.post=p.id WHERE p.id=? FOR UPDATE OF p,r',pid);
  if(!reel)return err('Clip unavailable.',404);
  if(action==='repost-permission'){
   if(reel.author!==id)return err('Only the original creator can change repost permission.',403);
   if(d.active&&(d.reviewed!==true||!await first(db,'SELECT 1 WHERE post_visible(?,?)',id,pid)))return err('Review who can see reposts before enabling them.',403);
   await run(db,'UPDATE reels SET repost_allowed=? WHERE post=?',d.active,pid);
   return json({repostAllowed:d.active});
  }
  if(reel.author===id||!reel.repost_allowed||d.reviewed!==true||!postRevisionMatches(reel,d.revision)||!await first(db,'SELECT 1 WHERE post_visible(?,?)',id,pid))return err('This clip cannot be reposted. Refresh and check its permission.',409);
  if(await limited(db,id,'reel-repost',20))return err('Please slow down and try again later.',429);
  const note=typeof d.note==='string'?d.note.trim():'';
  if(note.length>250||note&&!/^@[a-z0-9_]{3,24}(?:\s+@[a-z0-9_]{3,24}){0,4}$/i.test(note))return err('Choose up to five @handles separated by spaces.');
  const inserted=await run(db,'INSERT INTO reel_reposts(post,actor,revision,created,note) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING',pid,id,reel.revision,now(),note);
  if(inserted.meta?.changes)await syncMentions(db,id,'repost',pid,note,pid);
  return json({reposted:true});
 }
 if(path==='/api/art'&&method==='GET'){
  const control=await first(db,'SELECT enabled FROM custom_art_control WHERE slot=1');
  return json({available:await artReady(db,env),enabled:!!control?.enabled,limits:artLimits,assets:await artOwnExport(db,id)});
 }
 if(path==='/api/art/owner'&&method==='POST'&&admin){
  const d=await body(request);if(typeof d.enabled!=='boolean')return err('Choose whether to enable custom artwork.');
  if(d.enabled){
   const g=await first(db,'SELECT mode,instant_operated,community_paused,controller_reviewed_at,controller_review_version,policy_version,safety_checked_at FROM signup_control WHERE slot=1');
   if(d.reviewed!==true||d.monitor!==true||d.bounds!==true||!g||g.mode!=='invite'||g.instant_operated||g.community_paused||env.JOURSTORY_COMMUNITY_PAUSED||!g.controller_reviewed_at||g.controller_review_version!==g.policy_version||!g.safety_checked_at||g.safety_checked_at<=now()-DAY)return err('Complete the adult invitation-beta review and daily safety check, and confirm the artwork risks and limits.',403);
  }
  await run(db,'UPDATE custom_art_control SET enabled=?,reviewed_at=? WHERE slot=1',d.enabled,d.enabled?now():null);return json({ok:true});
 }
 if(path==='/api/art'&&method==='POST'){
  if(!await artReady(db,env))return err('Custom artwork is paused in the private beta.',403);
  if(!env.BUCKET)return err('Private artwork storage is unavailable.',503);
  const d=await body(request,710000),label=safeText(d.label,48);
  if(!label||!['e','s'].includes(d.kind)||d.artReviewed!==true||!sharingReviewed(d))return err('Choose a label, emoji or sticker and confirm rights and privacy.');
  if(await limited(db,id,'art-upload',10))return err('Please slow down artwork uploads.',429);
  let img;try{img=await artBytes(d.image)}catch{return err('Choose a valid PNG or GIF (up to 256 × 256, 512 KiB, 40 frames and 12 seconds).')}
  await first(db,'SELECT pg_advisory_xact_lock(4921290005)');
  const usage=await first(db,'SELECT count(*) FILTER(WHERE owner=?) AS own,COALESCE(sum(bytes),0) AS bytes FROM custom_art',id);
  if(Number(usage.own)>=artLimits.perMember||Number(usage.bytes)+img.bytes.length>artLimits.globalBytes)return err('Artwork library limit reached. Delete an unused item first.',429);
  const aid=uid(),key='art/'+aid,t=now();await env.BUCKET.put(key,img.bytes,{httpMetadata:{contentType:img.format==='g'?'image/gif':'image/png'}});
  try{await run(db,'INSERT INTO custom_art(id,owner,kind,format,label,object_key,bytes,width,height,frames,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',aid,id,d.kind,img.format,label,key,img.bytes.length,img.width,img.height,img.frames,t)}catch(error){try{await env.BUCKET.delete(key)}catch{}throw error}
  return json({id:aid,marker:artMarker({id:aid,kind:d.kind,format:img.format})},201);
 }
 if(path.startsWith('/media/art-report/')&&method==='GET'){
  if(!admin||!env.BUCKET)return err('Artwork unavailable.',404);
  const rid=path.split('/').pop(),a=validId(rid)&&await first(db,'SELECT object_key,format FROM custom_art_reports WHERE report=? AND expires>?',rid,now());
  if(!a)return err('Artwork unavailable.',404);
  if(await limited(db,id,'art-review',60))return err('Please wait before reviewing more artwork.',429);
  const object=await env.BUCKET.get(a.object_key);if(!object)return err('Artwork unavailable.',404);
  return new Response(object.body,{headers:{...headers,'content-type':a.format==='g'?'image/gif':'image/png','content-disposition':'inline','cache-control':'private, no-store'}});
 }
 if(path.startsWith('/media/art/')&&method==='GET'){
  if(!env.BUCKET)return err('Artwork unavailable.',404);
  const asset=path.split('/').pop(),a=validId(asset)&&await artVisible(db,env,id,asset);
  if(!a)return err('Artwork unavailable.',404);
  if(await limited(db,id,'art-view',120))return err('Please wait before opening more artwork.',429);
  const month=new Date(now()).toISOString().slice(0,7);
  const quota=await first(db,'INSERT INTO custom_art_egress(month_utc,bytes) VALUES(?,?) ON CONFLICT(month_utc) DO UPDATE SET bytes=custom_art_egress.bytes+excluded.bytes WHERE custom_art_egress.bytes+excluded.bytes<=? RETURNING bytes',month,a.bytes,artLimits.monthlyBytes);
  if(!quota)return err('Monthly private artwork viewing allowance reached.',429);
  const object=await env.BUCKET.get(a.object_key);if(!object){await run(db,'UPDATE custom_art_egress SET bytes=GREATEST(0,bytes-?) WHERE month_utc=?',a.bytes,month);return err('Artwork unavailable.',404)}
  if(!await artVisible(db,env,id,asset))return err('Artwork unavailable.',404);
  return new Response(object.body,{headers:{...headers,'content-type':a.format==='g'?'image/gif':'image/png','content-disposition':'inline','cache-control':'private, no-store'}});
 }
 if(path.startsWith('/media/reel-report/')&&method==='GET'){
  if(!admin||!env.BUCKET)return err('Not found.',404);
  const reportId=path.split('/').pop();if(!validId(reportId))return err('Not found.',404);
  const r=await first(db,"SELECT v.object_key FROM reports r JOIN reels v ON v.post=r.target_id WHERE r.id=? AND r.target_type='post'",reportId);
  if(!r)return err('Not found.',404);
  if(await limited(db,id,'reel-moderation',20))return err('Please wait before opening more clips.',429);
  const o=await env.BUCKET.get(r.object_key);if(!o)return err('Not found.',404);
  return new Response(o.body,{headers:{...headers,'content-type':'video/mp4','content-disposition':'inline','cache-control':'private, no-store'}});
 }
 if(path.startsWith('/media/reel/')&&method==='GET'){
  if(env.JOURSTORY_COMMUNITY_PAUSED||!env.BUCKET)return err('Not found.',404);
  const postId=path.split('/').pop();if(!validId(postId))return err('Not found.',404);
  const r=await first(db,'SELECT r.object_key,r.bytes FROM reels r JOIN posts p ON p.id=r.post WHERE p.id=? AND post_visible(?,p.id)',postId,id);
  if(!r)return err('Clip is unavailable.',404);
  if(await limited(db,id,'reel-view',20))return err('Please wait before watching more clips.',429);
  // One bounded, private video allowance per UTC month; do not charge quota if a file is missing.
  const month=new Date(now()).toISOString().slice(0,7);
  const quota=await first(db,'INSERT INTO reel_egress(month_utc,bytes) VALUES(?,?) ON CONFLICT(month_utc) DO UPDATE SET bytes=reel_egress.bytes+excluded.bytes WHERE reel_egress.bytes+excluded.bytes<=? RETURNING bytes',month,r.bytes,reelLimits.monthlyBytes);
  if(!quota)return err('This month’s private clip viewing allowance has been reached. Please try next month.',429);
  const o=await env.BUCKET.get(r.object_key);
  if(!o){await run(db,'UPDATE reel_egress SET bytes=GREATEST(0,bytes-?) WHERE month_utc=?',r.bytes,month);return err('Clip is unavailable.',404)}
  // Recheck after slow storage fetch so revocation during request cannot expose a new copy.
  if(!await first(db,'SELECT 1 WHERE post_visible(?,?)',id,postId))return err('Clip is unavailable.',404);
  return new Response(o.body,{headers:{...headers,'content-type':'video/mp4','content-disposition':'inline','cache-control':'private, no-store'}});
 }
 if(path.startsWith('/media/carousel-report/')&&method==='GET'){
  const m=path.match(/^\/media\/carousel-report\/([1-5])\/([a-f0-9-]{36})$/);
  if(!verifiedOwner(identity,env,admin)||!m||!env.BUCKET)return err('Not found.',404);
  const report=await first(db,"SELECT target_id FROM reports WHERE id=? AND target_type='post'",m[2]);
  if(!report)return err('Not found.',404);
  const key=await carouselKey(db,report.target_id,Number(m[1]));
  if(!key)return err('Not found.',404);
  const o=await env.BUCKET.get(key);if(!o||!await first(db,'SELECT 1 FROM posts WHERE id=?',report.target_id))return err('Not found.',404);
  return new Response(o.body,{headers:{...headers,'content-type':o.httpMetadata?.contentType||'image/jpeg','content-disposition':'inline','cache-control':'private, no-store'}});
 }
 if(path.startsWith('/media/carousel/')&&method==='GET'){
  const m=path.match(/^\/media\/carousel\/([1-5])\/([a-f0-9-]{36})$/);
  if(!m||!env.BUCKET||!await canSee(db,id,m[2]))return err('Not found.',404);
  const key=await carouselKey(db,m[2],Number(m[1]));if(!key)return err('Not found.',404);
  const o=await env.BUCKET.get(key);if(!o||!await canSee(db,id,m[2]))return err('Not found.',404);
  return new Response(o.body,{headers:{...headers,'content-type':o.httpMetadata?.contentType||'image/jpeg','content-disposition':'inline','cache-control':'private, no-store'}});
 }
 if(path.startsWith('/media/')&&method==='GET'){
  const postId=path.split('/').pop();if(!validId(postId))return err('Not found.',404);
  const post=await canSee(db,id,postId);if(!post?.image_key||!env.BUCKET)return err('Not found.',404);
  const object=await env.BUCKET.get(post.image_key);if(!object)return err('Not found.',404);
  return new Response(object.body,{headers:{...headers,'content-type':object.httpMetadata?.contentType||'application/octet-stream','content-disposition':'inline','cache-control':'private, no-store'}});
 }
 if(path==='/api/feed/interactions'&&method==='POST'){
  const d=await body(request),ids=d.ids;
  if((d.mode!==undefined&&d.mode!=='global')||!Array.isArray(ids)||ids.length>50||!ids.every(validId)||new Set(ids).size!==ids.length)return err('Choose up to 50 existing posts.');
  // No new posts, content or other members' identity is returned.
  const items=await feedInteractionRows(db,id,ids);
  return json({items:d.mode==='global'?(env.JOURSTORY_COMMUNITY_PAUSED?[]:await globalHypeRows(db,id,items)):items});
 }
 if(path==='/api/feed'&&method==='GET'){
  const mode=url.searchParams.get('mode')||'all', offset=Math.max(0,Math.min(500,Number(url.searchParams.get('offset'))||0));
  const spec=mode==='following'?['AND (p.author=? OR EXISTS(SELECT 1 FROM following f WHERE f.actor=? AND f.target=p.author) OR EXISTS(SELECT 1 FROM post_collaborations c WHERE c.post=p.id AND collab_visible(?,p.id,c.collaborator)))',[id,id,id]]:mode==='saved'?['AND EXISTS(SELECT 1 FROM bookmarks b WHERE b.actor=? AND b.post=p.id)',[id]]:mode==='global'?["AND p.audience='global'",[]]:['',[]];
  const timeline=mode!=='saved'&&mode!=='global';
  const reelFilter=mode==='saved'?'':timeline?' AND (NOT EXISTS(SELECT 1 FROM reels WHERE post=p.id) OR EXISTS(SELECT 1 FROM reel_reposts q WHERE q.post=p.id AND reel_repost_visible(?,q.actor,p.id)))':' AND NOT EXISTS(SELECT 1 FROM reels WHERE post=p.id)';
  const posts=await postRows(db,id,spec[0]+reelFilter,[...spec[1],...(timeline?[id]:[])],offset,timeline?'home':null);
  return json({posts:mode==='global'?(env.JOURSTORY_COMMUNITY_PAUSED?[]:await globalHypeRows(db,id,posts)):posts});
 }
 // Topics are calculated from current authorized post text, never from a global tag index.
 if(path==='/api/topics'&&method==='GET'){
  if(env.JOURSTORY_COMMUNITY_PAUSED||!await discoveryOpen(db))return err('Topics are unavailable in the current beta.',403);
  const normalize=(raw,optional=false)=>{
   if(raw===null||(optional&&raw.trim()===''))return '';
   const value=raw.trim().replace(/^#/,'');
   return /^[A-Za-z0-9_]{1,32}$/.test(value)?value.toLowerCase():null;
  };
  const tag=normalize(url.searchParams.get('tag')),q=normalize(url.searchParams.get('q'),true),rawOffset=url.searchParams.get('offset');
  const offset=rawOffset===null?0:Number(rawOffset);
  if(tag===null||q===null||!Number.isSafeInteger(offset)||offset<0||offset>500||(offset%25)!==0)return err('Use a hashtag of 1–32 letters, numbers or underscores and a valid page.');
  if(await limited(db,id,'search',90))return err('Please slow down your searches.',429);
  // Match exact standalone tokens, not substrings or the fragments inside URLs.
  const pattern='(^|[[:space:](])#([A-Za-z0-9_]{1,32})(?![[:alnum:]_])';
  if(tag){
   const posts=await postRows(db,id,"AND NOT p.sensitive AND NOT u.sensitive_profile AND EXISTS(SELECT 1 FROM regexp_matches(p.body,?,'g') AS token WHERE lower(token[2])=?)",[pattern,tag],offset);
   return json({tag,posts,more:posts.length===25&&offset<500});
  }
  // Browse suggestions use only recent Global posts this viewer can see.
  // Never surface private or selected-audience tags even in tag counts.
  const topics=await rows(db,`SELECT lower(token[2]) AS tag,count(DISTINCT p.id) AS posts
   FROM (SELECT p.id,p.body FROM posts p WHERE p.hidden=0 AND NOT p.sensitive AND NOT EXISTS(SELECT 1 FROM profiles au WHERE au.id=p.author AND au.sensitive_profile) AND p.audience='global' AND post_visible(?,p.id) ORDER BY p.created DESC,p.id DESC LIMIT 250) p
   CROSS JOIN LATERAL regexp_matches(p.body,?,'g') AS token
   WHERE starts_with(lower(token[2]),?) GROUP BY lower(token[2]) ORDER BY posts DESC,tag LIMIT 24`,id,pattern,q);
  return json({topics:topics.map(t=>({tag:t.tag,posts:Number(t.posts)})),query:q});
 }
 if(path==='/api/explore'&&method==='GET'){
  const sidebar=url.searchParams.get('sidebar')==='1';
  const q=sidebar?'':(url.searchParams.get('q')||'').trim().slice(0,80).replace(/^@/,'');const pattern='%'+q.replace(/[%_]/g,' ')+'%';
  if(await limited(db,id,'search',90))return err('Please slow down your searches.',429);
  // Same visibility and pending-follow checks as the profile route, but
  // batch them in SQL. The desktop sidebar only needs four people; it never
  // requests post results, or the full Discover roster.
  const discover=await discoveryOpen(db);
  const result=await first(db,`WITH candidate_list AS (SELECT u.id,u.handle,u.display_name,u.bio,u.color,u.profile_gradient,u.sensitive_profile,(u.avatar_key IS NOT NULL) AS has_avatar,profile_verified(u.id) AS verified,
   approved_viewer(?,u.id) AS approved,
   EXISTS(SELECT 1 FROM follow_requests f WHERE f.actor=? AND f.target=u.id AND f.created>?) AS requested,
   (? AND u.discoverable AND u.age_confirmed=1 AND u.accepted_version=?) AS discovery
  FROM profiles u
  WHERE u.id<>? AND member_visible(?,u.id) AND ((approved_viewer(?,u.id) AND (u.handle ILIKE ? OR (NOT u.sensitive_profile AND (u.display_name ILIKE ? OR u.bio ILIKE ?)))) OR (? AND u.discoverable AND u.age_confirmed=1 AND u.accepted_version=? AND (u.handle ILIKE ? OR (NOT u.sensitive_profile AND (u.display_name ILIKE ? OR u.bio ILIKE ?)))) OR u.handle=lower(?))
  ORDER BY u.handle LIMIT ?)
  SELECT COALESCE(jsonb_agg(to_jsonb(candidate_list) ORDER BY candidate_list.handle),'[]'::jsonb) AS candidates,
  CASE WHEN ? THEN (SELECT COALESCE(jsonb_agg(to_jsonb(today) ORDER BY lower(today.display_name),today.id),'[]'::jsonb) FROM (
    SELECT p.id,p.handle,p.display_name,p.color,(p.avatar_key IS NOT NULL) AS has_avatar FROM profile_birthdays b JOIN profiles p ON p.id=b.profile_id WHERE birthday_wish_eligible(?,p.id) ORDER BY lower(p.display_name),p.id LIMIT 249
   ) today) ELSE '[]'::jsonb END AS birthdays FROM candidate_list`,id,id,now()-30*DAY,discover,TERMS_VERSION,id,id,id,pattern,pattern,pattern,discover,TERMS_VERSION,pattern,pattern,pattern,q,sidebar?4:100,sidebar&&!env.JOURSTORY_COMMUNITY_PAUSED,id);
  const people=(result?.candidates||[]).map(({approved,requested,discovery,...p})=>profileWithVisibility(id,p,!!approved,!!requested,!!discovery));
  return json({people,posts:q?await postRows(db,id,'AND NOT p.sensitive AND NOT u.sensitive_profile AND p.body ILIKE ?',[pattern]):[],...(sidebar?{birthdays:result?.birthdays||[]}:{})});
 }
 if(path==='/api/profile-pins'&&method==='GET'){
  const pins=await rows(db,`SELECT q.post,q.created,CASE WHEN post_visible(?,q.post) THEN CASE WHEN p.sensitive THEN 'Sensitive content' ELSE p.body END ELSE NULL END AS body,
   post_visible(?,q.post) AS visible FROM profile_pins q JOIN posts p ON p.id=q.post
   WHERE q.owner=? AND p.author=q.owner ORDER BY q.created DESC,q.slot DESC`,id,id,id);
  return json({pins});
 }
 const profilePinRoute=path.match(/^\/api\/profile-pins\/([a-f0-9-]{36})$/);
 if(profilePinRoute&&method==='POST'){
  const [,pid]=profilePinRoute,d=await body(request);
  if(typeof d.active!=='boolean')return err('Choose whether to pin the post.');
  await first(db,"SELECT pg_advisory_xact_lock(hashtextextended('profile-pins:'||?,0))",id);
  if(!d.active){await run(db,'DELETE FROM profile_pins WHERE owner=? AND post=?',id,pid);return json({pinned:false});}
  const own=await first(db,'SELECT p.id FROM posts p WHERE p.id=? AND p.author=? AND p.hidden=0 AND post_visible(?,p.id) FOR UPDATE',pid,id,id);
  if(!own)return err('You can only pin your own available post.',404);
  if(d.reviewed!==true)return err('Review your original audience before pinning.');
  const slots=await rows(db,'SELECT post,slot FROM profile_pins WHERE owner=?',id);
  if(slots.some(p=>p.post===pid))return json({pinned:true});
  const free=[1,2,3].find(slot=>!slots.some(p=>Number(p.slot)===slot));
  if(!free)return err('You can pin up to three posts. Unpin one first.',409);
  if(await limited(db,id,'profile-pin',30))return err('Please slow down and try again later.',429);
  await run(db,'INSERT INTO profile_pins(owner,post,slot,created) VALUES(?,?,?,?)',id,pid,free,now());
  return json({pinned:true});
 }
 if(path.startsWith('/api/person/')&&method==='GET'){
  const target=path.split('/').pop();if(!validId(target)||await unavailable(db,id,target))return err('Profile is unavailable.',404);
  const profile=await first(db,'SELECT id,handle,display_name,bio,color,created,profile_gradient,sensitive_profile,profile_verified(u.id) AS verified,(banner_key IS NOT NULL) AS has_banner,banner_alt,banner_gif,(avatar_key IS NOT NULL) AS has_avatar,(SELECT count(*) FROM following f WHERE f.target=u.id AND member_visible(u.id,f.actor)) AS followers,(SELECT count(*) FROM following f WHERE f.actor=u.id AND member_visible(u.id,f.target)) AS following_count FROM profiles u WHERE id=?',target);
  if(!profile)return err('Profile not found.',404);
  const reveal=target===id||url.searchParams.get('reveal')==='sensitive';
  const safe=await profileFor(db,id,profile,reveal);
  if(profile.sensitive_profile&&!reveal)return json({profile:safe,posts:[],sensitiveProfileCovered:true});
  if(profile.sensitive_profile)safe.sensitiveRevealed=true;
  return json({profile:safe,birthday:await birthdayFor(env,id,target),guestbook:await guestbookProfile(env,id,target),bell:await bellFor(db,env,id,target),statusBubble:await statusFor(db,env,id,target),relationship:await relationshipFor(db,env,id,target),shelves:await shelvesFor(db,id,target,TERMS_VERSION),posts:await profilePostRows(db,id,target)});
 }
 if(path==='/api/relationships'&&method==='GET'){
  const available=await relationshipGate(db,env),own=await ownRelationship(db,id);
  const candidates=available&&own.preference?.consent_version===REL_VERSION&&!own.link?await rows(db,`SELECT p.id,p.handle,p.display_name FROM profiles p JOIN relationship_preferences r ON r.profile_id=p.id
   WHERE p.id<>? AND r.receive_requests AND r.consent_version=? AND p.age_confirmed=1 AND p.accepted_version=? AND approved_viewer(?,p.id) AND approved_viewer(p.id,?) AND NOT EXISTS(SELECT 1 FROM relationship_links l WHERE (l.requester=p.id OR l.recipient=p.id) AND (l.accepted_at IS NOT NULL OR l.expires>?)) ORDER BY p.handle`,id,REL_VERSION,TERMS_VERSION,id,id,now()):[];
  let link=null;if(available&&own.link){const peer=own.link.requester===id?own.link.recipient:own.link.requester;if(await relationshipPeer(db,id,peer)){const p=await first(db,'SELECT id,handle,display_name FROM profiles WHERE id=?',peer);if(p)link={...own.link,peer:p,incoming:own.link.recipient===id};}}
  return json({available,version:REL_VERSION,preference:own.preference,link,candidates,hiddenLink:!!own.link&&!link,admin});
 }
 if(path==='/api/relationships/owner'&&method==='POST'&&admin){
  const d=await body(request);if(typeof d.active!=='boolean')return err('Choose a setting.');
  await relationLock(db);
  if(!d.active){await run(db,'UPDATE relationship_control SET enabled=false WHERE slot=1');await run(db,'DELETE FROM relationship_preferences');return json({ok:true});}
  if(d.reviewed!==true||d.monitoring!==true||d.providers!==true||!await discoveryOpen(db))return err('The owner must review the relationship privacy assessment, verify provider safeguards and confirm monitoring.');
  await run(db,'UPDATE relationship_control SET enabled=true,reviewed_at=?,review_version=? WHERE slot=1',now(),REL_VERSION);return json({ok:true});
 }
 if(path==='/api/relationships'&&method==='POST'){
  const d=await body(request);await relationLock(db);
  if(d.action==='unlink'){await run(db,'DELETE FROM relationship_links WHERE requester=? OR recipient=?',id,id);return json({ok:true});}
  if(!await relationshipGate(db,env))return err('Relationship profiles are not available in the current beta.',403);
  if(d.action==='preferences'){
   if(d.explicitConsent!==true||d.version!==REL_VERSION||!relStatuses.includes(d.status)||typeof d.receiveRequests!=='boolean')return err('Review the relationship privacy notice and choose your preferences.');
   await run(db,'INSERT INTO relationship_preferences(profile_id,status,receive_requests,consent_version,consent_at) VALUES(?,?,?,?,?) ON CONFLICT(profile_id) DO UPDATE SET status=excluded.status,receive_requests=excluded.receive_requests,consent_version=excluded.consent_version,consent_at=excluded.consent_at',id,d.status,d.receiveRequests,REL_VERSION,now());
   if(!d.receiveRequests)await run(db,'DELETE FROM relationship_links WHERE recipient=? AND accepted_at IS NULL',id);
   return json({ok:true});
  }
  const own=await ownRelationship(db,id);
  if(own.preference?.consent_version!==REL_VERSION)return err('Enable the optional relationship feature first.',403);
  if(d.action==='request'){
   if(d.explicitConsent!==true||d.version!==REL_VERSION||!validId(d.peer)||d.peer===id||!Object.hasOwn(relLabels,d.kind)||(!relLabels[d.kind].includes(d.label)||!relLabels[d.kind].includes(d.myLabel)))return err('Choose an eligible mutual follower and both relationship labels, then confirm.');
   if(await limited(db,id,'relationship-request',3,DAY))return err('Limit reached. Please respect others’ boundaries and try another day.',429);
   await lockPair(db,id,d.peer);
   await run(db,'DELETE FROM relationship_links WHERE accepted_at IS NULL AND expires<=?',now());
   const peer=await first(db,'SELECT receive_requests FROM relationship_preferences WHERE profile_id=? AND consent_version=?',d.peer,REL_VERSION);
   if(!peer?.receive_requests||!await relationshipPeer(db,id,d.peer))return err('This member is not accepting relationship requests.',404);
   if(await first(db,'SELECT 1 FROM relationship_links WHERE requester IN (?,?) OR recipient IN (?,?)',id,d.peer,id,d.peer))return err('One of these accounts already has a relationship or pending request.',409);
   await run(db,'INSERT INTO relationship_links(id,requester,recipient,kind,requester_label,proposed_recipient_label,created,expires,request_consent_version) VALUES(?,?,?,?,?,?,?,?,?)',uid(),id,d.peer,d.kind,d.label,d.myLabel,now(),now()+7*DAY,REL_VERSION);
   return json({ok:true},201);
  }
  if(d.action==='accept'||d.action==='decline'){
   const link=own.link;
   if(!link||link.recipient!==id||link.id!==d.id||link.accepted_at)return err('This request is no longer available.',404);
   if(d.action==='decline'){await run(db,'DELETE FROM relationship_links WHERE id=?',link.id);return json({ok:true});}
   if(d.explicitConsent!==true||d.version!==REL_VERSION||d.label!==link.proposed_recipient_label)return err('Choose your label and explicitly agree to display the relationship.');
   await lockPair(db,id,link.requester);
   if(!own.preference.receive_requests||!await relationshipPeer(db,id,link.requester)||link.request_consent_version!==REL_VERSION)return err('This member or request is no longer available.',404);
   const r=await run(db,'UPDATE relationship_links SET recipient_label=?,accepted_at=?,accept_consent_version=? WHERE id=? AND accepted_at IS NULL AND expires>?',d.label,now(),REL_VERSION,link.id,now());
   if(!r.meta?.changes)return err('The request expired or was withdrawn.',404);return json({ok:true});
  }
  return err('Choose a relationship action.');
 }
 if(path==='/api/circles'&&method==='GET'){
  return json({circles:await ownCircles(db,id),followers:await eligibleFollowers(db,id),available:await discoveryOpen(db)});
 }
 if(path==='/api/circles'&&method==='POST'){
  const d=await body(request),name=safeText(d.name,32),recipients=d.members??[],circleId=d.id??null;
  if(d.privacyReviewed!==true)return err('Confirm that your circle label and membership do not record sensitive personal information.');
  if(!name||!validRecipients(recipients,id)||(circleId!==null&&!validId(circleId)))return err('Choose a circle name (up to 32 characters) and approved followers.');
  if(!await discoveryOpen(db))return err('JourCircles is unavailable in this access mode.',403);
  await circleLock(db,id);
  const own=await ownCircles(db,id);
  if(circleId&&!own.some(c=>c.id===circleId))return err('Circle not found.',404);
  if(!circleId&&own.length>=12)return err('You can create up to twelve circles.');
  if(own.some(c=>c.id!==circleId&&c.name.toLowerCase()===name.toLowerCase()))return err('You already have a circle with this name.');
  if(!await reviewRecipients(db,id,recipients))return err('One of these people is no longer an eligible follower. Refresh the selection.');
  if(await limited(db,id,'circle-write',60))return err('Please slow down before editing more circles.',429);
  const cid=circleId||uid();
  if(circleId){await run(db,'UPDATE circles SET name=?,updated=? WHERE id=? AND owner=?',name,now(),cid,id);await run(db,'DELETE FROM circle_members WHERE circle=? AND owner=?',cid,id);}
  else await run(db,'INSERT INTO circles(id,owner,name,created,updated) VALUES(?,?,?,?,?)',cid,id,name,now(),now());
  for(const recipient of recipients)await run(db,'INSERT INTO circle_members(circle,owner,recipient) VALUES(?,?,?)',cid,id,recipient);
  return json({circles:await ownCircles(db,id),followers:await eligibleFollowers(db,id),available:true},circleId?200:201);
 }
 const circleDelete=path.match(/^\/api\/circles\/([a-f0-9-]{36})$/);
 if(circleDelete&&method==='DELETE'){
  await circleLock(db,id);const r=await run(db,'DELETE FROM circles WHERE id=? AND owner=?',circleDelete[1],id);
  if(!r.meta?.changes)return err('Circle not found.',404);
  return json({ok:true});
 }
 if(path==='/api/post-audience'&&method==='GET'){
  return json({followers:await eligibleFollowers(db,id),circles:await ownCircles(db,id),broaderAvailable:await discoveryOpen(db)});
 }
 if(path==='/api/guestbooks/preference'||path.startsWith('/api/guestbooks/')||path.startsWith('/api/guestbook-notes/'))return guestbookRoute(request,env,me,{body,lockPair,limited});
 if(path==='/api/collab-posts'||path.startsWith('/api/collab-posts/'))return collabRoute(request,env,me,{body,lockPair,limited});
 const quoteRoute=path.match(/^\/api\/post\/([a-f0-9-]{36})\/quote-repost$/);
 if(quoteRoute&&method==='POST'){
  const sourceId=quoteRoute[1],d=await body(request),comment=safeText(d.text??'',1800);
  if(!sharingReviewed(d)||d.audienceReviewed!==true||!comment||Object.keys(d).some(k=>!['text','revision','privacyReviewed','audienceReviewed'].includes(k)))return err('Write your own commentary and confirm who can see it.');
  if(env.JOURSTORY_COMMUNITY_PAUSED||!await discoveryOpen(db))return err('Quote reposts are currently unavailable.',403);
  const initial=await first(db,'SELECT p.author FROM posts p WHERE p.id=? AND post_visible(?,p.id)',sourceId,id);
  if(!initial||initial.author===id)return err('The original post is unavailable.',404);
  await lockPair(db,id,initial.author);
  const source=await first(db,'SELECT p.* FROM posts p WHERE p.id=? AND NOT p.sensitive AND NOT EXISTS(SELECT 1 FROM profiles au WHERE au.id=p.author AND au.sensitive_profile) AND post_visible(?,p.id) AND NOT EXISTS(SELECT 1 FROM quote_reposts q WHERE q.post=p.id) AND NOT EXISTS(SELECT 1 FROM reels r WHERE r.post=p.id) FOR SHARE OF p',sourceId,id);
  if(!source)return err('This post cannot be quote reposted.',404);
  if(!postRevisionMatches(source,d.revision))return err('The original was edited. Refresh and review it first.',409);
  if(await limited(db,id,'post',6))return err('You have posted quite a lot this hour. Take a moment and try again later.',429);
  const quoteId=uid();
  await run(db,'INSERT INTO posts(id,author,body,created,audience) VALUES(?,?,?,?,?)',quoteId,id,comment,now(),'followers');
  try{await run(db,'INSERT INTO quote_reposts(post,source,source_revision) VALUES(?,?,?)',quoteId,sourceId,source.revision)}catch(e){await run(db,'DELETE FROM posts WHERE id=? AND author=?',quoteId,id);throw e}
  // No copied source content, mention notifications or subscription push.
  return json({id:quoteId},201);
 }
 if(path==='/api/posts'&&method==='POST'){
  const d=await body(request);if(!sharingReviewed(d))return sharingError();const text=safeText(d.text||'',1800);
  if(d.sensitive!==undefined&&typeof d.sensitive!=='boolean')return err('Choose a valid sensitive-content setting.');
  let alt=safeText(d.alt||'',220),carousel=[];
  if(d.photos!=null){
   if(!Array.isArray(d.photos)||d.photos.length<2||d.photos.length>5||d.photo||d.alt)return err('Choose two to five photos, each with a description.');
   try{
    carousel=d.photos.map(x=>{
     const desc=typeof x?.alt==='string'&&safeText(x.alt,220);
     if(!desc)throw Error('Describe every carousel photo for screen readers.');
     return {img:imageBytes(x.photo),alt:desc};
    });
   }catch(e){return err(e.message)}
   if(carousel.reduce((total,x)=>total+x.img.bytes.byteLength,0)>1800000)return err('Use smaller carousel photos.',413);
   alt=carousel[0].alt;
  }
  if(!await validSharedGif(db,env,id,d.gifId))return err('Choose an original sticker or available artwork from your own library.');
  let poll;try{poll=parsePoll(d.poll,'post')}catch(e){return err(e.message)}if(poll&&!await discoveryOpen(db))return err('Polls are only available in the private beta.',403);
  if(text===null||alt===null||(!text&&!d.photo&&!carousel.length&&!d.gifId&&!poll&&!d.voice))return err('Write a post or add a photo or GIF. Text is limited to 1,800 characters.');
  if(d.voice!=null&&(d.photo||carousel.length||d.gifId||poll))return err('Voice notes can accompany text only. Remove photos, GIFs or polls first.');
  if(d.photo&&!alt)return err('Please describe your photo for people who use screen readers.');
  const audience=d.audience??'followers';
  if(!['followers','global','selected'].includes(audience))return err('Choose a valid post audience.');
  if(audience!=='followers'&&(!await discoveryOpen(db)||d.audienceConfirmed!==true))return err('Review and confirm the audience before sharing.');
  const recipients=d.recipients??[];
  if(!validRecipients(recipients,id)||(audience==='selected'?recipients.length===0:recipients.length!==0))return err('Choose one or more eligible approved followers, or choose another audience.');
  if(d.circleId!=null&&(audience!=='selected'||!await validateCircleShare(db,id,d.circleId,recipients)))return err('This circle changed or is no longer available. Review its members before sharing.');
  if(!await reviewRecipients(db,id,recipients))return err('One of these people is no longer an eligible follower. Refresh the selection.');
  if(await limited(db,id,'post',6))return err('You have posted quite a lot this hour. Take a moment and try again later.',429);
  let voice;try{voice=await voicePrepare(env,me,d)}catch(e){if(e.status)return err(e.message,e.status);throw e}
  const postId=uid(),created=now();let key=null;const extras=[],uploaded=[];
  if(d.photo||carousel.length){
   if(!env.BUCKET)return err('Photo storage is not ready.',503);
   if(d.photo){let img;try{img=imageBytes(d.photo)}catch(e){return err(e.message)}carousel=[{img,alt}]}
   try{
    for(const [index,item] of carousel.entries()){
     const objectKey='posts/'+(index===0?postId:uid());uploaded.push(objectKey);
     await env.BUCKET.put(objectKey,item.img.bytes,{httpMetadata:{contentType:item.img.mime}});
     if(index===0)key=objectKey;else extras.push({position:index+1,key:objectKey,alt:item.alt});
    }
   }catch(error){try{await env.BUCKET.delete(uploaded)}catch{/* orphan sweep handles leftovers */}throw error}
  }
  try{await run(db,'INSERT INTO posts(id,author,body,image_key,alt,created,audience,gif_id,sensitive) VALUES(?,?,?,?,?,?,?,?,?)',postId,id,text,key,alt,created,audience,d.gifId||null,d.sensitive===true);for(const item of extras)await run(db,'INSERT INTO post_carousel_photos(post,position,image_key,alt) VALUES(?,?,?,?)',postId,item.position,item.key,item.alt);await voiceAttach(db,'post',postId,voice);for(const recipient of recipients)await run(db,'INSERT INTO post_audience_members(post,recipient) VALUES(?,?)',postId,recipient);await createPoll(db,'post',postId,id,poll,created);await syncMentions(db,id,'post',postId,text,postId);await bellNotify(db,env,id,'subscribed-post',postId)}catch(e){try{if(uploaded.length)await env.BUCKET.delete(uploaded)}catch{/* orphan sweep handles leftovers */}throw e}
  return json({id:postId},201);
 }
 const hype=path.match(/^\/api\/global-hype\/([a-f0-9-]{36})$/);
 if(hype&&method==='POST'){
  if(env.JOURSTORY_COMMUNITY_PAUSED)return err('Hype is unavailable during the community pause.',403);
  const pid=hype[1],d=await body(request);
  if(!validId(pid)||![-1,0,1].includes(d.vote))return err('Choose a valid Hype vote.');
  const original=await first(db,'SELECT author FROM posts WHERE id=? AND global_hype_visible(?,id)',pid,id);
  if(!original)return err('This Global post is unavailable.',404);
  await lockPair(db,id,original.author);
  const post=await lockPostEdit(db,pid);
  await rows(db,'SELECT id FROM profiles WHERE id IN (?,?) ORDER BY id FOR SHARE',id,original.author);
  if(!post||!await first(db,'SELECT 1 WHERE global_hype_visible(?,?)',id,pid))return err('This Global post is unavailable.',404);
  if(!postRevisionMatches(post,d.revision))return err('This post was edited. Refresh and review it first.',409);
  if(await limited(db,id,'global-hype',60))return err('Please slow down your votes.',429);
  if(d.vote===0)await run(db,'DELETE FROM global_hype_votes WHERE post=? AND actor=?',pid,id);
  else await run(db,'INSERT INTO global_hype_votes(post,actor,revision,vote,changed) VALUES(?,?,?,?,?) ON CONFLICT(post,actor) DO UPDATE SET revision=EXCLUDED.revision,vote=EXCLUDED.vote,changed=EXCLUDED.changed',pid,id,post.revision,d.vote,now());
  // The existing visible-feed polling refreshes counts without notification or actor signals.
  const result=await globalHypeRows(db,id,[{id:pid}]);
  return result.length?json(result[0].hype):err('This Global post is unavailable.',404);
 }
 const route=path.match(/^\/api\/post\/([a-f0-9-]{36})(?:\/(like|save|comments|edit))?$/);
 if(route){
  const [,postId,act]=route;
  if(method!=='GET')await lockPostEdit(db,postId);
  const post=method==='DELETE'&&!act?(await first(db,'SELECT * FROM posts WHERE id=? AND author=?',postId,id)||await canSee(db,id,postId)):await canSee(db,id,postId);if(!post)return err('That story is unavailable.',404);
  if(act==='edit'&&method==='POST'){const d=await body(request);if(post.author!==id)return err('Only the author can edit a post.',403);if(await first(db,'SELECT 1 FROM polls WHERE post=? AND has_voted',postId))return err('Poll posts cannot be edited once someone has voted. Share a new post instead.',409);if(await limited(db,id,'post-edit',12))return err('Please slow down your edits.',429);return updatePostText(env,post,me,d);}

  if(!act&&method==='GET'){const sharer=url.searchParams.get('repostBy');if(sharer&&(!validId(sharer)||!await first(db,'SELECT 1 WHERE reel_repost_visible(?,?,?)',id,sharer,postId)))return err('Repost unavailable.',404);return json({post:(await postRows(db,id,'AND p.id=?',[postId],0,sharer||null,url.searchParams.get('reveal')==='sensitive'))[0]});}
  if(!act&&method==='DELETE'){if(post.author!==id)return err('You can delete only your own stories.',403);await run(db,'DELETE FROM posts WHERE id=? AND author=?',postId,id);return json({ok:true})}
  if((act==='like'||act==='save')&&method==='POST'){
   const d=await body(request);if(typeof d.active!=='boolean')return err('Invalid action.');if(!postRevisionMatches(post,d.revision))return err('This post was edited. Refresh and review it first.',409);if(await pendingPostReview(db,postId,id,act==='like'?'like':'save'))return err('Review your earlier interaction under Activity → Post edit approvals.',409);if(d.active&&await limited(db,id,'reaction',40))return err('Please slow down your interactions.',429);
   if(act==='like'){if(d.active){const r=await run(db,'INSERT OR IGNORE INTO likes(post,actor,created) VALUES(?,?,?)',postId,id,now());if(r.meta?.changes){await notice(db,post.author,id,'like',postId);await feedSignal(env,postId,id)}}else{const r=await run(db,'DELETE FROM likes WHERE post=? AND actor=?',postId,id);if(r.meta?.changes)await feedSignal(env,postId,id)}}
   else {if(d.active)await run(db,'INSERT OR IGNORE INTO bookmarks(actor,post,created) VALUES(?,?,?)',id,postId,now());else await run(db,'DELETE FROM bookmarks WHERE actor=? AND post=?',id,postId)}
   return json({ok:true});
  }
  if(act==='comments'&&method==='GET'){
   const raw=url.searchParams.get('reveal')||'',requested=raw?raw.split(','):[];
   if(requested.length>100||requested.some(x=>!validId(x)))return err('Choose valid comments to reveal.');
   const reveal=new Set(requested);
   const comments=await rows(db,`SELECT c.id,c.parent_id,c.reply_depth,c.body,c.gif_id,c.author,c.created,u.handle,u.sensitive_profile,c.sensitive AS individually_sensitive,(c.sensitive OR u.sensitive_profile) AS sensitive,profile_verified(u.id) AS verified,CASE WHEN approved_viewer(?,u.id) THEN u.display_name ELSE u.handle END AS display_name,CASE WHEN approved_viewer(?,u.id) THEN u.color ELSE 'rose' END AS color,(approved_viewer(?,u.id) AND u.avatar_key IS NOT NULL) AS has_avatar FROM comments c JOIN profiles u ON c.author=u.id WHERE c.post=? AND c.hidden=0 AND comment_thread_visible(?,c.id,?) ORDER BY c.created,c.reply_depth,c.id LIMIT 100`,id,id,id,postId,id,post.author);attachMentions(comments,await mentionMaps(db,id,'comment',comments.map(c=>c.id)));await voiceMeta(db,'comment',comments);const reactions=await commentReactionRows(db,id,postId,post.author);const total=await first(db,'SELECT count(*) AS n FROM comments WHERE post=? AND hidden=0 AND comment_thread_visible(?,id,?)',postId,id,post.author);return json({revision:Number(post.revision||1),total:Number(total.n),comments:comments.map(c=>{
    const item={...c,reactions:reactionList(reactions.filter(r=>r.comment===c.id))};
    if(!c.sensitive)return item;
    if(reveal.has(c.id))return {...item,sensitiveRevealed:true};
    return {...item,sensitiveRevealed:false,body:'',gif_id:null,voice:null,mentions:[],...(c.sensitive_profile?{display_name:c.handle,color:'rose',has_avatar:false}:{})};
   })});}
  if(act==='comments'&&method==='POST'){
   const d=await body(request);if(!postRevisionMatches(post,d.revision))return err('This post was edited. Refresh and review it first.',409);if(!sharingReviewed(d))return sharingError();const text=safeText(d.text??'',550);if(d.sensitive!==undefined&&typeof d.sensitive!=='boolean')return err('Choose a valid sensitive-content setting.');if(!await validSharedGif(db,env,id,d.gifId)||text===null||(!text&&!d.gifId&&!d.voice))return err('Write a comment of up to 550 characters or choose a library GIF.');
   if(await limited(db,id,'comment',15))return err('Too many comments this hour.',429);
   const parentId=d.parentId??null;let parent=null;
   if(parentId!==null){if(!validId(parentId))return err('Choose a valid comment to reply to.');
    parent=await first(db,'SELECT id,author,reply_depth FROM comments WHERE id=? AND post=? AND comment_thread_visible(?,id,?)',parentId,postId,id,post.author);
    if(!parent)return err('That comment is unavailable.',404);
    if(Number(parent.reply_depth)>=3)return err('This conversation has reached the nested reply limit. Reply to an earlier comment.');
   }
   if(d.voice!=null&&d.gifId)return err('A voice note may accompany text only.');let voice;try{voice=await voicePrepare(env,me,d)}catch(e){if(e.status)return err(e.message,e.status);throw e}
   const commentId=uid();await run(db,'INSERT INTO comments(id,post,author,body,created,parent_id,reply_depth,gif_id,sensitive) VALUES(?,?,?,?,?,?,?,?,?)',commentId,postId,id,text,now(),parentId,parent?Number(parent.reply_depth)+1:0,d.gifId||null,d.sensitive===true);await voiceAttach(db,'comment',commentId,voice);
   await syncMentions(db,id,'comment',commentId,text,postId,commentId);
   if(parent){if(await first(db,'SELECT 1 WHERE comment_thread_visible(?,?,?)',post.author,commentId,post.author))await notice(db,post.author,id,'reply',postId,commentId);
    if(parent.author!==post.author&&await first(db,'SELECT 1 WHERE post_visible(?,?) AND comment_thread_visible(?,?,?)',parent.author,postId,parent.author,commentId,post.author))await notice(db,parent.author,id,'reply',postId,commentId);
   }else await notice(db,post.author,id,'comment',postId);
   await feedSignal(env,postId,id,commentId);
   return json({ok:true,id:commentId},201);
  }
 }
 const react=path.match(/^\/api\/comment\/([a-f0-9-]{36})\/reaction$/);
 if(react&&method==='POST'){
  const commentId=react[1],initial=await first(db,'SELECT post FROM comments WHERE id=?',commentId);if(!initial)return err('That comment is unavailable.',404);const locked=await lockPostEdit(db,initial.post);const c=await first(db,'SELECT c.id,c.author,c.post,p.author AS owner FROM comments c JOIN posts p ON p.id=c.post WHERE c.id=? AND c.hidden=0 AND p.hidden=0 AND post_visible(?,p.id) AND comment_thread_visible(?,c.id,p.author)',commentId,id,id);
  if(!c)return err('That comment is unavailable.',404);
  const d=await body(request);
  if(!locked||!postRevisionMatches(locked,d.revision))return err('This post was edited. Refresh and review it first.',409);if(await pendingPostReview(db,c.post,id,'reaction',commentId))return err('Review your earlier reaction under Activity → Post edit approvals.',409);
  if(d.emoji!==null&&!commentEmojis.includes(d.emoji))return err('Choose a supported reaction.');
  const previous=await first(db,'SELECT emoji FROM comment_reactions WHERE comment=? AND actor=?',commentId,id);
  if((previous?.emoji||null)===d.emoji)return json({reactions:reactionList(await commentReactionRows(db,id,c.post,c.owner,commentId))});
  if(d.emoji===null){await run(db,'DELETE FROM comment_reactions WHERE comment=? AND actor=?',commentId,id);await run(db,"DELETE FROM notices WHERE kind='comment-reaction' AND actor=? AND comment_id=?",id,commentId);}
  else {
   if(await limited(db,id,'reaction',40))return err('Please slow down your interactions.',429);
   await run(db,'INSERT INTO comment_reactions(comment,actor,emoji,created) VALUES(?,?,?,?) ON CONFLICT(comment,actor) DO UPDATE SET emoji=excluded.emoji,created=excluded.created',commentId,id,d.emoji,now());
   if(await first(db,'SELECT 1 WHERE post_visible(?,?) AND comment_thread_visible(?,?,?)',c.author,c.post,c.author,commentId,c.owner))await notice(db,c.author,id,'comment-reaction',c.post,commentId);
  }
  await feedSignal(env,c.post,id,commentId);
  return json({reactions:reactionList(await commentReactionRows(db,id,c.post,c.owner,commentId))});
 }
 if(/^\/api\/comment\/[a-f0-9-]{36}$/.test(path)&&method==='DELETE'){
  const commentId=path.split('/').pop(),c=await first(db,'SELECT author,post FROM comments WHERE id=?',commentId);if(!c||c.author!==id)return err('You can delete only your own comments.',403);await lockPostEdit(db,c.post);await feedSignal(env,c.post,id,commentId);await run(db,'DELETE FROM comments WHERE id=? AND author=?',commentId,id);return json({ok:true});
 }
 if(path==='/api/connections'&&method==='GET'){
  const incoming=await rows(db,'SELECT u.id,u.handle,r.created FROM follow_requests r JOIN profiles u ON u.id=r.actor WHERE r.target=? AND r.created>? AND member_visible(?,u.id) ORDER BY r.created DESC',id,now()-30*DAY,id);
  const outgoing=await rows(db,'SELECT u.id,u.handle,r.created FROM follow_requests r JOIN profiles u ON u.id=r.target WHERE r.actor=? AND r.created>? AND member_visible(?,u.id) ORDER BY r.created DESC',id,now()-30*DAY,id);
  const followers=await rows(db,'SELECT u.id,u.handle,f.created FROM following f JOIN profiles u ON u.id=f.actor WHERE f.target=? AND member_visible(?,u.id) ORDER BY f.created DESC',id,id);
  const code=await first(db,'SELECT expires FROM connection_codes WHERE target=? AND expires>?',id,now());return json({incoming,outgoing,followers,codeExpires:code?.expires||null});
 }
 if(path==='/api/connection-code'&&method==='POST'){
  const d=await body(request);if(!['generate','revoke'].includes(d.action))return err('Choose a code action.');
  if(d.action==='revoke'){await run(db,'DELETE FROM connection_codes WHERE target=?',id);return json({ok:true});}
  if(await limited(db,id,'code',10,DAY))return err('Too many codes today. Try again tomorrow.',429);
  const code=crypto.randomUUID().replace(/-/g,''),expires=now()+DAY,digest=await codeDigest(code);
  await run(db,'INSERT INTO connection_codes(target,digest,expires,created) VALUES(?,?,?,?) ON CONFLICT(target) DO UPDATE SET digest=excluded.digest,expires=excluded.expires,created=excluded.created',id,digest,expires,now());
  return json({code,expires,username:me.handle},201);
 }
 const review=path.match(/^\/api\/connection\/([a-f0-9-]{36})$/);
 if(review&&method==='POST'){
  const target=review[1],d=await body(request);if(target===id||!['approve','decline','remove'].includes(d.action))return err('Invalid connection action.');
  await lockPair(db,id,target);
  if(d.action==='remove'){await run(db,'DELETE FROM following WHERE actor=? AND target=?',target,id);return json({ok:true});}
  const pending=await first(db,'SELECT created FROM follow_requests WHERE actor=? AND target=? AND created>?',target,id,now()-30*DAY);
  if(!pending||await unavailable(db,id,target))return err('This request is no longer available.',404);
  if(d.action==='approve'){await run(db,'INSERT OR IGNORE INTO following(actor,target,created) VALUES(?,?,?)',target,id,now());await notice(db,target,id,'follow-approved');}
  await run(db,'DELETE FROM follow_requests WHERE actor=? AND target=?',target,id);return json({ok:true});
 }
 const rel=path.match(/^\/api\/(follow|block)\/([a-f0-9-]{36})$/);
 if(rel&&method==='POST'){
  const [,act,target]=rel,d=await body(request);if(target===id||typeof d.active!=='boolean'||!await first(db,'SELECT id FROM profiles WHERE id=?',target))return err('Invalid person.');
  await lockPair(db,id,target);
  if(act==='follow'){
   if(!d.active){await run(db,'DELETE FROM following WHERE actor=? AND target=?',id,target);await run(db,'DELETE FROM follow_requests WHERE actor=? AND target=?',id,target);return json({ok:true,following:false,requested:false});}
   if(await unavailable(db,id,target))return err('This profile is unavailable.',404);
   const state=await connectionState(db,id,target);if(state.approved||state.requested)return json({ok:true,following:state.approved,requested:state.requested});
   if(await limited(db,id,'follow-request',5,DAY))return err('You can try five new follow requests per day.',429);
   const code=typeof d.code==='string'?d.code.trim().toLowerCase():'';
   if(!await discoverableTo(db,id,target)){
    if(!/^[a-f0-9]{32}$/.test(code))return err('Ask this person privately for their one-time connection code.');
    const consumed=await run(db,'DELETE FROM connection_codes WHERE target=? AND digest=? AND expires>?',target,await codeDigest(code),now());
    if(!consumed.meta?.changes)return err('That connection code is incorrect, expired or already used. Ask for a new one.');
   }
   await run(db,'INSERT INTO follow_requests(actor,target,created) VALUES(?,?,?) ON CONFLICT(actor,target) DO UPDATE SET created=excluded.created',id,target,now());
   return json({ok:true,following:false,requested:true});
  }
  if(d.active){await db.batch([db.prepare('INSERT OR IGNORE INTO blocks(actor,target) VALUES(?,?)').bind(id,target),db.prepare('DELETE FROM following WHERE (actor=? AND target=?) OR (actor=? AND target=?)').bind(id,target,target,id),db.prepare('DELETE FROM follow_requests WHERE (actor=? AND target=?) OR (actor=? AND target=?)').bind(id,target,target,id)]);}else await run(db,'DELETE FROM blocks WHERE actor=? AND target=?',id,target);
  return json({ok:true});
 }
 if(path==='/api/blocks'&&method==='GET')return json({people:await rows(db,`SELECT u.id,CASE WHEN u.privacy_paused_at IS NULL THEN u.handle ELSE '' END AS handle,CASE WHEN u.privacy_paused_at IS NULL THEN u.handle ELSE 'Paused member' END AS display_name,'rose' AS color,false AS has_avatar FROM blocks b JOIN profiles u ON u.id=b.target WHERE b.actor=?`,id)});
 if(path==='/api/mentions'&&method==='GET')return mentionSuggestions(request,db,me);
 const activityNotices=()=>rows(db,`SELECT n.id,n.kind,n.post,n.story,n.comment_id,n.guestbook_note,n.created,n.seen,CASE WHEN n.kind='comment-reaction' THEN (SELECT cr.emoji FROM comment_reactions cr WHERE cr.comment=n.comment_id AND cr.actor=n.actor) ELSE NULL END AS reaction,u.id AS actor,cm.group_message AS mention_message,(SELECT group_id FROM chat_group_messages WHERE id=cm.group_message) AS mention_group,
 CASE WHEN approved_viewer(?,u.id) THEN u.display_name ELSE u.handle END AS display_name,u.handle,profile_verified(u.id) AS verified,
 CASE WHEN approved_viewer(?,u.id) THEN u.color ELSE 'rose' END AS color,(approved_viewer(?,u.id) AND u.avatar_key IS NOT NULL) AS has_avatar
 FROM notices n JOIN profiles u ON u.id=n.actor LEFT JOIN content_mentions cm ON cm.id=n.mention_id WHERE n.target=? AND member_visible(?,u.id)
 AND (n.mention_id IS NULL OR mention_visible(n.target,n.mention_id))
 AND (n.kind<>'story-like' OR story_like_notice_visible(n.target,n.actor,n.story))
 AND (n.kind<>'collab-invite' OR collab_invite_visible(n.target,n.actor,n.post))
 AND (n.kind<>'guestbook-note' OR guestbook_notice_visible(n.target,n.actor,n.guestbook_note))
 AND (n.kind NOT IN ('subscribed-post','subscribed-story') OR bell_notice_visible(n.target,n.actor,n.kind,n.post,n.story))
 AND (n.kind<>'edit-review' OR EXISTS(SELECT 1 FROM post_edit_reviews er WHERE er.post=n.post AND er.actor=n.target AND er.expires>?))
 AND (n.mention_id IS NOT NULL OR n.post IS NULL OR EXISTS(SELECT 1 FROM posts p WHERE p.id=n.post AND p.hidden=0 AND post_visible(?,p.id) AND (n.kind='edit-review' OR post_comment_visible(?,u.id,p.id)) AND (n.comment_id IS NULL OR comment_thread_visible(?,n.comment_id,p.author))))
 ORDER BY n.seen ASC,n.created DESC,n.id DESC LIMIT 80`,id,id,id,id,id,now(),id,id,id);
 if(path==='/api/activity'&&method==='GET')return json({notices:await activityNotices()});
 if(path==='/api/activity/read'&&method==='POST'){
  const d=await body(request);
  if(d.ids!==undefined&&(!Array.isArray(d.ids)||d.ids.length>80||!d.ids.every(validId)))return err('Invalid activity IDs.');
  const ids=d.ids===undefined?(await activityNotices()).map(n=>n.id):[...new Set(d.ids)];
  if(ids.length)await run(db,'UPDATE notices SET seen=1 WHERE target=? AND id IN ('+ids.map(()=>'?').join(',')+')',id,...ids);
  return json({ok:true,notices:await activityNotices()});
 }
 if(path==='/api/letters'||path.startsWith('/api/letters/'))return letterRoute(request,env,me,TERMS_VERSION,{body});
 if(path==='/api/plans'||path.startsWith('/api/plans/'))return plansRoute(request,env,me,TERMS_VERSION,{body});
 if(path==='/api/groups'||path.startsWith('/api/groups/'))return groupChatRoute(request,env,me,TERMS_VERSION,{body,validGif:value=>validSharedGif(db,env,id,value)});
 // A foreground signed-in client may receive unread message records without
 // opening the conversation. Fetching alone never changes either receipt.
 if(path==='/api/dm/delivery-inbox'&&method==='GET'){
  if(!await dmGate(db,env)||!me.dm_enabled)return json({messages:[],more:false});
  const pending=await rows(db,`SELECT m.id,m.author,m.body,m.gif_id,m.created,m.revision,m.has_voice,m.is_post_share,m.is_story_reply
    FROM direct_messages m JOIN profiles p ON p.id=m.author JOIN profiles r ON r.id=m.recipient
    WHERE m.recipient=? AND m.hidden=0 AND m.expires>? AND NOT m.delivered AND NOT m.seen
      AND p.dm_enabled AND r.dm_enabled AND p.age_confirmed=1 AND p.accepted_version=?
      AND approved_viewer(?,p.id) AND approved_viewer(p.id,?) ORDER BY m.created,m.id LIMIT 101`,id,now(),TERMS_VERSION,id,id);
  return json({messages:pending.slice(0,100),more:pending.length>100});
 }
 if(path==='/api/dm'&&method==='GET'){
  const available=await dmGate(db,env);
  const control=admin?await first(db,'SELECT enabled,reviewed_at FROM dm_control WHERE slot=1'):null;
  const peers=available&&me.dm_enabled?await rows(db,`SELECT p.id,p.handle,p.display_name,p.color,profile_verified(p.id) AS verified,false AS has_avatar,
   (SELECT count(*) FROM direct_messages m WHERE m.author=p.id AND m.recipient=? AND m.seen=false AND m.hidden=0 AND m.expires>?) AS unread,
   (SELECT max(m.created) FROM direct_messages m WHERE ((m.author=p.id AND m.recipient=?) OR (m.author=? AND m.recipient=p.id)) AND m.hidden=0 AND m.expires>?) AS latest
   FROM profiles p WHERE p.id<>? AND p.dm_enabled AND p.age_confirmed=1 AND p.accepted_version=? AND approved_viewer(?,p.id) AND approved_viewer(p.id,?) ORDER BY latest DESC NULLS LAST,p.handle`,id,now(),id,id,now(),id,TERMS_VERSION,id,id):[];
  return json({available,enabled:!!me.dm_enabled,peers,groups:await groupInbox(env,me),ownerEnabled:control?.enabled||false,reviewedAt:control?.reviewed_at||null});
 }
 if(path==='/api/dm/preference'&&method==='POST'){
  const d=await body(request);if(typeof d.enabled!=='boolean')return err('Choose whether to allow messages.');
  if(d.enabled&&(!await dmGate(db,env)||d.reviewed!==true))return err('Review the message privacy rules before enabling.',403);
  await run(db,'UPDATE profiles SET dm_enabled=? WHERE id=?',d.enabled,id);if(!d.enabled)await run(db,'DELETE FROM dm_typing WHERE actor=? OR recipient=?',id,id);return json({enabled:d.enabled});
 }
 if(path==='/api/dm/erase-all'&&method==='POST'){
  const d=await body(request);if(d.confirm!=='DELETE')return err('Confirm deletion.');
  await run(db,'DELETE FROM direct_messages WHERE author=? OR recipient=?',id,id);await groupEraseAll(env,id);await letterEraseAll(env,id);return json({ok:true});
 }
 if(path==='/api/dm/owner'&&method==='POST'&&admin){
  const d=await body(request);if(typeof d.enabled!=='boolean')return err('Choose whether to enable messages.');
  if(d.enabled){
   const c=await first(db,'SELECT mode,instant_operated,community_paused,controller_reviewed_at FROM signup_control WHERE slot=1');
   if(d.reviewed!==true||d.monitor!==true||d.knownAdults!==true||!c?.controller_reviewed_at||c.mode==='public'||c.instant_operated||c.community_paused)return err('Complete the invited-adult messaging review before enabling.',403);
  }
  await run(db,'UPDATE dm_control SET enabled=?,reviewed_at=? WHERE slot=1',d.enabled,d.enabled?now():null);return json({enabled:d.enabled});
 }
 const dmShareRoute=path.match(/^\/api\/dm-share\/([a-f0-9-]{36})$/);
 if(dmShareRoute&&method==='GET'){
  if(!await dmGate(db,env)||!me.dm_enabled)return err('Messaging is not enabled.',403);
  const post=dmShareRoute[1];
  if(!await first(db,'SELECT 1 WHERE post_visible(?,?)',id,post))return err('This original is unavailable.',404);
  const peers=await rows(db,`SELECT p.id,p.handle,p.display_name,p.color,false AS has_avatar FROM profiles p
    WHERE p.id<>? AND p.dm_enabled AND p.age_confirmed=1 AND p.accepted_version=?
    AND approved_viewer(?,p.id) AND approved_viewer(p.id,?) AND post_visible(p.id,?) ORDER BY p.handle`,id,TERMS_VERSION,id,id,post);
  return json({peers});
 }
 const dmRoute=path.match(/^\/api\/dm\/([a-f0-9-]{36})(?:\/(read|delivered|erase|typing|search))?$/);
 if(dmRoute){
  const [,peer,action]=dmRoute;
  if(action==='erase'&&method==='POST'){
   const d=await body(request);if(d.confirm!=='DELETE')return err('Confirm deletion.');
   await run(db,'DELETE FROM direct_messages WHERE (author=? AND recipient=?) OR (author=? AND recipient=?)',id,peer,peer,id);await dmSignal(db,env,id,peer);return json({ok:true});
  }
  if(!await dmGate(db,env)||!me.dm_enabled)return err('Messaging is not enabled.',403);
  const partner=await dmPeer(db,id,peer);if(!partner)return err('This conversation is unavailable. Both members must approve each other and enable messages.',404);
  if(!action&&method==='GET'){
   const {messages}=await dmConversationRows(db,id,peer);const {messages:pins}=await dmConversationRows(db,id,peer,'pins');
   const t=await first(db,'SELECT expires FROM dm_typing WHERE actor=? AND recipient=? AND expires>?',peer,id,now());return json({peer:partner,typingForMs:Math.max(0,Math.min(7000,Number(t?.expires||0)-now())),messages,pins,stamp:await dmConversationStamp(db,id,peer)});
  }
  if(action==='search'&&method==='POST'){
   const d=await body(request),query=safeText(d.query,100);if(!query||query.length<2)return err('Search with 2–100 characters.');
   if(await limited(db,id,'dm-search',60))return err('Please slow down searches.',429);
   const stamp=await dmConversationStamp(db,id,peer),result=await dmConversationRows(db,id,peer,'search',query);if(stamp!==await dmConversationStamp(db,id,peer)||!await dmGate(db,env)||!await dmPeer(db,id,peer))return err('This conversation changed. Search again.',409);return json({...result,stamp});
  }
  if(action==='typing'&&method==='POST'){
   const d=await body(request);if(typeof d.active!=='boolean')return err('Invalid typing status.');
   if(d.active){
    if(await limited(db,id,'dm-typing',20,60000))return err('Please slow down typing updates.',429);
    const t=now();
    const r=await run(db,'INSERT INTO dm_typing(actor,recipient,expires) VALUES(?,?,?) ON CONFLICT(actor) DO UPDATE SET recipient=excluded.recipient,expires=excluded.expires WHERE dm_typing.recipient<>excluded.recipient OR dm_typing.expires<=?',id,peer,t+7000,t+3500);
    if(r.meta?.changes)await dmSignal(db,env,peer);
   }else{const r=await run(db,'DELETE FROM dm_typing WHERE actor=? AND recipient=?',id,peer);if(r.meta?.changes)await dmSignal(db,env,peer);}
   return json({ok:true});
  }
  if((action==='read'||action==='delivered')&&method==='POST'){
   const d=await body(request),received=Array.isArray(d.messages)?d.messages.filter(m=>validId(m?.id)&&Number.isSafeInteger(m.revision)&&m.revision>=1&&m.revision<=2147483647).slice(0,150):action==='read'&&Array.isArray(d.ids)?d.ids.filter(validId).slice(0,100).map(id=>({id,revision:1})):[];
   if(!received.length)return json({ok:true});
   await lockPair(db,id,peer);
   if(!await dmGate(db,env)||!await dmPeer(db,id,peer)||!await first(db,'SELECT 1 FROM profiles WHERE id=? AND dm_enabled AND privacy_paused_at IS NULL',id))return err('This conversation is unavailable.',404);
   const reading=action==='read';
   const marked=await run(db,`UPDATE direct_messages SET delivered=true${reading?',seen=true':''} WHERE author=? AND recipient=? AND hidden=0 AND expires>? AND ${reading?'(NOT seen OR NOT delivered)':'NOT delivered'} AND (id,revision) IN (${received.map(()=>'(?,?)').join(',')})`,peer,id,now(),...received.flatMap(m=>[m.id,m.revision]));
   if(marked.meta?.changes)await dmSignal(db,env,peer);
   return json({ok:true});
  }
  if(!action&&method==='POST'){
   const d=await body(request),text=safeText(d.text??'',1000),shared=d.sharePost!=null;
   if(shared&&(!validId(d.sharePost)||d.shareReviewed!==true||d.gifId!=null||d.replyTo!=null||d.voice!=null))return err('Review the original audience and choose one post or Reel.');
   if(!await validSharedGif(db,env,id,d.gifId)||text===null||(!text&&!d.gifId&&!shared&&!d.voice)||!sharingReviewed(d))return err('Write up to 1,000 characters or choose a library GIF and check the privacy reminder.');
   if(/https?:\/\/|www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|nl|io|gg)\b/i.test(text))return err('Links are not supported in private beta messages.');
   await lockPair(db,id,peer);
   if(!await dmGate(db,env)||!await dmPeer(db,id,peer))return err('This conversation is no longer available.',404);
   if(shared&&!await first(db,'SELECT p.id FROM posts p WHERE p.id=? AND post_visible(?,p.id) AND post_visible(?,p.id) FOR SHARE OF p',d.sharePost,id,peer))return err('The original is unavailable to one of you.',404);
   if(await limited(db,id,'dm-send',40)||await limited(db,id,'dm-minute',8,60000))return err('Please slow down and try again later.',429);
   const t=now();let reply=null;if(d.replyTo!=null){if(!validId(d.replyTo)||!Number.isSafeInteger(d.replyRevision)||d.replyRevision<1||d.replyRevision>2147483647)return err('Choose a valid message to reply to.');reply=await first(db,`SELECT m.id,m.revision FROM direct_messages m WHERE m.id=? AND ${dmPairWhere} FOR UPDATE`,d.replyTo,id,peer,peer,id,t);if(!reply||reply.revision!==d.replyRevision)return err('That original message has changed or is unavailable. Select it again, or send without a reply.',409);}
   if(d.voice!=null&&d.gifId)return err('A voice note may accompany text only.');let voice;try{voice=await voicePrepare(env,me,d)}catch(e){if(e.status)return err(e.message,e.status);throw e}
   const messageId=uid();await run(db,'INSERT INTO direct_messages(id,author,recipient,body,created,expires,gif_id,reply_to,is_reply,reply_revision,is_post_share,shared_post_id,has_voice) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',messageId,id,peer,text,t,t+30*DAY,d.gifId||null,reply?.id||null,!!reply,reply?.revision||null,shared,shared?d.sharePost:null,!!voice);await voiceAttach(db,'message',messageId,voice);await run(db,'DELETE FROM dm_typing WHERE actor=?',id);await dmSignal(db,env,id,peer);return json({ok:true},201);
  }
 }
 const dmUpgrade=path.match(/^\/api\/dm-message\/([a-f0-9-]{36})\/(pin|edit)$/);
 if(dmUpgrade&&method==='POST'){
  if(!await dmGate(db,env)||!me.dm_enabled)return err('Messaging is not enabled.',403);
  const [,mid,action]=dmUpgrade;
  const message=await first(db,'SELECT author,recipient FROM direct_messages WHERE id=? AND (author=? OR recipient=?) AND hidden=0 AND expires>?',mid,id,id,now());if(!message)return err('Message unavailable.',404);
  const peer=message.author===id?message.recipient:message.author;
  await lockPair(db,id,peer);
  if(!await dmGate(db,env)||!await dmPeer(db,id,peer))return err('Message unavailable.',404);
  const m=await first(db,`SELECT m.id,m.author,m.recipient,m.body,m.gif_id,m.revision,m.is_post_share FROM direct_messages m WHERE m.id=? AND ${dmPairWhere} FOR UPDATE`,mid,id,peer,peer,id,now());if(!m)return err('Message unavailable.',404);
  const d=await body(request);
  if(action==='pin'){
   if(typeof d.active!=='boolean')return err('Choose whether to pin the message.');
   if(d.active){
    const prior=await first(db,'SELECT 1 FROM dm_private_pins WHERE actor=? AND message=?',id,mid);if(prior)return json({pinned:true});
    const n=await first(db,`SELECT count(*) AS n FROM dm_private_pins p JOIN direct_messages m ON m.id=p.message WHERE p.actor=? AND ${dmPairWhere}`,id,id,peer,peer,id,now());if(n.n>=20)return err('You can pin up to 20 messages per conversation. Unpin one first.',409);
    if(await limited(db,id,'dm-pin',60))return err('Please slow down and try again later.',429);
    await run(db,'INSERT INTO dm_private_pins(actor,message,created) VALUES(?,?,?) ON CONFLICT DO NOTHING',id,mid,now());
   }else await run(db,'DELETE FROM dm_private_pins WHERE actor=? AND message=?',id,mid);
   return json({pinned:d.active});
  }
  if(m.author!==id)return err('Only the sender can edit a message.',403);
  const text=safeText(d.text??'',1000);if(text===null||(!text&&!m.gif_id&&!m.is_post_share&&!await voiceHas(db,'message',mid))||!sharingReviewed(d))return err('Write up to 1,000 characters and check the privacy reminder.');
  if(/https?:\/\/|www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|nl|io|gg)\b/i.test(text))return err('Links are not supported in private beta messages.');
  if(!Number.isSafeInteger(d.revision)||d.revision!==m.revision)return err('This message changed. Refresh and try again.',409);
  if(m.body===text)return json({ok:true,unchanged:true});
  if(await first(db,"SELECT 1 FROM reports WHERE target_type='message' AND target_id=? AND status='open'",mid))return err('This message cannot be edited right now.',409);
  if(await limited(db,id,'dm-edit',40))return err('Please slow down and try again later.',429);
  await run(db,'UPDATE direct_messages SET body=?,edited_at=?,revision=revision+1,seen=false,delivered=false WHERE id=?',text,now(),mid);
  await dmSignal(db,env,id,peer);return json({ok:true});
 }
 const dmReact=path.match(/^\/api\/dm-message\/([a-f0-9-]{36})\/reaction$/);
 if(dmReact&&method==='POST'){
  if(!await dmGate(db,env)||!me.dm_enabled)return err('Messaging is not enabled.',403);
  const mid=dmReact[1],m=await first(db,'SELECT author,recipient FROM direct_messages WHERE id=? AND (author=? OR recipient=?) AND hidden=0 AND expires>?',mid,id,id,now());
  if(!m)return err('Message unavailable.',404);
  const peer=m.author===id?m.recipient:m.author;
  await lockPair(db,id,peer);
  if(!await dmPeer(db,id,peer)||!await dmGate(db,env))return err('Message unavailable.',404);
  const d=await body(request);
  if(d.emoji!==null&&!commentEmojis.includes(d.emoji))return err('Choose a supported reaction.');
  const previous=await first(db,'SELECT emoji FROM dm_reactions WHERE message=? AND actor=?',mid,id);
  if((previous?.emoji||null)===d.emoji)return json({reactions:reactionList(await dmReactionRows(db,id,[mid]))});
  if(d.emoji===null)await run(db,'DELETE FROM dm_reactions WHERE message=? AND actor=?',mid,id);
  else{
   if(await limited(db,id,'dm-reaction',60))return err('Please slow down your interactions.',429);
   await run(db,'INSERT INTO dm_reactions(message,actor,emoji,created) SELECT id,?,?,? FROM direct_messages WHERE id=? AND (author=? OR recipient=?) AND hidden=0 AND expires>? ON CONFLICT(message,actor) DO UPDATE SET emoji=excluded.emoji,created=excluded.created',id,d.emoji,now(),mid,id,id,now());
  }
  await dmSignal(db,env,id,peer);return json({reactions:reactionList(await dmReactionRows(db,id,[mid]))});
 }
 const dmDelete=path.match(/^\/api\/dm-message\/([a-f0-9-]{36})$/);
 if(dmDelete&&method==='DELETE'){
  const m=await first(db,'SELECT author,recipient FROM direct_messages WHERE id=? AND (author=? OR recipient=?)',dmDelete[1],id,id);
  if(!m)return err('Message unavailable.',404);await run(db,'DELETE FROM direct_messages WHERE id=? AND (author=? OR recipient=?)',dmDelete[1],id,id);await dmSignal(db,env,m.author,m.recipient);return json({ok:true});
 }
 if(path==='/api/report'&&method==='POST'){
  const d=await body(request),reason=safeText(d.reason,300);
  if(!reason||!['post','profile','comment','story','message','status','group-message','letter','plan','plan-message','scrapbook-memory','scrapbook-album','guestbook-note'].includes(d.type)||!validId(d.target))return err('Choose a reason for your report.');
  let target;if(d.type==='guestbook-note')target=await guestbookReportTarget(env,id,d.target);else if(['scrapbook-memory','scrapbook-album'].includes(d.type))target=await scrapbookReportTarget(env,me,d.type,d.target);else if(d.type==='status'){target=await statusFor(db,env,id,d.target,true);if(target?.profile_id===id)target=null;}else if(d.type==='post')target=await canSee(db,id,d.target);else if(d.type==='story')target=await visibleStory(db,id,d.target);else if(d.type==='message')target=await first(db,'SELECT * FROM direct_messages WHERE id=? AND recipient=? AND expires>? AND hidden=0 FOR UPDATE',d.target,id,now());else if(d.type==='group-message')target=await groupReportTarget(env,me,d.target);else if(d.type==='letter')target=await letterReportTarget(env,me,d.target);else if(['plan','plan-message'].includes(d.type))target=await plansReportTarget(env,me,d.type,d.target);else if(d.type==='profile')target=!await unavailable(db,id,d.target)&&await first(db,'SELECT id FROM profiles WHERE id=?',d.target);else {const c=await first(db,'SELECT * FROM comments WHERE id=? AND hidden=0',d.target);target=c&&await canSee(db,id,c.post)&&await first(db,'SELECT 1 AS yes FROM posts WHERE id=? AND comment_thread_visible(?,?,author)',c.post,id,c.id)?c:null}
  if(!target)return err('Item not found.',404);
  const recentReports=await first(db,'SELECT count(*) AS n FROM reports WHERE reporter=? AND created>?',id,now()-3600000);if(recentReports.n>=12)return err('Too many reports this hour. Contact jourhelp@icloud.com for urgent safety issues.',429);
  const prior=await first(db,'SELECT id FROM reports WHERE reporter=? AND target_type=? AND target_id=? AND status=\'open\'',id,d.type,d.target);
  if(!prior){const reportId=uid();await run(db,'INSERT INTO reports(id,reporter,target_type,target_id,reason,created) VALUES(?,?,?,?,?,?)',reportId,id,d.type,d.target,reason,now());
   if(d.type==='guestbook-note')await guestbookCaptureReport(db,reportId,id,target);
   if(['scrapbook-memory','scrapbook-album'].includes(d.type))await scrapbookCaptureReport(db,reportId,id,target);
   if(d.type==='post'||d.type==='story')await pollReportEvidence(db,reportId,d.target);await voiceCaptureReport(db,d.type,d.target,reportId);
   if(target.gif_id)await artCaptureReport(db,env,reportId,id,target.gif_id);
   if(['message','group-message','letter','plan','plan-message'].includes(d.type))await run(db,'INSERT INTO dm_report_evidence(report,author,recipient,body,expires,gif_id) VALUES(?,?,?,?,?,?)',reportId,target.author,id,d.type==='message'&&target.is_post_share?'[Shared post or Reel] '+target.body:target.body,now()+30*DAY,target.gif_id||null);
   if(d.type==='plan')await run(db,'INSERT INTO jourplan_report_revisions(report,revision) VALUES(?,?)',reportId,target.revision);
   if(d.type==='profile')await shelvesCaptureReport(db,reportId,id,d.target,TERMS_VERSION,now());
   if(d.type==='status')await run(db,'INSERT INTO status_report_evidence(report,author,reporter,body,emoji,expires) VALUES(?,?,?,?,?,?)',reportId,target.profile_id,id,target.body,target.emoji,now()+30*DAY);
  }
  return json({ok:true});
 }
 if(path==='/api/moderation/verification')return verifiedRoute(request,env,me,TERMS_VERSION,verifiedOwner(identity,env,admin),{body});
 if(path==='/api/moderation/invites'&&method==='GET'&&admin){
  const settings=await first(db,'SELECT mode,max_accounts,controller_reviewed_at,controller_review_version,community_paused,instant_reviewed,safety_checked_at,instant_operated FROM signup_control WHERE slot=1');
  const invites=await rows(db,'SELECT email,created_at,expires_at FROM signup_invites WHERE expires_at>now() ORDER BY expires_at');
  return json({mode:settings?.mode||'closed',cap:settings?.max_accounts||25,inviteReviewDue:settings?.mode==='invite'&&settings.max_accounts>25&&(!settings.safety_checked_at||settings.safety_checked_at<=now()-DAY),available:!!env.JOURSTORY_PILOT_AVAILABLE,instantAvailable:!!env.JOURSTORY_INSTANT_AVAILABLE,communityPaused:!!settings?.community_paused,monitoringExpired:!!settings?.instant_operated&&(!settings.safety_checked_at||settings.safety_checked_at<=now()-DAY),safetyCheckedAt:settings?.safety_checked_at||null,reviewedAt:settings?.controller_reviewed_at||null,reviewVersion:settings?.controller_review_version||null,invites});
 }
 if(path==='/api/moderation/invites'&&method==='POST'&&admin){
  const d=await body(request),email=typeof d.email==='string'?d.email.toLowerCase().trim():'';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!['add','revoke'].includes(d.action))return err('Enter a valid email address and invite action.');
  if(d.action==='revoke'){await run(db,'DELETE FROM signup_invites WHERE email=?',email);return json({ok:true});}
  if(d.adultKnown!==true||d.permission!==true)return err('Confirm you know this person is an adult and have permission to invite them.');
  const days=Number(d.days);if(![1,3,7,14,30].includes(days))return err('Choose an invitation expiry.');
  await first(db,'SELECT pg_advisory_xact_lock(4921290001)');const count=await first(db,'SELECT count(*) AS n FROM signup_invites WHERE expires_at>now() AND email<>?',email),cap=await first(db,'SELECT max_accounts FROM signup_control WHERE slot=1'),seats=await first(db,'SELECT count(*) AS n FROM auth.users');if(Number(seats.n)>=Math.min(250,Number(cap.max_accounts))||count.n>=Math.min(249,Number(cap.max_accounts)-1))return err('The current pilot invitation limit has been reached.',429);
  await run(db,'INSERT INTO signup_invites(email,expires_at) VALUES(?,now()+?*interval \'1 day\') ON CONFLICT(email) DO UPDATE SET expires_at=excluded.expires_at,created_at=now()',email,days);
  return json({ok:true});
 }
 if(path==='/api/moderation/pilot-mode'&&method==='POST'&&admin){
  await first(db,'SELECT pg_advisory_xact_lock(4921290001)');const d=await body(request);if(!['closed','invite','public'].includes(d.mode))return err('Choose a registration mode.');
  if(d.mode==='public'){
   if(!env.JOURSTORY_PILOT_AVAILABLE||!env.JOURSTORY_INSTANT_AVAILABLE||d.reviewed!==true||d.monitoring!==true||d.adultOnly!==true||d.providerReview!==true||d.riskReview!==true)return err('Instant signup remains unavailable until the safeguards and owner review are complete.');
   const gate=await first(db,'SELECT community_paused,safety_checked_at FROM signup_control WHERE slot=1');if(gate?.community_paused)return err('Resume the community before opening registration.');if(!gate?.safety_checked_at||gate.safety_checked_at<=now()-DAY)return err('Complete the daily safety check first.');
   await run(db,'UPDATE signup_control SET mode=?,max_accounts=25,controller_reviewed_at=?,controller_review_version=?,instant_reviewed=true,instant_operated=true WHERE slot=1','public',now(),TERMS_VERSION);
  }else if(d.mode==='invite'){
   if(!env.JOURSTORY_PILOT_AVAILABLE||d.reviewed!==true||d.monitoring!==true||d.adultOnly!==true)return err('Confirm the privacy assessment, monitoring availability, and selected adult-only invitation rules first.');
   const gate=await first(db,'SELECT community_paused FROM signup_control WHERE slot=1');if(gate?.community_paused)return err('Resume the community before opening registration.');
   await run(db,'UPDATE signup_control SET mode=?,max_accounts=least(max_accounts,250),controller_reviewed_at=?,controller_review_version=?,instant_reviewed=false WHERE slot=1','invite',now(),TERMS_VERSION);
  }else await run(db,"UPDATE signup_control SET mode='closed',instant_reviewed=false WHERE slot=1");
  return json({ok:true,mode:d.mode});
 }
 if(path==='/api/moderation/safety-check'&&method==='GET'&&admin){
  const stats=await first(db,`SELECT (SELECT count(*) FROM reports WHERE status='open') AS member_reports,
    (SELECT count(*) FROM reports WHERE status='open' AND (reason ILIKE 'Suspected underage account%' OR reason ILIKE 'Unsafe or inappropriate content%' OR reason ILIKE 'Privacy concern%') AND created<?) AS overdue_priority,
    (SELECT count(*) FROM legal_notices WHERE status IN ('open','escalated')) AS open_notices,
    (SELECT count(*) FROM legal_notices WHERE kind='privacy' AND status IN ('open','escalated') AND created<?) AS overdue_privacy,
    (SELECT count(*) FROM moderation_actions WHERE appeal_status='open') AS open_appeals`,now()-12*3600000,now()-21*DAY);
  const gate=await first(db,'SELECT safety_checked_at FROM signup_control WHERE slot=1');
  return json({stats,checkedAt:gate?.safety_checked_at||null,validUntil:gate?.safety_checked_at?gate.safety_checked_at+DAY:null});
 }
 if(path==='/api/moderation/safety-check'&&method==='POST'&&admin){
  const d=await body(request);if(d.reportsReviewed!==true||d.inboxReviewed!==true||d.available!==true)return err('Review reports, mailbox and privacy requests, and confirm availability.');
  const overdue=await first(db,`SELECT (SELECT count(*) FROM reports WHERE status='open' AND (reason ILIKE 'Suspected underage account%' OR reason ILIKE 'Unsafe or inappropriate content%' OR reason ILIKE 'Privacy concern%') AND created<?)+(SELECT count(*) FROM legal_notices WHERE kind='privacy' AND status IN ('open','escalated') AND created<?) AS n`,now()-12*3600000,now()-21*DAY);
  if(overdue.n>0)return err('Review overdue priority reports and privacy requests before recording the check.',409);
  await run(db,'UPDATE signup_control SET safety_checked_at=? WHERE slot=1',now());return json({ok:true,checkedAt:now(),validUntil:now()+DAY});
 }
 if(path==='/api/moderation/community-pause'&&method==='POST'&&admin){
  const d=await body(request);if(typeof d.active!=='boolean')return err('Choose a pause action.');
  if(d.active){await run(db,"UPDATE signup_control SET community_paused=true,mode='closed',instant_reviewed=false WHERE slot=1");}
  else await run(db,"UPDATE signup_control SET community_paused=false,mode='closed' WHERE slot=1");
  return json({ok:true,communityPaused:d.active});
 }
 if(path==='/api/moderation'&&method==='GET'&&admin)return json({reports:await pollModerationRows(db,await rows(db,`SELECT r.id,r.target_type,r.target_id,r.reason,r.status,r.created,(SELECT a.duration_ms FROM voice_report_evidence e JOIN voice_assets a ON a.id=e.asset WHERE e.report=r.id AND e.expires>(extract(epoch from clock_timestamp())*1000)::bigint) AS voice_report,CASE r.target_type WHEN 'guestbook-note' THEN (SELECT body FROM dm_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) WHEN 'scrapbook-memory' THEN (SELECT content FROM scrapbook_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) WHEN 'scrapbook-album' THEN (SELECT content FROM scrapbook_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) WHEN 'post' THEN (SELECT body FROM posts WHERE id=r.target_id) WHEN 'comment' THEN (SELECT body FROM comments WHERE id=r.target_id) WHEN 'story' THEN (SELECT body FROM stories WHERE id=r.target_id) WHEN 'status' THEN (SELECT concat_ws(' ',NULLIF(emoji,''),NULLIF(body,'')) FROM status_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) WHEN 'letter' THEN (SELECT body FROM dm_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) WHEN 'plan' THEN (SELECT body FROM dm_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) WHEN 'plan-message' THEN (SELECT body FROM dm_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) WHEN 'group-message' THEN (SELECT body FROM dm_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) WHEN 'message' THEN (SELECT body FROM dm_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) ELSE (SELECT display_name||' @'||handle||' '||bio FROM profiles WHERE id=r.target_id) END AS content,(SELECT content FROM profile_shelf_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) AS shelf_report,CASE r.target_type WHEN 'scrapbook-memory' THEN (SELECT content FROM scrapbook_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) WHEN 'scrapbook-album' THEN (SELECT content FROM scrapbook_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) WHEN 'post' THEN (SELECT gif_id FROM posts WHERE id=r.target_id) WHEN 'comment' THEN (SELECT gif_id FROM comments WHERE id=r.target_id) WHEN 'profile' THEN (SELECT banner_gif FROM profiles WHERE id=r.target_id AND approved_viewer(r.reporter,id)) WHEN 'group-message' THEN (SELECT gif_id FROM dm_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) WHEN 'message' THEN (SELECT gif_id FROM dm_report_evidence WHERE report=r.id AND expires>(extract(epoch from clock_timestamp())*1000)::bigint) END AS gif_id,(SELECT marker FROM custom_art_reports e WHERE e.report=r.id AND e.expires>(extract(epoch from clock_timestamp())*1000)::bigint) AS art_report, EXISTS(SELECT 1 FROM reels v WHERE v.post=r.target_id AND r.target_type='post') AS has_reel, CASE WHEN r.target_type='post' THEN (SELECT CASE WHEN p.image_key IS NOT NULL THEN 1+(SELECT count(*) FROM post_carousel_photos c WHERE c.post=p.id) ELSE 0 END FROM posts p WHERE p.id=r.target_id) ELSE 0 END AS reported_photo_count, EXISTS(SELECT 1 FROM scrapbook_report_evidence e WHERE e.report=r.id AND e.image_key IS NOT NULL AND e.expires>(extract(epoch from clock_timestamp())*1000)::bigint) AS has_scrapbook_photo FROM reports r ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END,created DESC LIMIT 100`))});
 if(path==='/api/safety'&&method==='GET')return json({actions:await rows(db,'SELECT id,target_type,target_id,reason,basis,action,created,appeal,appeal_status FROM moderation_actions WHERE recipient=? ORDER BY created DESC',id)});
 if(path.startsWith('/api/appeal/')&&method==='POST'){
  const actionId=path.split('/').pop(),d=await body(request),appeal=safeText(d.appeal,1200);if(!appeal)return err('Explain why the action should be reviewed.');
  const a=await first(db,'SELECT id,appeal_status FROM moderation_actions WHERE id=? AND recipient=?',actionId,id);if(!a||a.appeal_status)return err('This decision is unavailable or has already been appealed.',409);
  await run(db,"UPDATE moderation_actions SET appeal=?,appeal_status='open' WHERE id=? AND recipient=?",appeal,actionId,id);return json({ok:true});
 }
 if(path==='/api/moderation/appeals'&&method==='GET'&&admin)return json({appeals:await rows(db,"SELECT id,target_type,target_id,reason,basis,action,created,appeal,appeal_status FROM moderation_actions WHERE appeal_status IS NOT NULL ORDER BY created DESC LIMIT 100")});
 if(path.startsWith('/api/moderation/appeal/')&&method==='POST'&&admin){
  const aid=path.split('/').pop(),d=await body(request),reason=safeText(d.reason,1000),a=await first(db,"SELECT * FROM moderation_actions WHERE id=? AND appeal_status='open'",aid);
  if(!a||!reason||!['upheld','restored'].includes(d.action))return err('Choose an appeal decision with reasons.');
  if(d.action==='restored'&&a.target_type==='guestbook-note'){if(!await guestbookRestore(db,a.target_id,a.recipient))return err('The note is deleted, expired or no longer eligible. It cannot be restored.');}
  else if(d.action==='restored'&&a.target_type==='status'){const item=await first(db,'SELECT id FROM profile_statuses WHERE id=? AND profile_id=? AND (expires IS NULL OR expires>?)',a.target_id,a.recipient,now());if(!item)return err('The status was replaced, removed or expired; it cannot be restored.');await run(db,'UPDATE profile_statuses SET hidden=0 WHERE id=?',a.target_id);}
  else if(d.action==='restored'){const tables={post:'posts',comment:'comments',story:'stories',message:'direct_messages','group-message':'chat_group_messages',letter:'open_when_letters','scrapbook-memory':'scrapbook_memories'},table=tables[a.target_type];if(!table)return err('This item cannot be restored.');const item=await first(db,'SELECT id FROM '+table+' WHERE id=?'+(['stories','direct_messages','chat_group_messages','open_when_letters'].includes(table)?' AND expires>?':''),...([a.target_id,...(['stories','direct_messages','chat_group_messages','open_when_letters'].includes(table)?[now()]:[])]));if(!item)return err('The item was deleted or the story expired; it cannot be restored.');await run(db,'UPDATE '+table+' SET hidden=0 WHERE id=?',a.target_id)}
  await run(db,'UPDATE moderation_actions SET appeal_status=? WHERE id=?',d.action+': '+reason,aid);
  return json({ok:true});
 }
 if(path==='/api/moderation/legal-notices'&&method==='GET'&&admin)return json({notices:await rows(db,`SELECT id,kind,name,email,location,explanation,anonymous_exception,created,status,resolution,reviewed,receipt_sent_at,decision_sent_at FROM legal_notices WHERE ${url.searchParams.get('kind')==='contact'?"kind<>'illegal-content'":"kind='illegal-content'"} ORDER BY CASE WHEN email<>'' AND receipt_sent_at IS NULL THEN 0 WHEN status IN ('open','escalated') THEN 1 WHEN email<>'' AND decision_sent_at IS NULL THEN 2 ELSE 3 END,created DESC LIMIT 100`)});
 if(path==='/api/moderation/notice-dispatch'&&method==='POST'&&admin){const d=await body(request);if(!validId(d.id)||!['receipt','decision'].includes(d.kind))return err('Choose a notice and the email you actually sent.');const n=await first(db,'SELECT email,status,resolution FROM legal_notices WHERE id=?',d.id);if(!n||!n.email||(d.kind==='decision'&&!n.resolution))return err('This dispatch cannot be recorded yet.');await run(db,'UPDATE legal_notices SET '+(d.kind==='receipt'?'receipt_sent_at':'decision_sent_at')+'=? WHERE id=?',now(),d.id);return json({ok:true});}
 if(path.startsWith('/api/moderation/legal-notice/')&&method==='POST'&&admin){
  const nid=path.split('/').pop(),d=await body(request),reason=safeText(d.reason,1200),n=await first(db,'SELECT id,kind FROM legal_notices WHERE id=?',nid);if(!n||!reason||!['dismissed','actioned','escalated'].includes(d.action))return err('Record the decision and reasons.');
  if(d.hide===true){if(n.kind!=='illegal-content')return err('Use the separate illegal-content notice or moderation queue to restrict content.');const tables={post:'posts',comment:'comments',story:'stories'},table=tables[d.targetType],basis=safeText(d.basis,300);if(!table||!validId(d.targetId)||!basis||d.action!=='actioned')return err('To hide content, identify the exact item and legal or rule basis.');const item=await first(db,'SELECT author FROM '+table+' WHERE id=?',d.targetId);if(!item)return err('Content not found. Check its ID.');await run(db,'UPDATE '+table+' SET hidden=1 WHERE id=?',d.targetId);await recordModeration(db,{recipient:item.author,type:d.targetType,target:d.targetId,reason,basis,action:'Content hidden by human moderator following an illegal-content notice'});}
  await run(db,'UPDATE legal_notices SET status=?,resolution=?,reviewed=?,decision_sent_at=NULL WHERE id=?',d.action,reason,now(),nid);return json({ok:true});
 }
 if(path==='/api/moderation/suspensions'&&method==='GET'&&admin)return json({suspensions:await rows(db,'SELECT ms.profile_id,ms.reason,ms.basis,ms.created,p.handle,p.display_name FROM member_suspensions ms JOIN profiles p ON p.id=ms.profile_id ORDER BY ms.created DESC LIMIT 100')});
 if(path==='/api/moderation/suspension'&&method==='POST'&&admin){
  const d=await body(request),target=d.profileId,reason=safeText(d.reason,1200),basis=safeText(d.basis,300);
  if(!validId(target)||!reason||!basis||!['pause','restore'].includes(d.action))return err('Choose a member and record a reason and rule or legal basis.');
  if(target===me.id)return err('The owner cannot suspend their own account.',403);
  const targetProfile=await first(db,'SELECT id FROM profiles WHERE id=?',target);if(!targetProfile)return err('Member not found.',404);
  if(d.action==='pause'){await run(db,'INSERT INTO member_suspensions(profile_id,basis,reason,created) VALUES(?,?,?,?) ON CONFLICT(profile_id) DO UPDATE SET basis=excluded.basis,reason=excluded.reason,created=excluded.created',target,basis,reason,now());}
  else {await run(db,'DELETE FROM member_suspensions WHERE profile_id=?',target);}
  await recordModeration(db,{recipient:target,type:'profile',target,reason,basis,action:d.action==='pause'?'Membership paused by human moderator':'Membership restored by human moderator'});
  if(validId(d.reportId))await run(db,"UPDATE reports SET status=? WHERE id=? AND target_type='profile' AND target_id=?",d.action==='pause'?'hidden':'dismissed',d.reportId,target);
  return json({ok:true});
 }
 if(path==='/api/maintenance'&&method==='POST'&&admin)return json(await fullMaintenance(env,'owner-manual'));
 if(path==='/api/maintenance'&&method==='GET'&&admin){const r=await first(db,'SELECT last_run,last_success,stories_removed,objects_removed,errors,last_source FROM retention_state WHERE slot=1');return json({...r||{last_run:null,last_success:null,stories_removed:0,objects_removed:0,errors:0},pending:(await first(db,'SELECT count(*) AS n FROM media_cleanup_queue')).n,expired:(await first(db,'SELECT count(*) AS n FROM stories WHERE expires<=?',now())).n});}
 if(path.startsWith('/api/moderation/')&&method==='POST'&&admin){
  const reportId=path.split('/').pop(),d=await body(request),r=await first(db,'SELECT * FROM reports WHERE id=?',reportId),reason=safeText(d.reason,1200),basis=safeText(d.basis,300);
  if(!r||!['dismiss','hide','remove'].includes(d.action)||!reason||!basis)return err('Provide a reason and rule or legal basis for your decision.');
  if(['hide','remove'].includes(d.action)&&r.target_type==='guestbook-note'){const item=await guestbookModerate(db,reportId,r.target_id,d.action);if(!item)return err('Reported guestbook evidence is no longer available.',404);await recordModeration(db,{recipient:item.author,type:'guestbook-note',target:r.target_id,reason,basis,action:item.current?(d.action==='remove'?'Guestbook note removed by human moderator':'Guestbook note hidden by human moderator'):'Previously reported guestbook note no longer visible; review recorded by human moderator'});}
  else if(['hide','remove'].includes(d.action)&&r.target_type==='status'){
   const item=await first(db,'SELECT author FROM status_report_evidence WHERE report=? AND expires>?',reportId,now());
   if(!item)return err('Reported status evidence is no longer available.',404);
   const current=await first(db,'SELECT id FROM profile_statuses WHERE id=? AND profile_id=? AND (expires IS NULL OR expires>?)',r.target_id,item.author,now());
   if(current){
    if(d.action==='remove')await run(db,'DELETE FROM profile_statuses WHERE id=? AND profile_id=?',r.target_id,item.author);
    else await run(db,'UPDATE profile_statuses SET hidden=1 WHERE id=? AND profile_id=?',r.target_id,item.author);
   }
   await recordModeration(db,{recipient:item.author,type:'status',target:r.target_id,reason,basis,action:current?(d.action==='remove'?'Status removed by human moderator':'Status hidden by human moderator'):'Previously reported status no longer visible; review recorded by human moderator'});
  }else if(['hide','remove'].includes(d.action)&&['scrapbook-memory','scrapbook-album'].includes(r.target_type)){
   const evidence=await first(db,'SELECT author FROM scrapbook_report_evidence WHERE report=? AND expires>?',reportId,now());
   if(!evidence)return err('Reported scrapbook evidence is no longer available.',404);
   if(r.target_type==='scrapbook-album')await run(db,'DELETE FROM scrapbook_albums WHERE id=? AND owner=?',r.target_id,evidence.author);
   else if(d.action==='remove')await run(db,'DELETE FROM scrapbook_memories WHERE id=? AND author=?',r.target_id,evidence.author);
   else await run(db,'UPDATE scrapbook_memories SET hidden=1 WHERE id=? AND author=?',r.target_id,evidence.author);
   await recordModeration(db,{recipient:evidence.author,type:r.target_type,target:r.target_id,reason,basis,action:r.target_type==='scrapbook-album'?'Scrapbook closed by human moderator':d.action==='remove'?'Memory removed by human moderator':'Memory hidden by human moderator'});
  }else if(['hide','remove'].includes(d.action)&&['plan','plan-message'].includes(r.target_type)){
   const item=await first(db,'SELECT author FROM dm_report_evidence WHERE report=? AND expires>?',reportId,now());
   if(!item)return err('Reported plan evidence is no longer available.',404);
   if(r.target_type==='plan'){
    const revision=await first(db,'SELECT revision FROM jourplan_report_revisions WHERE report=?',reportId);
    if(revision)await run(db,'DELETE FROM jourplans WHERE id=? AND creator=? AND revision=?',r.target_id,item.author,revision.revision);
   }else if(d.action==='remove')await run(db,'DELETE FROM jourplan_messages WHERE id=? AND author=?',r.target_id,item.author);
   else await run(db,'UPDATE jourplan_messages SET hidden=1 WHERE id=? AND author=?',r.target_id,item.author);
   await recordModeration(db,{recipient:item.author,type:r.target_type,target:r.target_id,reason,basis,action:'Reported plan content restricted by human moderator; changed or unavailable original content was not affected'});
  }else if(['hide','remove'].includes(d.action)&&['message','group-message','letter'].includes(r.target_type)){
   const item=await first(db,'SELECT author FROM dm_report_evidence WHERE report=? AND expires>?',reportId,now());
   if(!item)return err('Reported message evidence is no longer available.',404);
   const table=r.target_type==='message'?'direct_messages':r.target_type==='letter'?'open_when_letters':'chat_group_messages';
   if(d.action==='remove')await run(db,'DELETE FROM '+table+' WHERE id=?',r.target_id);else await run(db,'UPDATE '+table+' SET hidden=1 WHERE id=?',r.target_id);
   await recordModeration(db,{recipient:item.author,type:r.target_type,target:r.target_id,reason,basis,action:d.action==='remove'?'Message removed by human moderator':'Message hidden by human moderator'});
  }else if(['hide','remove'].includes(d.action)){
   const tables={post:'posts',comment:'comments',story:'stories'},table=tables[r.target_type];if(!table)return err('Profile reports require manual review of membership and a documented reason.');
   const item=await first(db,'SELECT author FROM '+table+' WHERE id=?',r.target_id);if(!item)return err('Content is no longer available.',404);
   if(d.action==='remove')await run(db,'DELETE FROM '+table+' WHERE id=?',r.target_id);else await run(db,'UPDATE '+table+' SET hidden=1 WHERE id=?',r.target_id);
   await recordModeration(db,{recipient:item.author,type:r.target_type,target:r.target_id,reason,basis,action:d.action==='remove'?'Content removed by human moderator':'Content hidden by human moderator'});
  }
  await run(db,'UPDATE reports SET status=? WHERE id=?',d.action==='remove'?'removed':d.action==='hide'?'hidden':'dismissed',reportId);return json({ok:true});
 }
 if(path==='/api/account'&&method==='DELETE'){
  const d=await body(request);if(d.confirm!=='DELETE')return err('Type DELETE to confirm.');await run(db,'DELETE FROM signup_links WHERE claimed_auth_id=?',auth);
  await run(db,'DELETE FROM profiles WHERE id=? AND auth_id=?',id,auth);await run(db,'DELETE FROM site_admin WHERE auth_id=?',auth);return json({ok:true,authDeletionRequired:true});
 }
 return err('Not found.',404);
}
