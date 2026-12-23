const gbDay=86400000;
const gbStickers={heart:'💗',flower:'🌷',star:'⭐',smile:'😊',cloud:'☁️',coffee:'☕',hug:'🫶',sparkle:'✨',cake:'🎂',gift:'🎁'};
const gbJson=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'cache-control':'no-store','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff','x-robots-tag':'noindex,nofollow'}});
const gbErr=(error,status=400)=>gbJson({error},status);
const gbFirst=(db,s,...a)=>db.prepare(s).bind(...a).first();
const gbRows=async(db,s,...a)=>(await db.prepare(s).bind(...a).all()).results||[];
const gbRun=(db,s,...a)=>db.prepare(s).bind(...a).run();
const gbId=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const gbAvailable=async env=>!env.JOURSTORY_COMMUNITY_PAUSED&&!!await gbFirst(env.DB,'SELECT 1 WHERE guestbook_open()');
const gbLock=(db,id)=>gbFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended('guestbook:'||?,0))",id);
export async function guestbookCleanup(db){await gbRun(db,'DELETE FROM guestbook_notes WHERE expires<=?',Date.now())}
export async function guestbookExport(db,id){
 return {enabled:!!await gbFirst(db,'SELECT 1 WHERE guestbook_enabled(?)',id),notes:await gbRows(db,'SELECT id,owner,writer,body,sticker,kind,created,expires,approved_at,hidden FROM guestbook_notes WHERE (owner=? OR writer=?) AND expires>? ORDER BY created DESC',id,id,Date.now())};
}
async function gbNotes(db,viewer,owner,preview=false){
 // Author name minimization applies to approved owner-mutual visitors who
 // do not independently follow the writer; no private avatar or bio exposed.
 return gbRows(db,`SELECT n.id,n.owner,n.writer,n.body,n.sticker,n.kind,n.created,n.expires,n.approved_at,
 p.handle,CASE WHEN approved_viewer(?,p.id) THEN p.display_name ELSE p.handle END AS display_name,
 profile_verified(p.id) AS verified
 FROM guestbook_notes n JOIN profiles p ON p.id=n.writer
 WHERE n.owner=? AND guestbook_note_visible(?,n.id) ${preview?'AND n.approved_at IS NOT NULL':''}
 ORDER BY CASE WHEN n.approved_at IS NULL THEN 0 ELSE 1 END,n.created DESC,n.id DESC LIMIT ?`,viewer,owner,viewer,preview?3:30);
}
export async function guestbookProfile(env,viewer,owner){
 const db=env.DB,available=await gbAvailable(env),own=viewer===owner;
 if(!available)return own?{available:false,enabled:!!await gbFirst(db,'SELECT 1 WHERE guestbook_enabled(?)',owner),notes:[]}:null;
 if(!own&&!await gbFirst(db,'SELECT 1 WHERE guestbook_writable(?,?)',viewer,owner))return null;
 const enabled=own?!!await gbFirst(db,'SELECT 1 WHERE guestbook_enabled(?)',owner):true;
 if(!enabled)return {available:true,enabled:false,notes:[]};
 const notes=await gbNotes(db,viewer,owner,true);
 const pending=own?await gbFirst(db,'SELECT count(*) AS n FROM guestbook_notes WHERE owner=? AND approved_at IS NULL AND guestbook_note_visible(?,id)',owner,owner):null;
 return {available:true,enabled:true,canWrite:!own,notes,...(own?{pending:Number(pending?.n||0)}:{})};
}
export async function guestbookWithdraw(request,env,me,{body}){
 if(!me)return gbErr('No profile available.',404);
 const db=env.DB,id=me.id,path=new URL(request.url).pathname;
 if(path==='/api/guestbooks/withdraw'&&request.method==='POST'){
  const d=await body(request);if(d.confirmed!==true)return gbErr('Confirm that all guestbook notes will be deleted.');
  await gbLock(db,id);await gbRun(db,'DELETE FROM guestbook_preferences WHERE owner=?',id);
  return gbJson({enabled:false});
 }
 const note=path.match(/^\/api\/guestbook-notes\/([a-f0-9-]{36})$/);
 if(!note||request.method!=='DELETE')return gbErr('Not found.',404);
 // Always permit the note's two participants to withdraw it, even during a
 // community pause or updated policy review. Do not disclose other notes.
 await gbRun(db,'DELETE FROM guestbook_notes WHERE id=? AND (owner=? OR writer=?)',note[1],id,id);
 return gbJson({removed:true});
}
export async function guestbookRoute(request,env,me,{body,lockPair,limited}){
 const db=env.DB,id=me.id,path=new URL(request.url).pathname,method=request.method;
 if(path==='/api/guestbooks/preference'){
  const available=await gbAvailable(env);
  if(method==='GET')return gbJson({available,enabled:!!await gbFirst(db,'SELECT 1 WHERE guestbook_enabled(?)',id)});
  if(method!=='POST')return gbErr('Not found.',404);
  const d=await body(request);
  if(typeof d.enabled!=='boolean'||d.reviewed!==true)return gbErr('Review who can read and write guestbook notes.');
  if(!d.enabled){await gbLock(db,id);await gbRun(db,'DELETE FROM guestbook_preferences WHERE owner=?',id);return gbJson({enabled:false});}
  if(!available||!await gbFirst(db,'SELECT 1 WHERE guestbook_mutual(?,?)',id,id))return gbErr('Guestbooks are only available in the reviewed invited adult beta.',403);
  await gbLock(db,id);
  await gbRun(db,'INSERT INTO guestbook_preferences(owner,enabled_at) VALUES(?,?) ON CONFLICT(owner) DO NOTHING',id,Date.now());
  return gbJson({enabled:true});
 }
 if(!await gbAvailable(env))return gbErr('Guestbooks are currently unavailable.',403);
 const note=path.match(/^\/api\/guestbook-notes\/([a-f0-9-]{36})$/);
 if(note&&method==='POST'){
  const d=await body(request),prior=await gbFirst(db,'SELECT owner,writer FROM guestbook_notes WHERE id=? AND owner=?',note[1],id);
  if(!prior)return gbErr('Note unavailable.',404);
  if(!['approve','reject'].includes(d.action)||d.reviewed!==true)return gbErr('Review this note and its audience.');
  await lockPair(db,id,prior.writer);await gbLock(db,id);
  const n=await gbFirst(db,'SELECT * FROM guestbook_notes WHERE id=? AND owner=? AND approved_at IS NULL AND guestbook_note_visible(?,id) FOR UPDATE',note[1],id,id);
  if(!n)return gbErr('Note unavailable.',404);
  if(d.action==='reject'){await gbRun(db,'DELETE FROM guestbook_notes WHERE id=?',n.id);return gbJson({removed:true});}
  const t=Date.now();await gbRun(db,'UPDATE guestbook_notes SET approved_at=?,expires=? WHERE id=?',t,t+180*gbDay,n.id);
  return gbJson({approved:true});
 }
 const match=path.match(/^\/api\/guestbooks\/([a-f0-9-]{36})$/);
 if(!match)return gbErr('Not found.',404);
 const owner=match[1],own=owner===id;
 if(!await gbFirst(db,'SELECT 1 WHERE guestbook_mutual(?,?) AND guestbook_enabled(?)',id,owner,owner))return gbErr('Guestbook unavailable.',404);
 if(method==='GET'){
  const birthday=new URL(request.url).searchParams.get('kind')==='birthday';
  if(birthday&&(own||!await gbFirst(db,'SELECT 1 WHERE guestbook_birthday_eligible(?,?)',id,owner)))return gbErr('Birthday wishes are unavailable for this profile.',403);
  const p=await gbFirst(db,'SELECT id,handle,display_name FROM profiles WHERE id=?',owner);
  return gbJson({profile:p,own,canWrite:!own,birthday,notes:await gbNotes(db,id,owner)});
 }
 if(method!=='POST'||own)return gbErr('Only a mutual approved friend can leave a note.',403);
 const d=await body(request),text=typeof d.text==='string'?d.text.trim():null,sticker=d.sticker||null,kind=d.kind??'note';
 if(d.reviewed!==true||text===null||text.length>280||(!text&&!sticker)||sticker!==null&&!Object.hasOwn(gbStickers,sticker)||!['note','birthday'].includes(kind))return gbErr('Write up to 280 characters or choose a built-in sticker and review the audience.');
 if(/https?:\/\/|www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|nl|io|gg)\b/i.test(text))return gbErr('Links are not supported in guestbook notes.');
 await lockPair(db,id,owner);await gbLock(db,owner);
 if(!await gbFirst(db,'SELECT 1 WHERE guestbook_writable(?,?)',id,owner)||kind==='birthday'&&!await gbFirst(db,'SELECT 1 WHERE guestbook_birthday_eligible(?,?)',id,owner))return gbErr('This guestbook or birthday wish is no longer available.',403);
 if(kind==='birthday'&&await gbFirst(db,"SELECT 1 FROM guestbook_notes WHERE owner=? AND writer=? AND kind='birthday' AND (to_timestamp(created/1000.0) AT TIME ZONE 'Europe/Amsterdam')::date=(statement_timestamp() AT TIME ZONE 'Europe/Amsterdam')::date",owner,id))return gbErr('You already left a birthday wish here today.',409);
 const t=Date.now(),counts=await gbFirst(db,'SELECT count(*) AS total,count(*) FILTER(WHERE writer=? AND approved_at IS NULL AND NOT hidden) AS pending FROM guestbook_notes WHERE owner=? AND expires>?',id,owner,t);
 if(Number(counts.total)>=30)return gbErr('This guestbook is full. Ask the owner to remove an old note.',409);
 if(Number(counts.pending)>=2)return gbErr('You already have two notes awaiting approval in this guestbook.',409);
 if(await limited(db,id,'guestbook-write',8))return gbErr('Please wait before leaving more notes.',429);
 const nid=crypto.randomUUID();await gbRun(db,'INSERT INTO guestbook_notes(id,owner,writer,body,sticker,kind,created,expires) VALUES(?,?,?,?,?,?,?,?)',nid,owner,id,text,sticker,kind,t,t+7*gbDay);
 await gbRun(db,'INSERT INTO notices(id,target,actor,kind,guestbook_note,created) VALUES(?,?,?,?,?,?)',crypto.randomUUID(),owner,id,'guestbook-note',nid,t);
 return gbJson({id:nid,pending:true},201);
}
export async function guestbookReportTarget(env,viewer,nid){
 if(!await gbAvailable(env))return null;
 return gbFirst(env.DB,'SELECT writer AS author,body,sticker,kind FROM guestbook_notes WHERE id=? AND writer<>? AND guestbook_note_visible(?,id) FOR UPDATE',nid,viewer,viewer);
}
export async function guestbookCaptureReport(db,report,reporter,target){
 const body=(target.kind==='birthday'?'[Birthday wish] ':'')+(target.sticker?gbStickers[target.sticker]+' ':'')+target.body;
 await gbRun(db,'INSERT INTO dm_report_evidence(report,author,recipient,body,expires) VALUES(?,?,?,?,?)',report,target.author,reporter,body,Date.now()+30*gbDay);
}
export async function guestbookModerate(db,reportId,targetId,action){
 const evidence=await gbFirst(db,'SELECT author FROM dm_report_evidence WHERE report=? AND expires>?',reportId,Date.now());
 if(!evidence)return null;
 const item=await gbFirst(db,'SELECT id FROM guestbook_notes WHERE id=? AND writer=? FOR UPDATE',targetId,evidence.author);
 if(item){if(action==='remove')await gbRun(db,'DELETE FROM guestbook_notes WHERE id=?',item.id);else await gbRun(db,'UPDATE guestbook_notes SET hidden=true WHERE id=?',item.id)}
 return {author:evidence.author,current:!!item};
}
export async function guestbookRestore(db,id,author){
 const item=await gbFirst(db,'SELECT id,owner,writer FROM guestbook_notes WHERE id=? AND writer=? AND hidden AND expires>? AND guestbook_writable(writer,owner) FOR UPDATE',id,author,Date.now());
 if(!item)return false;
 const t=Date.now();await gbRun(db,'UPDATE guestbook_notes SET hidden=false,approved_at=NULL,expires=? WHERE id=?',t+7*gbDay,id);
 await gbRun(db,'INSERT INTO notices(id,target,actor,kind,guestbook_note,created) VALUES(?,?,?,?,?,?)',crypto.randomUUID(),item.owner,item.writer,'guestbook-note',id,t);return true;
}
