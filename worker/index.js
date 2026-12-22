const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,'content-type':'application/json; charset=utf-8'}});
const err=(message,status=400)=>json({error:message},status);
const now=()=>Date.now(), uid=()=>crypto.randomUUID();
const colors=['rose','lavender','peach','sage','blue','plum'];
const first=(db,s,...a)=>db.prepare(s).bind(...a).first();
const rows=async(db,s,...a)=>(await db.prepare(s).bind(...a).all()).results||[];
const run=(db,s,...a)=>db.prepare(s).bind(...a).run();
const publicProfile=p=>p&&({id:p.id,handle:p.handle,display_name:p.display_name,bio:p.bio,color:p.color,created:p.created});
const safeText=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim():null;
const validId=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const allowed=(alias='p')=>`NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.actor=? AND b.target=${alias}.author) OR (b.target=? AND b.actor=${alias}.author))`;
async function body(req){
 if(!req.headers.get('content-type')?.includes('application/json'))throw Object.assign(new Error('Use JSON.'),{status:415});
 if(Number(req.headers.get('content-length')||0)>2600000)throw Object.assign(new Error('Image or request is too large.'),{status:413});
 const raw=await req.text();if(raw.length>2600000)throw Object.assign(new Error('Image or request is too large.'),{status:413});
 try{return JSON.parse(raw)}catch{throw Object.assign(new Error('Invalid request.'),{status:400})}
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
   u.id AS user_id,u.handle,u.display_name,u.color,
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
 return {bytes,mime:'image/'+m[1]};
}
async function handler(request,env,ctx){
 const url=new URL(request.url),path=url.pathname,method=request.method;
 if(method==='GET'&&path==='/')return new Response(PAGE,{headers:{...headers,'content-type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"}});
 if(method==='GET'&&path==='/style.css')return new Response(CSS,{headers:{...headers,'content-type':'text/css; charset=utf-8'}});
 if(method==='GET'&&path==='/client.js')return new Response(CLIENT,{headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
 if(method==='GET'&&path==='/favicon.svg')return new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="18" fill="#edb7cf"/><path d="M32 46S11 34 14 22C17 12 27 13 32 21C37 13 47 12 50 22C53 34 32 46 32 46Z" fill="#fff"/><path d="M25 29h14M25 35h9" stroke="#ad507c" stroke-width="2.6" stroke-linecap="round"/></svg>',{headers:{...headers,'content-type':'image/svg+xml'}});
 if(!path.startsWith('/api/')&&!path.startsWith('/media/'))return err('Not found.',404);
 const auth=request.headers.get('oai-authenticated-user-id');
 if(path==='/api/me'&&method==='GET'&&!auth)return json({signedIn:false,profile:null});
 if(!auth)return err('Please sign in first.',401);
 if(!env.DB)return err('The JourStory database is not ready.',503);
 const db=env.DB;
 const me=await first(db,'SELECT * FROM profiles WHERE auth_id=?',auth);
 const admin=!!await first(db,'SELECT 1 AS yes FROM site_admin WHERE slot=1 AND auth_id=?',auth);
 if(path==='/api/me'&&method==='GET')return json({signedIn:true,profile:publicProfile(me),admin});
 if(method!=='GET'&&!isTrustedWrite(request))return err('That action must come from JourStory.',403);
 if(path==='/api/profile'&&method==='POST'){
  const d=await body(request),handle=typeof d.handle==='string'?d.handle.trim().toLowerCase():'',display=safeText(d.display_name,45),bio=safeText(d.bio||'',220),color=colors.includes(d.color)?d.color:'rose';
  if(!/^[a-z0-9_]{3,24}$/.test(handle))return err('Choose a handle with 3–24 letters, numbers or underscores.');
  if(!display||bio===null)return err('Enter a display name and a bio of at most 220 characters.');
  const existing=await first(db,'SELECT id FROM profiles WHERE handle=?',handle);
  if(existing&&existing.id!==me?.id)return err('That handle is already taken.',409);
  try{
   if(me)await run(db,'UPDATE profiles SET handle=?,display_name=?,bio=?,color=? WHERE id=?',handle,display,bio,color,me.id);
   else await db.batch([db.prepare('INSERT INTO profiles(id,auth_id,handle,display_name,bio,color,created) VALUES(?,?,?,?,?,?,?)').bind(uid(),auth,handle,display,bio,color,now()),db.prepare('INSERT OR IGNORE INTO site_admin(slot,auth_id) SELECT 1,? WHERE (SELECT count(*) FROM profiles)=1').bind(auth)]);
  }catch(e){if(String(e).includes('UNIQUE'))return err('That handle is already taken.',409);throw e}
  return json({profile:publicProfile(await first(db,'SELECT * FROM profiles WHERE auth_id=?',auth)),admin:!!await first(db,'SELECT 1 FROM site_admin WHERE auth_id=?',auth)});
 }
 if(!me)return err('Create your profile first.',403);
 const id=me.id;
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
  const people=await rows(db,`SELECT id,handle,display_name,bio,color,EXISTS(SELECT 1 FROM following f WHERE f.actor=? AND f.target=u.id) AS following FROM profiles u
  WHERE u.id<>? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.actor=? AND b.target=u.id) OR (b.target=? AND b.actor=u.id))
  AND (u.handle LIKE ? OR u.display_name LIKE ? OR u.bio LIKE ?) ORDER BY created DESC LIMIT 30`,id,id,id,id,pattern,pattern,pattern);
  return json({people,posts:q?await postRows(db,id,'AND p.body LIKE ?',[pattern]):[]});
 }
 if(path.startsWith('/api/person/')&&method==='GET'){
  const target=path.split('/').pop();if(!validId(target)||await unavailable(db,id,target))return err('Profile is unavailable.',404);
  const profile=await first(db,'SELECT id,handle,display_name,bio,color,created,(SELECT count(*) FROM following WHERE target=u.id) AS followers,(SELECT count(*) FROM following WHERE actor=u.id) AS following_count,EXISTS(SELECT 1 FROM following f WHERE f.target=u.id AND f.actor=?) AS following FROM profiles u WHERE id=?',id,target);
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
  try{await run(db,'INSERT INTO posts(id,author,body,image_key,alt,created) VALUES(?,?,?,?,?,?)',postId,id,text,key,alt,now())}catch(e){if(key)await env.BUCKET.delete(key);throw e}
  return json({id:postId},201);
 }
 const route=path.match(/^\/api\/post\/([a-f0-9-]{36})(?:\/(like|save|comments))?$/);
 if(route){
  const [,postId,act]=route,post=await canSee(db,id,postId);if(!post)return err('That story is unavailable.',404);
  if(!act&&method==='GET')return json({post:(await postRows(db,id,'AND p.id=?',[postId]))[0]});
  if(!act&&method==='DELETE'){if(post.author!==id)return err('You can delete only your own stories.',403);await run(db,'DELETE FROM posts WHERE id=? AND author=?',postId,id);if(post.image_key&&env.BUCKET)await env.BUCKET.delete(post.image_key);return json({ok:true})}
  if((act==='like'||act==='save')&&method==='POST'){
   const d=await body(request);if(typeof d.active!=='boolean')return err('Invalid action.');
   if(act==='like'){if(d.active){const r=await run(db,'INSERT OR IGNORE INTO likes(post,actor,created) VALUES(?,?,?)',postId,id,now());if(r.meta?.changes)await notice(db,post.author,id,'like',postId)}else await run(db,'DELETE FROM likes WHERE post=? AND actor=?',postId,id)}
   else {if(d.active)await run(db,'INSERT OR IGNORE INTO bookmarks(actor,post,created) VALUES(?,?,?)',id,postId,now());else await run(db,'DELETE FROM bookmarks WHERE actor=? AND post=?',id,postId)}
   return json({ok:true});
  }
  if(act==='comments'&&method==='GET')return json({comments:await rows(db,`SELECT c.id,c.body,c.author,c.created,u.handle,u.display_name,u.color FROM comments c JOIN profiles u ON c.author=u.id WHERE c.post=? AND c.hidden=0 AND ${allowed('c')} ORDER BY c.created LIMIT 100`,postId,id,id)});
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
 if(path==='/api/blocks'&&method==='GET')return json({people:await rows(db,'SELECT u.id,u.handle,u.display_name,u.color FROM blocks b JOIN profiles u ON u.id=b.target WHERE b.actor=?',id)});
 if(path==='/api/activity'&&method==='GET')return json({notices:await rows(db,`SELECT n.id,n.kind,n.post,n.created,n.seen,u.id AS actor,u.display_name,u.handle,u.color FROM notices n JOIN profiles u ON u.id=n.actor WHERE n.target=? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.actor=? AND b.target=n.actor) OR (b.target=? AND b.actor=n.actor)) ORDER BY n.created DESC LIMIT 80`,id,id,id)});
 if(path==='/api/activity/read'&&method==='POST'){await run(db,'UPDATE notices SET seen=1 WHERE target=?',id);return json({ok:true})}
 if(path==='/api/report'&&method==='POST'){
  const d=await body(request),reason=safeText(d.reason,300);
  if(!reason||!['post','profile','comment'].includes(d.type)||!validId(d.target))return err('Choose a reason for your report.');
  let target;if(d.type==='post')target=await canSee(db,id,d.target);else if(d.type==='profile')target=!await unavailable(db,id,d.target)&&await first(db,'SELECT id FROM profiles WHERE id=?',d.target);else {const c=await first(db,'SELECT * FROM comments WHERE id=? AND hidden=0',d.target);target=c&&await canSee(db,id,c.post)&&!await unavailable(db,id,c.author)}
  if(!target)return err('Item not found.',404);
  const prior=await first(db,'SELECT id FROM reports WHERE reporter=? AND target_type=? AND target_id=? AND status=\'open\'',id,d.type,d.target);
  if(!prior)await run(db,'INSERT INTO reports(id,reporter,target_type,target_id,reason,created) VALUES(?,?,?,?,?,?)',uid(),id,d.type,d.target,reason,now());
  return json({ok:true});
 }
 if(path==='/api/moderation'&&method==='GET'&&admin)return json({reports:await rows(db,`SELECT r.id,r.target_type,r.target_id,r.reason,r.status,r.created,CASE r.target_type WHEN 'post' THEN (SELECT body FROM posts WHERE id=r.target_id) WHEN 'comment' THEN (SELECT body FROM comments WHERE id=r.target_id) ELSE (SELECT display_name||' @'||handle||' '||bio FROM profiles WHERE id=r.target_id) END AS content FROM reports r ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END,created DESC LIMIT 100`)});
 if(path.startsWith('/api/moderation/')&&method==='POST'&&admin){
  const reportId=path.split('/').pop(),d=await body(request),r=await first(db,'SELECT * FROM reports WHERE id=?',reportId);if(!r||!['dismiss','hide'].includes(d.action))return err('Report not found or invalid action.');
  if(d.action==='hide'){if(r.target_type==='post')await run(db,'UPDATE posts SET hidden=1 WHERE id=?',r.target_id);else if(r.target_type==='comment')await run(db,'UPDATE comments SET hidden=1 WHERE id=?',r.target_id);else return err('Profile reports can be reviewed and dismissed; member access is managed through site sharing.')}
  await run(db,'UPDATE reports SET status=? WHERE id=?',d.action==='hide'?'hidden':'dismissed',reportId);return json({ok:true});
 }
 if(path==='/api/account'&&method==='DELETE'){
  const d=await body(request);if(d.confirm!=='DELETE')return err('Type DELETE to confirm.');
  const media=await rows(db,'SELECT image_key FROM posts WHERE author=? AND image_key IS NOT NULL',id);
  await run(db,'DELETE FROM profiles WHERE id=? AND auth_id=?',id,auth);
  if(env.BUCKET&&media.length)await env.BUCKET.delete(media.map(m=>m.image_key));return json({ok:true});
 }
 return err('Not found.',404);
}
export default {async fetch(request,env,ctx){
 try{return await handler(request,env,ctx)}catch(e){console.error('JourStory request error',e?.name,e?.status||500);return err(e?.status?e.message:'Something went wrong. Please try again.',e?.status||500);}
}};
