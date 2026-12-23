const lwDay=86400000;
const lwFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
const lwRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[];
const lwRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const lwResponse=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private,no-store','x-content-type-options':'nosniff'}});
const lwError=(s,n=400)=>lwResponse({error:s},n);
const lwId=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const lwLinks=/https?:\/\/|www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|nl|io|gg)\b/i;
const lwText=x=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=1000&&!lwLinks.test(x)?x.trim():null;
async function lwGate(db,env){
 const g=await lwFirst(db,'SELECT d.enabled,d.reviewed_at,c.mode,c.instant_operated,c.community_paused,c.safety_checked_at,c.policy_version,c.controller_review_version,c.controller_reviewed_at FROM dm_control d CROSS JOIN signup_control c WHERE d.slot=1 AND c.slot=1');
 return !!g?.enabled&&!!g.reviewed_at&&g.mode==='invite'&&!g.instant_operated&&!g.community_paused&&!env.JOURSTORY_COMMUNITY_PAUSED&&!!g.controller_reviewed_at&&g.controller_review_version===g.policy_version&&g.safety_checked_at>Date.now()-lwDay;
}
async function lwLock(db,a,b){await lwFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended(least(?,?) || ':' || greatest(?,?),0))",a,b,a,b)}
const lwEligible=async(db,a,b)=>!!(await lwFirst(db,'SELECT letter_eligible(?,?) AS eligible',a,b))?.eligible;
const lwRange=(v,created,now)=>Number.isSafeInteger(v)&&v>=now+60000&&v<=created+90*lwDay;
async function lwRate(db,id){
 const bucket=Math.floor(Date.now()/3600000);
 return !!await lwFirst(db,"INSERT INTO interaction_limits(actor,kind,bucket,hits) VALUES(?,'letter-write',?,1) ON CONFLICT(actor,kind,bucket) DO UPDATE SET hits=interaction_limits.hits+1 WHERE interaction_limits.hits<10 RETURNING hits",id,bucket);
}
export async function letterCleanup(env){await lwRun(env.DB,'DELETE FROM open_when_letters WHERE expires<=? OR NOT letter_eligible(author,recipient)',Date.now());}
export async function letterEraseAll(env,id){await lwRun(env.DB,'DELETE FROM open_when_letters WHERE author=? OR recipient=?',id,id);}
export async function letterExport(env,id){
 const t=Date.now();
 return lwRows(env.DB,'SELECT id,author,recipient,created,updated,unlock_at,expires,hidden,CASE WHEN author=? OR (unlock_at<=? AND hidden=0) THEN body ELSE NULL END AS body FROM open_when_letters WHERE (author=? OR recipient=?) AND expires>? AND (author=? OR hidden=0) AND letter_eligible(author,recipient) ORDER BY created',id,t,id,id,t,id);
}
export async function letterReportTarget(env,me,id){
 const db=env.DB,t=Date.now();if(!me.dm_enabled||!await lwGate(db,env))return null;
 const x=await lwFirst(db,'SELECT author FROM open_when_letters WHERE id=? AND recipient=?',id,me.id);
 if(!x)return null;
 await lwLock(db,x.author,me.id);
 if(!await lwEligible(db,x.author,me.id))return null;
 return lwFirst(db,'SELECT * FROM open_when_letters WHERE id=? AND recipient=? AND unlock_at<=? AND expires>? AND hidden=0 FOR UPDATE',id,me.id,t,t);
}
export async function letterRoute(request,env,me,terms,helpers){
 const db=env.DB,id=me.id,t=Date.now(),path=new URL(request.url).pathname,method=request.method;
 const available=!!me.dm_enabled&&await lwGate(db,env);
 if(path==='/api/letters'&&method==='GET'){
  if(!available)return lwResponse({available:false,letters:[],peers:[],serverNow:t});
  const peers=await lwRows(db,'SELECT p.id,p.handle,p.display_name,p.color FROM profiles p WHERE p.id<>? AND letter_eligible(?,p.id) ORDER BY p.handle',id,id);
  const letters=await lwRows(db,'SELECT l.id,l.author,l.recipient,l.created,l.updated,l.unlock_at,l.expires,CASE WHEN l.author=? OR l.unlock_at<=? THEN l.body ELSE NULL END AS body,p.handle,p.display_name FROM open_when_letters l JOIN profiles p ON p.id=CASE WHEN l.author=? THEN l.recipient ELSE l.author END WHERE (l.author=? OR l.recipient=?) AND l.expires>? AND l.hidden=0 AND letter_eligible(l.author,l.recipient) ORDER BY l.unlock_at,l.id LIMIT 20',id,t,id,id,id,t);
  return lwResponse({available:true,letters,peers,serverNow:t});
 }
 if(path==='/api/letters'&&method==='POST'){
  if(!available)return lwError('Letters require invited-adult messaging and a current safety review.',403);
  const d=await helpers.body(request),body=lwText(d.text);
  if(!lwId(d.recipient)||d.recipient===id||!body||d.privacyReviewed!==true||d.recipientConfirmed!==true||!lwRange(d.unlockAt,t,t))return lwError('Choose a mutual friend, text, and a time from one minute to 90 days ahead. Review privacy before sending.');
  await lwLock(db,id,d.recipient);
  if(!await lwGate(db,env)||!await lwEligible(db,id,d.recipient))return lwError('This recipient is not available.',404);
  for(const p of [id,d.recipient].sort()){
   await lwFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended('letter-cap:'||?,0))",p);
   if(Number((await lwFirst(db,'SELECT count(*) AS n FROM open_when_letters WHERE (author=? OR recipient=?) AND expires>?',p,p,t)).n)>=20)return lwError('One participant has reached the 20-letter limit.',429);
  }
  if(!await lwRate(db,id))return lwError('Too many letter changes this hour.',429);
  const lid=crypto.randomUUID();await lwRun(db,'INSERT INTO open_when_letters(id,author,recipient,body,created,updated,unlock_at,expires) VALUES(?,?,?,?,?,?,?,?)',lid,id,d.recipient,body,t,t,d.unlockAt,d.unlockAt+30*lwDay);
  return lwResponse({id:lid},201);
 }
 const route=path.match(/^\/api\/letters\/([a-f0-9-]{36})$/);
 if(!route||!['POST','DELETE'].includes(method))return lwError('Not found.',404);
 const lid=route[1],d=await helpers.body(request),initial=await lwFirst(db,'SELECT author,recipient FROM open_when_letters WHERE id=? AND (author=? OR recipient=?)',lid,id,id);
 if(!initial)return lwError('Letter unavailable.',404);
 await lwLock(db,initial.author,initial.recipient);
 const x=await lwFirst(db,'SELECT * FROM open_when_letters WHERE id=? AND (author=? OR recipient=?) FOR UPDATE',lid,id,id);
 if(!x)return lwError('Letter unavailable.',404);
 const now=Date.now();
 if(method==='DELETE'){
  if(d.confirm!==true)return lwError('Confirm permanently deleting this letter.');
  await lwRun(db,'DELETE FROM open_when_letters WHERE id=?',lid);return lwResponse({ok:true});
 }
 if(!available||!await lwGate(db,env)||!await lwEligible(db,x.author,x.recipient)||x.hidden||x.expires<=now||x.author!==id||x.unlock_at<=now)return lwError('Only the author can edit a sealed and available letter.',403);
 const body=lwText(d.text);
 if(!body||d.privacyReviewed!==true||d.updated!==x.updated||!lwRange(d.unlockAt,x.created,now))return lwError('Review the text and unlock date; refresh if the letter has changed.',409);
 if(!await lwRate(db,id))return lwError('Too many letter changes this hour.',429);
 await lwRun(db,'UPDATE open_when_letters SET body=?,updated=?,unlock_at=?,expires=? WHERE id=?',body,Math.max(now,x.updated+1),d.unlockAt,d.unlockAt+30*lwDay,lid);return lwResponse({ok:true});
}
