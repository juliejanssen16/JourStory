const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin','x-robots-tag':'noindex, nofollow'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,'content-type':'application/json; charset=utf-8'}});
const err=(message,status=400)=>json({error:message},status);
const now=()=>Date.now(), uid=()=>crypto.randomUUID();
const colors=['rose','lavender','peach','sage','blue','plum'];
const TERMS_VERSION='2026-12-22-beta-3';
const DAY=86400000;
const accepted=p=>!!p&&p.age_confirmed===1&&p.accepted_version===TERMS_VERSION;
const first=(db,s,...a)=>db.prepare(s).bind(...a).first();
const rows=async(db,s,...a)=>(await db.prepare(s).bind(...a).all()).results||[];
const run=(db,s,...a)=>db.prepare(s).bind(...a).run();
const publicProfile=p=>p&&({id:p.id,handle:p.handle,display_name:p.display_name,bio:p.bio,color:p.color,created:p.created,has_avatar:!!p.avatar_key});
const safeText=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim():null;
const validId=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const allowed=(alias='p')=>`NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.actor=? AND b.target=${alias}.author) OR (b.target=? AND b.actor=${alias}.author))`;
async function body(req){
 if(!req.headers.get('content-type')?.includes('application/json'))throw Object.assign(new Error('Use JSON.'),{status:415});
 if(Number(req.headers.get('content-length')||0)>2600000)throw Object.assign(new Error('Image or request is too large.'),{status:413});
 const raw=await req.text();if(raw.length>2600000)throw Object.assign(new Error('Image or request is too large.'),{status:413});
 try{const data=JSON.parse(raw);if(!data||typeof data!=='object'||Array.isArray(data))throw new Error();return data}catch{throw Object.assign(new Error('Invalid request.'),{status:400})}
}
function isTrustedWrite(req){
 const u=new URL(req.url),origin=req.headers.get('origin');
 // A custom header and same-origin write policy prevent cross-site form submission.
 return req.headers.get('x-jourstory')==='1'&&(!origin||origin===u.origin);
}
async function canSee(db,me,id){
 return first(db,`SELECT p.* FROM posts p WHERE p.id=? AND p.hidden=0 AND ${allowed()}`,id,me,me);
}
async function unavailable(db,a,b){
 return !!await first(db,'SELECT 1 AS blocked FROM blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?) LIMIT 1',a,b,b,a);
}
async function postRows(db,me,where='',args=[],offset=0){
 return rows(db,`SELECT p.id,p.author,p.body,p.alt,p.created,CASE WHEN p.image_key IS NULL THEN 0 ELSE 1 END AS has_image,
   u.id AS user_id,u.handle,u.display_name,u.color,(u.avatar_key IS NOT NULL) AS has_avatar,
   (SELECT count(*) FROM likes l WHERE l.post=p.id) AS likes,
   (SELECT count(*) FROM comments c WHERE c.post=p.id AND c.hidden=0 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.actor=? AND b.target=c.author) OR (b.target=? AND b.actor=c.author))) AS comments,
   EXISTS(SELECT 1 FROM likes l WHERE l.post=p.id AND l.actor=?) AS liked,
   EXISTS(SELECT 1 FROM bookmarks b WHERE b.post=p.id AND b.actor=?) AS saved
   FROM posts p JOIN profiles u ON u.id=p.author WHERE p.hidden=0 AND ${allowed()} ${where}
   ORDER BY p.created DESC,p.id DESC LIMIT 25 OFFSET ?`,me,me,me,me,me,me,...args,offset);
}
async function notice(db,target,actor,kind,post=null){
 if(actor===target)return;
 // At most one notice per matching interaction, so re-liking cannot flood a notification list.
 const prior=await first(db,'SELECT id FROM notices WHERE target=? AND actor=? AND kind=? AND (post=? OR (post IS NULL AND ? IS NULL))',target,actor,kind,post,post);
 if(!prior)await run(db,'INSERT INTO notices(id,target,actor,kind,post,created) VALUES(?,?,?,?,?,?)',uid(),target,actor,kind,post,now());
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
 return first(db,`SELECT s.* FROM stories s WHERE s.id=? AND s.hidden=0 AND s.expires>? AND ${allowed('s')}`,storyId,now(),actor,actor);
}
async function isReferenced(db,key){
 return !!await first(db,'SELECT 1 AS yes FROM profiles WHERE avatar_key=? UNION ALL SELECT 1 FROM posts WHERE image_key=? UNION ALL SELECT 1 FROM stories WHERE image_key=? LIMIT 1',key,key,key);
}
async function drainMediaQueue(env){
 const db=env.DB,queue=await rows(db,'SELECT object_key FROM media_cleanup_queue ORDER BY queued,object_key LIMIT 100');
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
   if(!/^(avatars|posts|stories)\/[a-f0-9-]{36}$/.test(obj.key)||!(new Date(obj.uploaded).getTime()<=now()-DAY))continue;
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
 const n=await run(db,"DELETE FROM legal_notices WHERE status<>'open' AND reviewed<?",now()-180*DAY);
 await run(db,"DELETE FROM reports WHERE status<>'open' AND created<?",now()-180*DAY);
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
 const external=source==='private-service'||source==='github-workflow';
 const lease=await run(db,'UPDATE retention_state SET lease_until=?,last_source=? WHERE slot=1 AND lease_until<=?'+(external?' AND (last_run IS NULL OR last_run<=?)':''),t+10*60*1000,source,t,...(external?[t-10*60*1000]:[]));
 if(!lease.meta?.changes)return {ok:true,busy:true,errors:0,pending:0};
 try{const r=await pruneExpired(env,true);return {...r,ok:r.errors===0}}
 catch{await run(db,'UPDATE retention_state SET last_run=?,errors=1 WHERE slot=1',now());return {ok:false,errors:1,pending:0}}
 finally{await run(db,'UPDATE retention_state SET lease_until=0 WHERE slot=1 AND lease_until=?',t+10*60*1000)}
}
function signupOpen(env){return env.JOURSTORY_OPEN_REGISTRATION==='1'}
async function recordModeration(db,{recipient,type,target,reason,basis,action}){
 if(recipient)await run(db,'INSERT INTO moderation_actions(id,recipient,target_type,target_id,reason,basis,action,created) VALUES(?,?,?,?,?,?,?,?)',uid(),recipient,type,target,reason,basis,action,now());
}
async function handleLegalNotice(request,env,auth){
 if(!env.DB)return err('Reporting is temporarily unavailable.',503);
 if(!isTrustedWrite(request))return err('Submit notices from JourStory.',403);
 const d=await body(request), name=safeText(d.name||'',100),email=safeText(d.email||'',254),location=safeText(d.location,500),explanation=safeText(d.explanation,2200),exception=d.exception===true;
 if(!location||!explanation||d.goodFaith!==true||name===null||email===null)return err('Provide the exact location, explanation and good-faith declaration.');
 if(!exception&&(!name||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return err('Provide your name and valid email unless the narrow child sexual abuse reporting exception applies.');
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return err('Email address is invalid.');
 const db=env.DB,recent=await first(db,'SELECT count(*) AS n FROM legal_notices WHERE email=? AND created>?',email,now()-3600000);
 if(recent.n>=12)return err('Too many notices from this address. Please use the contact channel for urgent legal reports.',429);
 const profile=auth?await first(db,'SELECT id FROM profiles WHERE auth_id=?',auth):null,ref=uid();
 await run(db,'INSERT INTO legal_notices(id,reporter,name,email,location,explanation,anonymous_exception,good_faith,created) VALUES(?,?,?,?,?,?,?,?,?)',ref,profile?.id||null,name,email,location,explanation,exception?1:0,1,now());
 return json({reference:ref,status:'received'},201);
}
async function handler(request,env,ctx){
 const url=new URL(request.url),path=url.pathname,method=request.method;
 if(method==='GET'&&path==='/')return new Response(PAGE,{headers:{...headers,'content-type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"}});
 if(method==='GET'&&path==='/style.css')return new Response(CSS,{headers:{...headers,'content-type':'text/css; charset=utf-8'}});
 if(method==='GET'&&path==='/client.js')return new Response(CLIENT,{headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
 if(method==='GET'&&path==='/favicon.svg')return new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="18" fill="#edb7cf"/><path d="M32 46S11 34 14 22C17 12 27 13 32 21C37 13 47 12 50 22C53 34 32 46 32 46Z" fill="#fff"/><path d="M25 29h14M25 35h9" stroke="#ad507c" stroke-width="2.6" stroke-linecap="round"/></svg>',{headers:{...headers,'content-type':'image/svg+xml'}});
 if(!path.startsWith('/api/')&&!path.startsWith('/media/'))return err('Not found.',404);
 const auth=request.headers.get('oai-authenticated-user-id');
 if(path==='/api/maintenance-job'&&method==='POST'){
  // Gateway service access is supported only while the whole Site is owner-private.
  // Never enable this explicit private-beta flag on a public Site. Public calls instead require a signed workflow identity.
  const privateJob=env.JOURSTORY_PRIVATE_CLEANUP==='1'&&!auth&&!request.headers.get('origin')&&request.headers.get('x-jourstory-service-maintenance')==='1'&&url.origin===env.JOURSTORY_PRIVATE_ORIGIN&&!signupOpen(env);
  const bearer=request.headers.get('authorization')||'';
  const workflowJob=!privateJob&&env.JOURSTORY_PUBLIC_CLEANUP==='1'&&bearer.startsWith('Bearer ')&&await verifyMaintenanceOidc(bearer.slice(7));
  if(!privateJob&&!workflowJob)return err('Maintenance authorization required.',403);
  const r=await fullMaintenance(env,privateJob?'private-service':'github-workflow');
  // No records, user identifiers, object keys, or text leave this endpoint.
  const payload={ok:r.ok,busy:!!r.busy,errors:r.errors,pending:r.pending};
  if(privateJob&&env.DB){payload.openReports=(await first(env.DB,"SELECT count(*) AS n FROM reports WHERE status='open'")).n;payload.openNotices=(await first(env.DB,"SELECT count(*) AS n FROM legal_notices WHERE status='open'")).n;payload.openAppeals=(await first(env.DB,"SELECT count(*) AS n FROM moderation_actions WHERE appeal_status='open'")).n;}
  return json(payload,r.ok?200:503);
 }
 if(path==='/api/legal'&&method==='GET')return json({documents:LEGAL,version:TERMS_VERSION,age:18});
 if(path==='/api/legal/notice'&&method==='POST')return handleLegalNotice(request,env,auth);
 if(path==='/api/legal/notice-status'&&method==='POST'){
  if(!env.DB||!isTrustedWrite(request))return err('Use the JourStory reporting page.',403);
  const d=await body(request),ref=d.reference,email=typeof d.email==='string'?d.email.trim().toLowerCase():'';
  if(!validId(ref))return err('Notice not found.',404);
  const n=await first(env.DB,'SELECT status,resolution,reviewed FROM legal_notices WHERE id=? AND lower(email)=?',ref,email);
  if(!n)return err('Notice not found. Check the reference and email.',404);return json(n);
 }
 if(path==='/api/me'&&method==='GET'&&!auth)return json({signedIn:false,profile:null,registrationOpen:signupOpen(env),termsRequired:true,termsVersion:TERMS_VERSION});
 if(!auth)return err('Please sign in first.',401);
 if(!env.DB)return err('The JourStory database is not ready.',503);
 const db=env.DB;
 const me=await first(db,'SELECT * FROM profiles WHERE auth_id=?',auth);
 const admin=!!await first(db,'SELECT 1 AS yes FROM site_admin WHERE slot=1 AND auth_id=?',auth);
 if(path==='/api/me'&&method==='GET')return json({signedIn:true,profile:publicProfile(me),admin,registrationOpen:signupOpen(env)||admin,termsRequired:!accepted(me),termsVersion:TERMS_VERSION});
 if(method!=='GET'&&!isTrustedWrite(request))return err('That action must come from JourStory.',403);
 if(path==='/api/accept'&&method==='POST'){
  if(!me)return err('Create your profile first.',403);const d=await body(request);
  if(d.ageConfirmed!==true||d.acceptTerms!==true||d.privacyAcknowledged!==true||d.version!==TERMS_VERSION)return err('Confirm you are 18 or older and accept the current community terms.');
  await run(db,'UPDATE profiles SET age_confirmed=1,accepted_version=?,accepted_at=? WHERE id=?',TERMS_VERSION,now(),me.id);
  return json({ok:true});
 }
 if(path==='/api/profile'&&method==='POST'){
  if(!me&&!admin&&!signupOpen(env))return err('New account registration is closed during release preparation.',403);
  const d=await body(request),handle=typeof d.handle==='string'?d.handle.trim().toLowerCase():'',display=safeText(d.display_name,45),bio=safeText(d.bio||'',220),color=colors.includes(d.color)?d.color:'rose';
  if(!/^[a-z0-9_]{3,24}$/.test(handle))return err('Choose a handle with 3–24 letters, numbers or underscores.');
  if(!display||bio===null)return err('Enter a display name and a bio of at most 220 characters.');
  if(!accepted(me)&&(d.ageConfirmed!==true||d.acceptTerms!==true||d.privacyAcknowledged!==true||d.version!==TERMS_VERSION))return err('Confirm you are 18 or older and accept the current community terms.');
  const existing=await first(db,'SELECT id FROM profiles WHERE handle=?',handle);
  if(existing&&existing.id!==me?.id)return err('That handle is already taken.',409);
  try{
   if(me)await run(db,'UPDATE profiles SET handle=?,display_name=?,bio=?,color=?,accepted_version=?,accepted_at=CASE WHEN accepted_version=? THEN COALESCE(accepted_at,?) ELSE ? END,age_confirmed=1 WHERE id=?',handle,display,bio,color,TERMS_VERSION,TERMS_VERSION,now(),now(),me.id);
   else await db.batch([db.prepare('INSERT INTO profiles(id,auth_id,handle,display_name,bio,color,created,accepted_version,accepted_at,age_confirmed) VALUES(?,?,?,?,?,?,?,?,?,1)').bind(uid(),auth,handle,display,bio,color,now(),TERMS_VERSION,now()),db.prepare('INSERT OR IGNORE INTO site_admin(slot,auth_id) SELECT 1,? WHERE (SELECT count(*) FROM profiles)=1').bind(auth)]);
  }catch(e){if(String(e).includes('UNIQUE'))return err('That handle is already taken.',409);throw e}
  return json({profile:publicProfile(await first(db,'SELECT * FROM profiles WHERE auth_id=?',auth)),admin:!!await first(db,'SELECT 1 FROM site_admin WHERE auth_id=?',auth),termsRequired:false,termsVersion:TERMS_VERSION});
 }
 if(!me)return err('Create your profile first.',403);
 const id=me.id;
 if(path==='/api/export'&&method==='GET'){
  const profile={...publicProfile(me),accepted_version:me.accepted_version,accepted_at:me.accepted_at,age_confirmed:!!me.age_confirmed,avatar:me.avatar_key?'/media/avatar/'+id:null};
  const posts=await rows(db,'SELECT id,body,alt,created,hidden,(image_key IS NOT NULL) AS has_image FROM posts WHERE author=?',id);
  const stories=await rows(db,'SELECT id,body,alt,created,expires,hidden,(image_key IS NOT NULL) AS has_image FROM stories WHERE author=? AND expires>?',id,now());
  return json({exported:new Date().toISOString(),profile,posts:posts.map(p=>({...p,media:p.has_image&&!p.hidden?'/media/'+p.id:null})),stories:stories.map(p=>({...p,media:p.has_image&&!p.hidden?'/media/story/'+p.id:null})),comments:await rows(db,'SELECT id,post,body,created,hidden FROM comments WHERE author=?',id),likes:await rows(db,'SELECT post,created FROM likes WHERE actor=?',id),bookmarks:await rows(db,'SELECT post,created FROM bookmarks WHERE actor=?',id),following:await rows(db,'SELECT target,created FROM following WHERE actor=?',id),blocks:await rows(db,'SELECT target FROM blocks WHERE actor=?',id),reports:await rows(db,'SELECT id,target_type,target_id,reason,status,created FROM reports WHERE reporter=?',id),legal_notices:await rows(db,'SELECT id,location,explanation,status,resolution,created,reviewed FROM legal_notices WHERE reporter=?',id),moderation:await rows(db,'SELECT * FROM moderation_actions WHERE recipient=?',id),note:'Media links require your signed-in account. Expired and hidden media are not available through these links; contact the privacy contact for a complete copy when applicable.'});
 }
 if(path!=='/api/account'&&!accepted(me)){
  let ownMedia=false;
  if(method==='GET'&&path.startsWith('/media/')){
   const target=path.split('/').pop();
   if(path.startsWith('/media/avatar/'))ownMedia=target===id;
   else if(path.startsWith('/media/story/'))ownMedia=!!await first(db,'SELECT 1 FROM stories WHERE id=? AND author=? AND expires>?',target,id,now());
   else ownMedia=!!await first(db,'SELECT 1 FROM posts WHERE id=? AND author=?',target,id);
  }
  if(!ownMedia)return err('Review the updated terms and confirm you are 18 or older before using JourStory.',403);
 }
 if(path!=='/api/maintenance'){if(ctx?.waitUntil)ctx.waitUntil(pruneExpired(env).catch(()=>{}));else await pruneExpired(env);}
 if(path==='/api/avatar'&&method==='POST'){
  const d=await body(request);if(d.photo!==null&&typeof d.photo!=='string')return err('Choose a photo or remove it.');
  if(d.photo&&!env.BUCKET)return err('Photo storage is not ready.',503);
  let key=null;
  if(d.photo){let img;try{img=imageBytes(d.photo)}catch(error){return err(error.message)}key='avatars/'+uid();await env.BUCKET.put(key,img.bytes,{httpMetadata:{contentType:img.mime}})}
  try{await run(db,'UPDATE profiles SET avatar_key=? WHERE id=?',key,id)}catch(error){if(key)await run(db,'INSERT OR IGNORE INTO media_cleanup_queue(object_key,queued) VALUES(?,?)',key,now());throw error}
  await drainMediaQueue(env);
  return json({profile:publicProfile(await first(db,'SELECT * FROM profiles WHERE id=?',id))});
 }
 if(path==='/api/stories'&&method==='GET'){
  return json({stories:await rows(db,`SELECT s.id,s.author,s.body,s.alt,s.created,s.expires,(s.image_key IS NOT NULL) AS has_image,u.display_name,u.handle,u.color,(u.avatar_key IS NOT NULL) AS has_avatar FROM stories s JOIN profiles u ON u.id=s.author WHERE s.hidden=0 AND s.expires>? AND ${allowed('s')} ORDER BY s.created DESC LIMIT 100`,now(),id,id)});
 }
 if(path==='/api/stories'&&method==='POST'){
  const d=await body(request),text=safeText(d.text||'',550),alt=safeText(d.alt||'',220);
  if(text===null||alt===null||(!text&&!d.photo))return err('Write a short story or choose a photo.');
  if(d.photo&&!alt)return err('Describe the photo for accessibility.');
  const count=await first(db,'SELECT count(*) AS n FROM stories WHERE author=? AND created>?',id,now()-3600000);if(count.n>=10)return err('You can share up to ten stories per hour.',429);
  const storyId=uid(),created=now();let key=null;
  if(d.photo){if(!env.BUCKET)return err('Photo storage is not ready.',503);let img;try{img=imageBytes(d.photo)}catch(e){return err(e.message)}key='stories/'+storyId;await env.BUCKET.put(key,img.bytes,{httpMetadata:{contentType:img.mime}})}
  try{await run(db,'INSERT INTO stories(id,author,body,image_key,alt,created,expires) VALUES(?,?,?,?,?,?,?)',storyId,id,text,key,alt,created,created+DAY)}catch(e){if(key)await run(db,'INSERT OR IGNORE INTO media_cleanup_queue(object_key,queued) VALUES(?,?)',key,now());throw e}
  return json({id:storyId},201);
 }
 if(path.startsWith('/api/story/')&&method==='DELETE'){
  const storyId=path.split('/').pop(),story=await first(db,'SELECT * FROM stories WHERE id=? AND author=?',storyId,id);if(!story)return err('Story is unavailable.',404);
  await run(db,'DELETE FROM stories WHERE id=? AND author=?',storyId,id);await drainMediaQueue(env);return json({ok:true});
 }
 if(path.startsWith('/media/avatar/')&&method==='GET'){
  const target=path.split('/').pop();if(!validId(target)||await unavailable(db,id,target))return err('Not found.',404);
  const u=await first(db,'SELECT avatar_key FROM profiles WHERE id=?',target);if(!u?.avatar_key||!env.BUCKET)return err('Not found.',404);
  const o=await env.BUCKET.get(u.avatar_key);if(!o)return err('Not found.',404);
  return new Response(o.body,{headers:{...headers,'content-type':o.httpMetadata?.contentType||'image/jpeg','cache-control':'private, no-store'}});
 }
 if(path.startsWith('/media/story/')&&method==='GET'){
  const storyId=path.split('/').pop(),story=validId(storyId)&&await visibleStory(db,id,storyId);if(!story?.image_key||!env.BUCKET)return err('Story has expired or is unavailable.',404);
  const o=await env.BUCKET.get(story.image_key);if(!o)return err('Not found.',404);
  return new Response(o.body,{headers:{...headers,'content-type':o.httpMetadata?.contentType||'image/jpeg','cache-control':'private, no-store'}});
 }
 if(path.startsWith('/media/')&&method==='GET'){
  const postId=path.split('/').pop();if(!validId(postId))return err('Not found.',404);
  const post=await canSee(db,id,postId);if(!post?.image_key||!env.BUCKET)return err('Not found.',404);
  const object=await env.BUCKET.get(post.image_key);if(!object)return err('Not found.',404);
  return new Response(object.body,{headers:{...headers,'content-type':object.httpMetadata?.contentType||'application/octet-stream','content-disposition':'inline','cache-control':'private, no-store'}});
 }
 if(path==='/api/feed'&&method==='GET'){
  const mode=url.searchParams.get('mode')||'all', offset=Math.max(0,Math.min(500,Number(url.searchParams.get('offset'))||0));
  const spec=mode==='following'?['AND (p.author=? OR EXISTS(SELECT 1 FROM following f WHERE f.actor=? AND f.target=p.author))',[id,id]]:mode==='saved'?['AND EXISTS(SELECT 1 FROM bookmarks b WHERE b.actor=? AND b.post=p.id)',[id]]:['',[]];
  return json({posts:await postRows(db,id,spec[0],spec[1],offset)});
 }
 if(path==='/api/explore'&&method==='GET'){
  const q=(url.searchParams.get('q')||'').trim().slice(0,80),pattern='%'+q.replace(/[%_]/g,' ')+'%';
  const people=await rows(db,`SELECT id,handle,display_name,bio,color,(avatar_key IS NOT NULL) AS has_avatar,EXISTS(SELECT 1 FROM following f WHERE f.actor=? AND f.target=u.id) AS following FROM profiles u
  WHERE u.id<>? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.actor=? AND b.target=u.id) OR (b.target=? AND b.actor=u.id))
  AND (u.handle LIKE ? OR u.display_name LIKE ? OR u.bio LIKE ?) ORDER BY created DESC LIMIT 30`,id,id,id,id,pattern,pattern,pattern);
  return json({people,posts:q?await postRows(db,id,'AND p.body LIKE ?',[pattern]):[]});
 }
 if(path.startsWith('/api/person/')&&method==='GET'){
  const target=path.split('/').pop();if(!validId(target)||await unavailable(db,id,target))return err('Profile is unavailable.',404);
  const profile=await first(db,'SELECT id,handle,display_name,bio,color,created,(avatar_key IS NOT NULL) AS has_avatar,(SELECT count(*) FROM following WHERE target=u.id) AS followers,(SELECT count(*) FROM following WHERE actor=u.id) AS following_count,EXISTS(SELECT 1 FROM following f WHERE f.target=u.id AND f.actor=?) AS following FROM profiles u WHERE id=?',id,target);
  if(!profile)return err('Profile not found.',404);
  return json({profile,posts:await postRows(db,id,'AND p.author=?',[target])});
 }
 if(path==='/api/posts'&&method==='POST'){
  const d=await body(request),text=safeText(d.text||'',1800),alt=safeText(d.alt||'',220);
  if(text===null||alt===null||(!text&&!d.photo))return err('Write a story or add a photo. Text is limited to 1,800 characters.');
  if(d.photo&&!alt)return err('Please describe your photo for people who use screen readers.');
  const count=await first(db,'SELECT count(*) AS n FROM posts WHERE author=? AND created>?',id,now()-3600000);
  if(count.n>=20)return err('You have posted quite a lot this hour. Take a moment and try again later.',429);
  const postId=uid();let key=null;
  if(d.photo){if(!env.BUCKET)return err('Photo storage is not ready.',503);let img;try{img=imageBytes(d.photo)}catch(e){return err(e.message)}key='posts/'+postId;await env.BUCKET.put(key,img.bytes,{httpMetadata:{contentType:img.mime}})}
  try{await run(db,'INSERT INTO posts(id,author,body,image_key,alt,created) VALUES(?,?,?,?,?,?)',postId,id,text,key,alt,now())}catch(e){if(key)await run(db,'INSERT OR IGNORE INTO media_cleanup_queue(object_key,queued) VALUES(?,?)',key,now());throw e}
  return json({id:postId},201);
 }
 const route=path.match(/^\/api\/post\/([a-f0-9-]{36})(?:\/(like|save|comments))?$/);
 if(route){
  const [,postId,act]=route,post=method==='DELETE'&&!act?(await first(db,'SELECT * FROM posts WHERE id=? AND author=?',postId,id)||await canSee(db,id,postId)):await canSee(db,id,postId);if(!post)return err('That story is unavailable.',404);
  if(!act&&method==='GET')return json({post:(await postRows(db,id,'AND p.id=?',[postId]))[0]});
  if(!act&&method==='DELETE'){if(post.author!==id)return err('You can delete only your own stories.',403);await run(db,'DELETE FROM posts WHERE id=? AND author=?',postId,id);await drainMediaQueue(env);return json({ok:true})}
  if((act==='like'||act==='save')&&method==='POST'){
   const d=await body(request);if(typeof d.active!=='boolean')return err('Invalid action.');
   if(act==='like'){if(d.active){const r=await run(db,'INSERT OR IGNORE INTO likes(post,actor,created) VALUES(?,?,?)',postId,id,now());if(r.meta?.changes)await notice(db,post.author,id,'like',postId)}else await run(db,'DELETE FROM likes WHERE post=? AND actor=?',postId,id)}
   else {if(d.active)await run(db,'INSERT OR IGNORE INTO bookmarks(actor,post,created) VALUES(?,?,?)',id,postId,now());else await run(db,'DELETE FROM bookmarks WHERE actor=? AND post=?',id,postId)}
   return json({ok:true});
  }
  if(act==='comments'&&method==='GET')return json({comments:await rows(db,`SELECT c.id,c.body,c.author,c.created,u.handle,u.display_name,u.color,(u.avatar_key IS NOT NULL) AS has_avatar FROM comments c JOIN profiles u ON c.author=u.id WHERE c.post=? AND c.hidden=0 AND ${allowed('c')} ORDER BY c.created LIMIT 100`,postId,id,id)});
  if(act==='comments'&&method==='POST'){
   const d=await body(request),text=safeText(d.text,550);if(!text)return err('Write a comment of up to 550 characters.');
   const count=await first(db,'SELECT count(*) AS n FROM comments WHERE author=? AND created>?',id,now()-3600000);if(count.n>=80)return err('Too many comments this hour.',429);
   await run(db,'INSERT INTO comments(id,post,author,body,created) VALUES(?,?,?,?,?)',uid(),postId,id,text,now());await notice(db,post.author,id,'comment',postId);return json({ok:true},201);
  }
 }
 if(path.startsWith('/api/comment/')&&method==='DELETE'){
  const commentId=path.split('/').pop(),c=await first(db,'SELECT author FROM comments WHERE id=?',commentId);if(!c||c.author!==id)return err('You can delete only your own comments.',403);await run(db,'DELETE FROM comments WHERE id=? AND author=?',commentId,id);return json({ok:true});
 }
 const rel=path.match(/^\/api\/(follow|block)\/([a-f0-9-]{36})$/);
 if(rel&&method==='POST'){
  const [,act,target]=rel,d=await body(request);if(target===id||typeof d.active!=='boolean'||!await first(db,'SELECT id FROM profiles WHERE id=?',target))return err('Invalid person.');
  if(act==='follow'){if(await unavailable(db,id,target))return err('This profile is unavailable.',404);if(d.active){const r=await run(db,'INSERT OR IGNORE INTO following(actor,target,created) VALUES(?,?,?)',id,target,now());if(r.meta?.changes)await notice(db,target,id,'follow')}else await run(db,'DELETE FROM following WHERE actor=? AND target=?',id,target)}
  else if(d.active){await db.batch([db.prepare('INSERT OR IGNORE INTO blocks(actor,target) VALUES(?,?)').bind(id,target),db.prepare('DELETE FROM following WHERE (actor=? AND target=?) OR (actor=? AND target=?)').bind(id,target,target,id)]);}else await run(db,'DELETE FROM blocks WHERE actor=? AND target=?',id,target);
  return json({ok:true});
 }
 if(path==='/api/blocks'&&method==='GET')return json({people:await rows(db,'SELECT u.id,u.handle,u.display_name,u.color,(u.avatar_key IS NOT NULL) AS has_avatar FROM blocks b JOIN profiles u ON u.id=b.target WHERE b.actor=?',id)});
 if(path==='/api/activity'&&method==='GET')return json({notices:await rows(db,`SELECT n.id,n.kind,n.post,n.created,n.seen,u.id AS actor,u.display_name,u.handle,u.color,(u.avatar_key IS NOT NULL) AS has_avatar FROM notices n JOIN profiles u ON u.id=n.actor WHERE n.target=? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.actor=? AND b.target=n.actor) OR (b.target=? AND b.actor=n.actor)) ORDER BY n.created DESC LIMIT 80`,id,id,id)});
 if(path==='/api/activity/read'&&method==='POST'){await run(db,'UPDATE notices SET seen=1 WHERE target=?',id);return json({ok:true})}
 if(path==='/api/report'&&method==='POST'){
  const d=await body(request),reason=safeText(d.reason,300);
  if(!reason||!['post','profile','comment','story'].includes(d.type)||!validId(d.target))return err('Choose a reason for your report.');
  let target;if(d.type==='post')target=await canSee(db,id,d.target);else if(d.type==='story')target=await visibleStory(db,id,d.target);else if(d.type==='profile')target=!await unavailable(db,id,d.target)&&await first(db,'SELECT id FROM profiles WHERE id=?',d.target);else {const c=await first(db,'SELECT * FROM comments WHERE id=? AND hidden=0',d.target);target=c&&await canSee(db,id,c.post)&&!await unavailable(db,id,c.author)}
  if(!target)return err('Item not found.',404);
  const prior=await first(db,'SELECT id FROM reports WHERE reporter=? AND target_type=? AND target_id=? AND status=\'open\'',id,d.type,d.target);
  if(!prior)await run(db,'INSERT INTO reports(id,reporter,target_type,target_id,reason,created) VALUES(?,?,?,?,?,?)',uid(),id,d.type,d.target,reason,now());
  return json({ok:true});
 }
 if(path==='/api/moderation'&&method==='GET'&&admin)return json({reports:await rows(db,`SELECT r.id,r.target_type,r.target_id,r.reason,r.status,r.created,CASE r.target_type WHEN 'post' THEN (SELECT body FROM posts WHERE id=r.target_id) WHEN 'comment' THEN (SELECT body FROM comments WHERE id=r.target_id) WHEN 'story' THEN (SELECT body FROM stories WHERE id=r.target_id) ELSE (SELECT display_name||' @'||handle||' '||bio FROM profiles WHERE id=r.target_id) END AS content FROM reports r ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END,created DESC LIMIT 100`)});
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
  if(d.action==='restored'){const tables={post:'posts',comment:'comments',story:'stories'},table=tables[a.target_type];if(!table)return err('This item cannot be restored.');const item=await first(db,'SELECT id FROM '+table+' WHERE id=?'+(table==='stories'?' AND expires>?':''),...([a.target_id,...(table==='stories'?[now()]:[])]));if(!item)return err('The item was deleted or the story expired; it cannot be restored.');await run(db,'UPDATE '+table+' SET hidden=0 WHERE id=?',a.target_id)}
  await run(db,'UPDATE moderation_actions SET appeal_status=? WHERE id=?',d.action+': '+reason,aid);
  return json({ok:true});
 }
 if(path==='/api/moderation/legal-notices'&&method==='GET'&&admin)return json({notices:await rows(db,"SELECT id,name,email,location,explanation,anonymous_exception,created,status,resolution,reviewed FROM legal_notices ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END,created DESC LIMIT 100")});
 if(path.startsWith('/api/moderation/legal-notice/')&&method==='POST'&&admin){
  const nid=path.split('/').pop(),d=await body(request),reason=safeText(d.reason,1200),n=await first(db,'SELECT id FROM legal_notices WHERE id=?',nid);if(!n||!reason||!['dismissed','actioned','escalated'].includes(d.action))return err('Record the decision and reasons.');
  if(d.hide===true){const tables={post:'posts',comment:'comments',story:'stories'},table=tables[d.targetType],basis=safeText(d.basis,300);if(!table||!validId(d.targetId)||!basis||d.action!=='actioned')return err('To hide content, identify the exact item and legal or rule basis.');const item=await first(db,'SELECT author FROM '+table+' WHERE id=?',d.targetId);if(!item)return err('Content not found. Check its ID.');await run(db,'UPDATE '+table+' SET hidden=1 WHERE id=?',d.targetId);await recordModeration(db,{recipient:item.author,type:d.targetType,target:d.targetId,reason,basis,action:'Content hidden by human moderator following an illegal-content notice'});}
  await run(db,'UPDATE legal_notices SET status=?,resolution=?,reviewed=? WHERE id=?',d.action,reason,now(),nid);return json({ok:true});
 }
 if(path==='/api/maintenance'&&method==='POST'&&admin)return json(await fullMaintenance(env,'owner-manual'));
 if(path==='/api/maintenance'&&method==='GET'&&admin){const r=await first(db,'SELECT last_run,last_success,stories_removed,objects_removed,errors,last_source FROM retention_state WHERE slot=1');return json({...r||{last_run:null,last_success:null,stories_removed:0,objects_removed:0,errors:0},pending:(await first(db,'SELECT count(*) AS n FROM media_cleanup_queue')).n,expired:(await first(db,'SELECT count(*) AS n FROM stories WHERE expires<=?',now())).n});}
 if(path.startsWith('/api/moderation/')&&method==='POST'&&admin){
  const reportId=path.split('/').pop(),d=await body(request),r=await first(db,'SELECT * FROM reports WHERE id=?',reportId),reason=safeText(d.reason,1200),basis=safeText(d.basis,300);
  if(!r||!['dismiss','hide'].includes(d.action)||!reason||!basis)return err('Provide a reason and rule or legal basis for your decision.');
  if(d.action==='hide'){
   const tables={post:'posts',comment:'comments',story:'stories'},table=tables[r.target_type];if(!table)return err('Profile reports require manual review of membership and a documented reason.');
   const item=await first(db,'SELECT author FROM '+table+' WHERE id=?',r.target_id);if(!item)return err('Content is no longer available.',404);
   await run(db,'UPDATE '+table+' SET hidden=1 WHERE id=?',r.target_id);
   await recordModeration(db,{recipient:item.author,type:r.target_type,target:r.target_id,reason,basis,action:'Content hidden by human moderator'});
  }
  await run(db,'UPDATE reports SET status=? WHERE id=?',d.action==='hide'?'hidden':'dismissed',reportId);return json({ok:true});
 }
 if(path==='/api/account'&&method==='DELETE'){
  const d=await body(request);if(d.confirm!=='DELETE')return err('Type DELETE to confirm.');
  await run(db,'DELETE FROM profiles WHERE id=? AND auth_id=?',id,auth);await drainMediaQueue(env);return json({ok:true});
 }
 return err('Not found.',404);
}
export default {async scheduled(event,env,ctx){ctx.waitUntil(fullMaintenance(env,'worker-scheduled'));},async fetch(request,env,ctx){
 try{return await handler(request,env,ctx)}catch(e){console.error('JourStory request error',e?.name,e?.status||500);return err(e?.status?e.message:'Something went wrong. Please try again.',e?.status||500);}
}};
