/* Private event planning with fixed reviewed invitees. */
const jpDay=86400000;
const jpId=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const jpText=(v,n)=>typeof v==='string'&&v.trim().length<=n?v.trim():null;
const jpLinks=/https?:\/\/|www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|nl|io|gg)\b/i;
const jpFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
const jpRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[];
const jpRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const jpReply=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private,no-store','x-content-type-options':'nosniff'}});
const jpErr=(message,status=400)=>jpReply({error:message},status);
const jpDiscussion=j=>!j.cancelled&&['yes','maybe'].includes(j.rsvp);
const jpExpiry='LEAST(j.starts+2592000000,COALESCE(j.cancelled+2592000000,j.starts+2592000000))';
async function jpGate(db,env){
 const g=await jpFirst(db,"SELECT d.enabled,d.reviewed_at,c.mode,c.instant_operated,c.community_paused,c.safety_checked_at,c.controller_reviewed_at,c.controller_review_version,c.policy_version FROM dm_control d CROSS JOIN signup_control c WHERE d.slot=1 AND c.slot=1");
 return !!g?.enabled&&!!g.reviewed_at&&g.mode==='invite'&&!!g.controller_reviewed_at&&g.controller_review_version===g.policy_version&&Number(g.safety_checked_at)>Date.now()-jpDay&&!g.instant_operated&&!g.community_paused&&!env.JOURSTORY_COMMUNITY_PAUSED;
}
async function jpLimit(db,id,kind,cap){const bucket=Math.floor(Date.now()/3600000)*3600000;return !(await jpFirst(db,'INSERT INTO interaction_limits(actor,kind,bucket,hits) VALUES(?,?,?,1) ON CONFLICT(actor,kind,bucket) DO UPDATE SET hits=interaction_limits.hits+1 WHERE interaction_limits.hits<? RETURNING hits',id,kind,bucket,cap))}
async function jpLockPairs(db,ids){const sorted=[...ids].sort();for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length;j++)await jpFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended(least(?,?) || ':' || greatest(?,?),0))",sorted[i],sorted[j],sorted[i],sorted[j]);}
function jpFields(d,t){
 const title=jpText(d.title,100),notes=jpText(d.notes??'',600),zone=jpText(d.timezone,100);
 if(!title||notes===null||jpLinks.test(title)||jpLinks.test(notes)||!Number.isSafeInteger(d.starts)||d.starts<=t||d.starts>t+366*jpDay||!zone||d.privacyReviewed!==true)return null;
 try{new Intl.DateTimeFormat('en',{timeZone:zone}).format(d.starts);}catch{return null;}
 return {title,notes,starts:d.starts,timezone:zone};
}
const jpSummary=j=>({id:j.id,creator:j.creator,title:j.title,notes:j.notes,starts:Number(j.starts),timezone:j.timezone,revision:Number(j.revision),rsvp:j.rsvp,cancelled:j.cancelled?Number(j.cancelled):null});
async function jpPlan(db,id,pid){
 return jpFirst(db,`SELECT j.*,m.rsvp FROM jourplans j JOIN jourplan_members m ON m.plan=j.id WHERE j.id=? AND m.member=? AND ${jpExpiry}>? AND jourplan_eligible(j.id)`,pid,id,Date.now());
}
async function jpRoster(db,pid){
 return jpRows(db,'SELECT p.id,p.handle,p.display_name,m.rsvp FROM jourplan_members m JOIN profiles p ON p.id=m.member WHERE m.plan=? ORDER BY p.handle',pid);
}
async function jpLocked(db,id,pid){
 const initial=await jpPlan(db,id,pid);if(!initial)return null;
 await jpLockPairs(db,(await jpRoster(db,pid)).map(p=>p.id));
 await jpFirst(db,'SELECT id FROM jourplans WHERE id=? FOR UPDATE',pid);
 return jpPlan(db,id,pid);
}
export async function plansCleanup(env){await jpRun(env.DB,`DELETE FROM jourplans j WHERE ${jpExpiry}<=?`,Date.now());}
export async function plansExport(env,id){
 const db=env.DB;
 const plans=await jpRows(db,`SELECT j.*,m.rsvp FROM jourplans j JOIN jourplan_members m ON m.plan=j.id WHERE m.member=? AND ${jpExpiry}>? AND jourplan_eligible(j.id)`,id,Date.now());
 return {plans:plans.map(jpSummary),messages:await jpRows(db,`SELECT x.id,x.plan,x.author,x.body,x.created FROM jourplan_messages x JOIN jourplans j ON j.id=x.plan JOIN jourplan_members m ON m.plan=j.id AND m.member=? WHERE ${jpExpiry}>? AND jourplan_eligible(j.id) AND j.cancelled IS NULL AND m.rsvp IN ('yes','maybe') AND x.hidden=0 ORDER BY x.created`,id,Date.now())};
}
export async function plansReportTarget(env,me,type,target){
 if(!me.dm_enabled||!await jpGate(env.DB,env))return null;
 const db=env.DB,id=me.id;
 if(type==='plan'){
  const j=await jpLocked(db,id,target);if(!j||j.creator===id||j.cancelled)return null;
  return {author:j.creator,body:j.title+'\n'+new Date(Number(j.starts)).toISOString()+' ('+j.timezone+')\n'+j.notes,revision:j.revision};
 }
 const m=await jpFirst(db,'SELECT plan FROM jourplan_messages WHERE id=? AND author<>?',target,id);if(!m)return null;
 const j=await jpLocked(db,id,m.plan);if(!j||!jpDiscussion(j))return null;
 return jpFirst(db,'SELECT author,body FROM jourplan_messages WHERE id=? AND plan=? AND author<>? AND hidden=0',target,m.plan,id);
}
export async function plansRoute(request,env,me,terms,helpers){
 const db=env.DB,id=me.id,t=Date.now(),path=new URL(request.url).pathname,method=request.method;
 if(!me.dm_enabled||!await jpGate(db,env))return jpErr('JourPlans is available only to invited adult beta members with private messaging enabled.',403);
 if(path==='/api/plans'&&method==='GET'){
  const items=await jpRows(db,`SELECT j.*,m.rsvp FROM jourplans j JOIN jourplan_members m ON m.plan=j.id WHERE m.member=? AND ${jpExpiry}>? AND jourplan_eligible(j.id) ORDER BY j.starts,j.id LIMIT 40`,id,t);
  const peers=await jpRows(db,'SELECT p.id,p.handle,p.display_name FROM profiles p WHERE p.id<>? AND p.dm_enabled AND p.age_confirmed=1 AND p.accepted_version=? AND approved_viewer(?,p.id) AND approved_viewer(p.id,?) ORDER BY p.handle',id,terms,id,id);
  return jpReply({plans:items.map(jpSummary),peers});
 }
 if(path==='/api/plans'&&method==='POST'){
  const d=await helpers.body(request),v=jpFields(d,t);
  if(!v||d.reviewed!==true||!Array.isArray(d.members)||d.members.length<1||d.members.length>7||d.members.some(x=>!jpId(x)||x===id)||new Set(d.members).size!==d.members.length)return jpErr('Choose a title, future date, timezone and 1–7 distinct mutual friends. Review privacy and invitation rules.');
  const ids=[id,...d.members];await jpLockPairs(db,ids);
  for(const member of [...ids].sort()){
   await jpFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended('plan-create:'||?,0))",member);
   if(!await jpFirst(db,'SELECT 1 FROM profiles p WHERE p.id=? AND p.dm_enabled AND p.age_confirmed=1 AND p.accepted_version=? AND member_visible(p.id,p.id) FOR SHARE',member,terms))return jpErr('Every invitee must be eligible.',409);
   if(member!==id&&!await jpFirst(db,'SELECT 1 WHERE approved_viewer(?,?) AND approved_viewer(?,?)',id,member,member,id))return jpErr('The creator must mutually follow every invitee.',409);
   for(const other of ids)if(other!==member&&!await jpFirst(db,'SELECT 1 WHERE member_visible(?,?)',member,other))return jpErr('A blocked or unavailable participant cannot join.',409);
   const count=await jpFirst(db,`SELECT count(*) AS n FROM jourplans j JOIN jourplan_members m ON m.plan=j.id WHERE m.member=? AND ${jpExpiry}>?`,member,t);if(Number(count.n)>=20)return jpErr('A participant has reached the 20-plan limit.',429);
  }
  if(await jpLimit(db,id,'plan-create',5))return jpErr('Too many invitations this hour.',429);
  const pid=crypto.randomUUID();await jpRun(db,'INSERT INTO jourplans(id,creator,title,notes,starts,timezone,created) VALUES(?,?,?,?,?,?,?)',pid,id,v.title,v.notes,v.starts,v.timezone,t);
  for(const member of ids)await jpRun(db,'INSERT INTO jourplan_members(plan,member,rsvp,changed) VALUES(?,?,?,?)',pid,member,member===id?'yes':'pending',member===id?t:null);
  return jpReply({id:pid},201);
 }
 const route=path.match(/^\/api\/plans\/([a-f0-9-]{36})(?:\/(rsvp|edit|cancel|leave|send|message))?$/);if(!route)return jpErr('Not found.',404);
 const [,pid,action]=route;
 const j=await jpLocked(db,id,pid);if(!j)return jpErr('This private plan is unavailable.',404);
 if(method==='GET'&&!action){
  const messages=jpDiscussion(j)?await jpRows(db,'SELECT x.id,x.author,x.body,x.created,p.handle FROM jourplan_messages x JOIN profiles p ON p.id=x.author WHERE x.plan=? AND x.hidden=0 ORDER BY x.created,x.id LIMIT 200',pid):[];
  return jpReply({plan:jpSummary(j),members:await jpRoster(db,pid),messages});
 }
 if(method!=='POST')return jpErr('Not found.',404);
 const d=await helpers.body(request);
 if(!Number.isSafeInteger(d.revision)||Number(j.revision)!==d.revision)return jpErr('The plan changed. Refresh and review it first.',409);
 if(await jpLimit(db,id,'plan-action',60))return jpErr('Please slow down and try again later.',429);
 if(action==='leave'){
  if(id===j.creator)return jpErr('The host must cancel the event instead.');
  await jpRun(db,'DELETE FROM jourplan_messages WHERE plan=? AND author=?',pid,id);
  await jpRun(db,'DELETE FROM jourplan_members WHERE plan=? AND member=?',pid,id);
  return jpReply({ok:true});
 }
 if(action==='cancel'){
  if(id!==j.creator)return jpErr('Only the host can cancel.',403);
  if(d.confirm!==true)return jpErr('Confirm cancellation.');
  await jpRun(db,'UPDATE jourplans SET cancelled=?,revision=revision+1,notes=\'\' WHERE id=? AND cancelled IS NULL',t,pid);
  await jpRun(db,'DELETE FROM jourplan_messages WHERE plan=?',pid);
  return jpReply({ok:true});
 }
 if(j.cancelled)return jpErr('This plan was cancelled.',409);
 if(action==='edit'){
  if(id!==j.creator)return jpErr('Only the host can edit the plan.',403);
  const v=jpFields(d,t);if(!v||d.reviewed!==true||Number(j.starts)<=t)return jpErr('Review the changed date and terms of the upcoming plan.');
  if(v.title===j.title&&v.notes===j.notes&&v.timezone===j.timezone&&v.starts===Number(j.starts))return jpReply({ok:true});
  await jpRun(db,'UPDATE jourplans SET title=?,notes=?,starts=?,timezone=?,revision=revision+1 WHERE id=?',v.title,v.notes,v.starts,v.timezone,pid);
  await jpRun(db,"UPDATE jourplan_members SET rsvp=CASE WHEN member=? THEN 'yes' ELSE 'pending' END,changed=CASE WHEN member=? THEN ?::bigint ELSE NULL END WHERE plan=?",id,id,t,pid);
  await jpRun(db,'DELETE FROM jourplan_messages WHERE plan=?',pid);
  return jpReply({ok:true});
 }
 if(action==='rsvp'){
  if(id===j.creator||!['yes','maybe','no'].includes(d.rsvp)||d.reviewed!==true||Number(j.starts)<=t)return jpErr('Review the invitation and select Yes, Maybe, or No before the event starts.');
  await jpRun(db,'UPDATE jourplan_members SET rsvp=?,changed=? WHERE plan=? AND member=?',d.rsvp,t,pid,id);
  if(d.rsvp==='no')await jpRun(db,'DELETE FROM jourplan_messages WHERE plan=? AND author=?',pid,id);
  return jpReply({ok:true});
 }
 if(action==='message'){
  if(!jpDiscussion(j)||!jpId(d.message))return jpErr('Message unavailable.',404);
  await jpRun(db,'DELETE FROM jourplan_messages WHERE id=? AND plan=? AND author=?',d.message,pid,id);return jpReply({ok:true});
 }
 if(action==='send'){
  if(!jpDiscussion(j))return jpErr('RSVP Yes or Maybe to join the discussion.',403);
  const content=jpText(d.text,700);if(!content||jpLinks.test(content)||d.privacyReviewed!==true)return jpErr('Write a short message and review privacy.');
  const count=await jpFirst(db,'SELECT count(*) AS n FROM jourplan_messages WHERE plan=?',pid);if(Number(count.n)>=200)return jpErr('This discussion reached its 200-message limit.',429);
  if(await jpLimit(db,id,'plan-message',30))return jpErr('Too many messages this hour.',429);
  await jpRun(db,'INSERT INTO jourplan_messages(id,plan,author,body,created) VALUES(?,?,?,?,?)',crypto.randomUUID(),pid,id,content,t);
  return jpReply({ok:true},201);
 }
 return jpErr('Not found.',404);
}
