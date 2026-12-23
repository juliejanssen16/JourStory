const sbDay=86400000,sbLimit=512000,sbStorage=20*1024*1024,sbMonth=250*1024*1024;
const sbId=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const sbText=(x,max)=>typeof x==='string'&&x.trim().length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(x)?x.trim():null;
const sbLinks=/https?:\/\/|www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|nl|io|gg)\b/i;
const sbFirst=(db,s,...p)=>db.prepare(s).bind(...p).first(),sbRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[],sbRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const sbJson=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const sbErr=(error,status=400)=>sbJson({error},status);
const sbUnavailable=()=>sbErr('This scrapbook is not available.',404);
const sbGate=async(env)=>!env.JOURSTORY_COMMUNITY_PAUSED&&!!(await sbFirst(env.DB,'SELECT scrapbook_open() AS open'))?.open;
async function sbLockPairs(db,ids){const sorted=[...ids].sort();for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length;j++)await sbFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended(least(?,?) || ':' || greatest(?,?),0))",sorted[i],sorted[j],sorted[i],sorted[j]);}
async function sbRate(db,id,kind,cap){const bucket=Math.floor(Date.now()/3600000)*3600000;return !!await sbFirst(db,'INSERT INTO interaction_limits(actor,kind,bucket,hits) VALUES(?,?,?,1) ON CONFLICT(actor,kind,bucket) DO UPDATE SET hits=interaction_limits.hits+1 WHERE interaction_limits.hits<? RETURNING hits',id,kind,bucket,cap);}
const sbRoster=(db,id)=>sbRows(db,'SELECT p.id,p.handle,m.accepted_at FROM scrapbook_members m JOIN profiles p ON p.id=m.member WHERE m.album=? ORDER BY p.id',id);
const sbRosterKey=r=>r.map(x=>x.id).sort().join(',');
const sbAlbum=(db,id,aid)=>sbFirst(db,'SELECT a.*,m.accepted_at FROM scrapbook_albums a JOIN scrapbook_members m ON m.album=a.id WHERE a.id=? AND m.member=? AND scrapbook_visible(?,a.id,false)',aid,id,id);
async function sbLocked(env,id,aid){const db=env.DB;
 if(!await sbAlbum(db,id,aid))return null;
 const roster=await sbRoster(db,aid);await sbLockPairs(db,roster.map(x=>x.id));
 await sbFirst(db,'SELECT id FROM scrapbook_albums WHERE id=? FOR UPDATE',aid);
 const album=await sbAlbum(db,id,aid);if(!album||!await sbGate(env))return null;
 return {album,roster:await sbRoster(db,aid)};
}
const sbActive=(a,roster)=>!!a.activated_at&&roster.length===a.roster_size&&roster.every(x=>!!x.accepted_at);
export async function scrapbookCleanup(env){
 const db=env.DB,t=Date.now();
 await sbRun(db,'DELETE FROM scrapbook_albums WHERE activated_at IS NULL AND invite_expires<=?',t);
 await sbRun(db,'DELETE FROM scrapbook_report_evidence WHERE expires<=?',t);
 await sbRun(db,'DELETE FROM scrapbook_egress WHERE month_utc<?',new Date(t).toISOString().slice(0,7));
}
export async function scrapbookExport(db,id){
 // Export only own contributions, own consent and membership metadata; no other member's photos or roster.
 const albums=await sbRows(db,'SELECT a.id,a.title,a.created,a.activated_at,m.accepted_at,(a.owner=?) AS owner FROM scrapbook_albums a JOIN scrapbook_members m ON m.album=a.id WHERE m.member=? ORDER BY a.created',id,id);
 const memories=await sbRows(db,'SELECT id,album,caption,alt,created,hidden FROM scrapbook_memories WHERE author=? ORDER BY created',id);
 return {albums,memories:memories.map(m=>({...m,media:m.hidden?null:'/media/export/scrapbook/'+m.id}))};
}
export async function scrapbookReportTarget(env,me,type,targetId){
 if(!await sbGate(env))return null;const db=env.DB;
 if(type==='scrapbook-album'){const lock=await sbLocked(env,me.id,targetId);if(!lock||lock.album.owner===me.id)return null;return {author:lock.album.owner,content:lock.album.title};}
 const prior=await sbFirst(db,'SELECT album FROM scrapbook_memories WHERE id=? AND hidden=0 AND author<>?',targetId,me.id);if(!prior)return null;
 const lock=await sbLocked(env,me.id,prior.album);if(!lock||!sbActive(lock.album,lock.roster))return null;
 const m=await sbFirst(db,'SELECT * FROM scrapbook_memories WHERE id=? AND album=? AND hidden=0 FOR UPDATE',targetId,prior.album);return m?{...m,content:lock.album.title+' · '+m.caption+'\nPhoto description: '+m.alt}:null;
}
export async function scrapbookCaptureReport(db,report,reporter,target){
 await sbRun(db,'INSERT INTO scrapbook_report_evidence(report,author,reporter,content,image_key,bytes,mime,expires) VALUES(?,?,?,?,?,?,?,?)',report,target.author,reporter,target.content,target.image_key||null,target.bytes||null,target.mime||null,Date.now()+30*sbDay);
}
export async function scrapbookMedia(request,env,me,admin,{exporting=false,reports=false}={}){
 const id=me.id,db=env.DB,mid=new URL(request.url).pathname.split('/').pop();if(!sbId(mid)||!env.BUCKET)return sbUnavailable();
 let m;
 if(reports){if(!admin)return sbUnavailable();m=await sbFirst(db,'SELECT image_key,bytes,mime FROM scrapbook_report_evidence WHERE report=? AND image_key IS NOT NULL AND expires>?',mid,Date.now());}
 else if(exporting)m=await sbFirst(db,'SELECT image_key,bytes,mime FROM scrapbook_memories WHERE id=? AND author=? AND hidden=0',mid,id);
 else{
  if(!await sbGate(env))return sbUnavailable();
  m=await sbFirst(db,'SELECT image_key,bytes,mime,album FROM scrapbook_memories WHERE id=? AND hidden=0 AND scrapbook_visible(?,album,true)',mid,id);
 }
 if(!m)return sbUnavailable();
 const ordinary=!reports&&!exporting;
 if(!await sbRate(db,id,reports?'scrapbook-review':exporting?'scrapbook-export':'scrapbook-media',ordinary?120:60))return sbErr('Please wait before opening more scrapbook photos.',429);
 const month=new Date().toISOString().slice(0,7);
 if(ordinary&&!await sbFirst(db,'INSERT INTO scrapbook_egress(month_utc,bytes) VALUES(?,?) ON CONFLICT(month_utc) DO UPDATE SET bytes=scrapbook_egress.bytes+excluded.bytes WHERE scrapbook_egress.bytes+excluded.bytes<=? RETURNING bytes',month,m.bytes,sbMonth))return sbErr('Monthly scrapbook viewing allowance reached.',429);
 const object=await env.BUCKET.get(m.image_key);if(!object){if(ordinary)await sbRun(db,'UPDATE scrapbook_egress SET bytes=GREATEST(0,bytes-?) WHERE month_utc=?',m.bytes,month);return sbUnavailable();}
 // Recheck authorisation after the object read to avoid a stale authorised response.
 const fresh=reports?await sbFirst(db,'SELECT 1 FROM scrapbook_report_evidence WHERE report=? AND image_key=? AND expires>?',mid,m.image_key,Date.now()):exporting?await sbFirst(db,'SELECT 1 FROM scrapbook_memories WHERE id=? AND image_key=? AND author=? AND hidden=0',mid,m.image_key,id):await sbGate(env)&&await sbFirst(db,'SELECT 1 FROM scrapbook_memories WHERE id=? AND image_key=? AND hidden=0 AND scrapbook_visible(?,album,true)',mid,m.image_key,id);
 if(!fresh){if(ordinary)await sbRun(db,'UPDATE scrapbook_egress SET bytes=GREATEST(0,bytes-?) WHERE month_utc=?',m.bytes,month);return sbUnavailable();}
 return new Response(object.body,{headers:{'content-type':m.mime,'cache-control':'private, no-store','x-content-type-options':'nosniff','content-disposition':exporting?'attachment':'inline'}});
}
export async function scrapbookRoute(request,env,me,terms,helpers){
 const db=env.DB,id=me.id,path=new URL(request.url).pathname,method=request.method,t=Date.now();
 const gate=await sbGate(env);
 if(path==='/api/scrapbooks'&&method==='GET'){
  if(!gate)return sbJson({available:false,albums:[],peers:[]});
  const albums=await sbRows(db,'SELECT a.*,m.accepted_at,(SELECT count(*) FROM scrapbook_memories mm WHERE mm.album=a.id AND mm.hidden=0 AND scrapbook_visible(?,a.id,true)) AS memory_count FROM scrapbook_albums a JOIN scrapbook_members m ON m.album=a.id WHERE m.member=? AND scrapbook_visible(?,a.id,false) ORDER BY a.created DESC',id,id,id);
  const peers=await sbRows(db,'SELECT p.id,p.handle FROM profiles p WHERE p.id<>? AND p.age_confirmed=1 AND p.accepted_version=? AND approved_viewer(?,p.id) AND approved_viewer(p.id,?) ORDER BY p.handle',id,terms,id,id);
  return sbJson({available:true,albums,peers});
 }
 if(path==='/api/scrapbooks'&&method==='POST'){
  if(!gate)return sbErr('Scrapbooks are paused until the daily adult-beta review is current.',403);
  const d=await helpers.body(request),title=sbText(d.title,48);
  if(!title||sbLinks.test(title)||d.reviewed!==true||d.privacyReviewed!==true||!Array.isArray(d.members)||d.members.length<1||d.members.length>5||d.members.some(x=>!sbId(x)||x===id)||new Set(d.members).size!==d.members.length)return sbErr('Choose an album title, 1–5 people and confirm the fixed roster and privacy rules.');
  const ids=[id,...d.members];await sbLockPairs(db,ids);
  if(!await sbGate(env))return sbErr('Scrapbooks are paused.',403);
  for(const person of ids){
   if(!await sbFirst(db,'SELECT 1 FROM profiles p WHERE p.id=? AND p.age_confirmed=1 AND p.accepted_version=? AND approved_viewer(?,p.id) AND approved_viewer(p.id,?)',person,terms,id,id))return sbErr('The creator must mutually follow each invited adult.',409);
   for(const other of ids)if(other!==person&&!await sbFirst(db,'SELECT 1 WHERE member_visible(?,?)',person,other))return sbErr('A blocked or unavailable participant cannot join.',409);
  }
  for(const person of ids.slice().sort()){await sbFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended('scrapbook-limit:'||?,0))",person);if(Number((await sbFirst(db,'SELECT count(*) AS n FROM scrapbook_albums a JOIN scrapbook_members m ON m.album=a.id WHERE m.member=? AND (a.activated_at IS NOT NULL OR a.invite_expires>?)',person,t)).n)>=5)return sbErr('One member has reached the five-scrapbook limit.',429);}
  if(!await sbRate(db,id,'scrapbook-create',4))return sbErr('Please slow down your invitations.',429);
  const aid=crypto.randomUUID();await sbRun(db,'INSERT INTO scrapbook_albums(id,owner,title,created,invite_expires,roster_size) VALUES(?,?,?,?,?,?)',aid,id,title,t,t+7*sbDay,ids.length);
  for(const person of ids)await sbRun(db,'INSERT INTO scrapbook_members(album,member,accepted_at) VALUES(?,?,?)',aid,person,person===id?t:null);
  return sbJson({id:aid},201);
 }
 const route=path.match(/^\/api\/scrapbooks\/([a-f0-9-]{36})(?:\/(accept|close|memory)(?:\/([a-f0-9-]{36}))?)?$/);
 if(!route)return sbUnavailable();const [,aid,action,mid]=route;
 // Closing is available to a member even if the gate is stale; no old roster is disclosed.
 if(action==='close'&&method==='POST'&&!mid){const d=await helpers.body(request);if(d.confirm!==true)return sbErr('Confirm that closing permanently removes the scrapbook for everyone.');
  const row=await sbFirst(db,'SELECT a.id FROM scrapbook_albums a JOIN scrapbook_members m ON m.album=a.id WHERE a.id=? AND m.member=? FOR UPDATE OF a',aid,id);if(!row)return sbUnavailable();await sbRun(db,'DELETE FROM scrapbook_albums WHERE id=?',aid);return sbJson({ok:true});
 }
 if(!gate)return sbUnavailable();
 if(!action&&method==='GET'){
  const album=await sbAlbum(db,id,aid);if(!album)return sbUnavailable();
  const roster=await sbRoster(db,aid),active=sbActive(album,roster);
  const memories=active?await sbRows(db,'SELECT mm.id,mm.author,p.handle,mm.caption,mm.alt,mm.created FROM scrapbook_memories mm JOIN profiles p ON p.id=mm.author WHERE mm.album=? AND mm.hidden=0 AND scrapbook_visible(?,mm.album,true) ORDER BY mm.created DESC,mm.id',aid,id):[];
  if(!await sbAlbum(db,id,aid))return sbUnavailable();
  return sbJson({album,roster,rosterKey:sbRosterKey(roster),active,memories});
 }
 const lock=await sbLocked(env,id,aid);if(!lock)return sbUnavailable();const {album,roster}=lock;
 if(action==='accept'&&method==='POST'&&!mid){const d=await helpers.body(request);if(album.activated_at)return sbJson({ok:true,active:true});if(d.reviewed!==true||d.rosterKey!==sbRosterKey(roster))return sbErr('Review the exact roster before accepting.',409);
  await sbRun(db,'UPDATE scrapbook_members SET accepted_at=COALESCE(accepted_at,?) WHERE album=? AND member=?',Date.now(),aid,id);
  if(!await sbFirst(db,'SELECT 1 FROM scrapbook_members WHERE album=? AND accepted_at IS NULL LIMIT 1',aid))await sbRun(db,'UPDATE scrapbook_albums SET activated_at=? WHERE id=? AND invite_expires>?',Date.now(),aid,Date.now());
  return sbJson({ok:true});}
 if(!sbActive(album,roster))return sbErr('Every participant must accept before sharing photos.',409);
 if(action==='memory'&&method==='DELETE'&&mid){const d=await helpers.body(request);if(d.confirm!==true)return sbErr('Confirm permanent removal of this memory.');const result=await sbRun(db,'DELETE FROM scrapbook_memories WHERE album=? AND id=? AND author=?',aid,mid,id);return result.meta?.changes?sbJson({ok:true}):sbUnavailable();}
 if(action==='memory'&&method==='POST'&&!mid){
  const d=await helpers.body(request),caption=sbText(d.caption??'',300),alt=sbText(d.alt,220);
  if(caption===null||!alt||sbLinks.test(caption)||sbLinks.test(alt)||d.privacyReviewed!==true)return sbErr('Enter an accessible photo description, optional caption and confirm sharing rights.');
  let img;try{img=helpers.imageBytes(d.photo)}catch(error){return sbErr(error.message||'Photo is unavailable.');}
  if(img.bytes.length>sbLimit||!env.BUCKET)return sbErr('Choose a compressed photo under 500 KB. Photo storage may be unavailable.');
  if(Number((await sbFirst(db,'SELECT count(*) AS n FROM scrapbook_memories WHERE album=?',aid)).n)>=20)return sbErr('This album already has 20 memories.',429);
  if(!await sbRate(db,id,'scrapbook-upload',10))return sbErr('Please slow down photo uploads.',429);
  await sbFirst(db,'SELECT pg_advisory_xact_lock(4921290003)');
  const usage=await sbFirst(db,'SELECT COALESCE(sum(bytes),0) AS bytes FROM (SELECT image_key,max(bytes) AS bytes FROM (SELECT image_key,bytes FROM scrapbook_memories UNION ALL SELECT image_key,bytes FROM scrapbook_report_evidence WHERE image_key IS NOT NULL) u GROUP BY image_key) a');
  if(Number(usage.bytes)+img.bytes.length>sbStorage)return sbErr('Shared scrapbook storage is full. Delete memories and wait for cleanup.',507);
  const memory=crypto.randomUUID(),key='scrapbooks/'+memory;
  try{await env.BUCKET.put(key,img.bytes,{httpMetadata:{contentType:img.mime}})}
  catch(e){await sbRun(db,'INSERT INTO media_cleanup_queue(object_key,queued) VALUES(?,?) ON CONFLICT DO NOTHING',key,Date.now());return sbErr(e?.status===507?e.message:'Private photo upload failed.',e?.status===507?507:503);}
  try{await sbRun(db,'INSERT INTO scrapbook_memories(id,album,author,caption,alt,image_key,bytes,mime,created) VALUES(?,?,?,?,?,?,?,?,?)',memory,aid,id,caption,alt,key,img.bytes.length,img.mime,t)}catch(e){try{await env.BUCKET.delete(key)}catch{}throw e;}
  return sbJson({id:memory},201);
 }
 return sbUnavailable();
}
