const ilFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
const ilRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[];
const ilRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const ilResponse=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private,no-store','referrer-policy':'no-referrer'}});
const ilError=(error,status=400)=>ilResponse({error},status);
const ilId=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
async function ilHash(v){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));return [...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('')}
const ilLock=db=>ilFirst(db,'SELECT pg_advisory_xact_lock(4921290001)');
async function ilSettings(db,env){const s=await ilFirst(db,'SELECT registration_paused,member_links_enabled,member_links_reviewed_at,mode,max_accounts,controller_reviewed_at,controller_review_version,policy_version,safety_checked_at,community_paused,instant_operated,signup_member_links_ready() AS ready FROM signup_control WHERE slot=1');return {...s,ready:!!s?.ready&&!!env.JOURSTORY_PILOT_AVAILABLE&&!env.JOURSTORY_COMMUNITY_PAUSED}}
function ilStatus(s){return {signupOpen:!s.registration_paused&&s.mode==='invite'&&!s.community_paused&&(!s.safety_checked_at?Number(s.max_accounts)<=25:s.safety_checked_at>Date.now()-86400000||Number(s.max_accounts)<=25),paused:!!s.registration_paused,enabled:!!s.member_links_enabled,available:!!s.ready,mode:s.mode,cap:Math.min(Number(s.max_accounts)||250,250)}}
async function ilList(db,id,admin){return ilRows(db,'SELECT l.id,l.creator,p.handle,l.created_at,l.expires_at,l.revoked_at,l.claimed_at,l.completed_at FROM signup_links l JOIN profiles p ON p.id=l.creator WHERE '+(admin?'true':'l.creator=?')+' AND (l.expires_at>now() OR l.created_at>now()-interval \'30 days\') ORDER BY CASE WHEN l.revoked_at IS NULL AND l.completed_at IS NULL AND l.expires_at>now() THEN 0 ELSE 1 END,l.created_at DESC LIMIT '+(admin?'200':'30'),...(admin?[]:[id]));}
export async function inviteLinkCleanup(env){await ilRun(env.DB,"DELETE FROM signup_links WHERE expires_at<now()-interval '30 days'");}
export async function inviteLinkExport(env,id){return ilRows(env.DB,'SELECT id,created_at,expires_at,revoked_at,claimed_at,completed_at FROM signup_links WHERE creator=? ORDER BY created_at',id);}
export async function inviteLinkRoute(request,env,me,admin,helpers){
 const db=env.DB,id=me.id,path=new URL(request.url).pathname,method=request.method,owner=path==='/api/moderation/invite-links',ownerUnlimited=helpers.ownerUnlimited===true;
 if(owner&&!admin)return ilError('Owner only.',403);
 if(method==='GET'){
  const s=await ilSettings(db,env),links=await ilList(db,id,owner);
  const stats=await ilFirst(db,'SELECT count(*) FILTER(WHERE claimed_at IS NULL) AS unused,count(*) FILTER(WHERE claimed_at IS NOT NULL AND completed_at IS NULL) AS pending FROM signup_links WHERE revoked_at IS NULL AND expires_at>now()'+(owner?'':' AND creator=?'),...(owner?[]:[id]));const active=Number(stats.unused);
  const seats=await ilFirst(db,'SELECT count(*) AS n FROM auth.users');const status=ilStatus(s);return ilResponse({...status,available:status.available&&Number(seats.n)<status.cap,ownerUnlimited,links,active,pending:Number(stats.pending)});
 }
 if(method!=='POST')return ilError('Not found.',404);
 const d=await helpers.body(request);await ilLock(db);let s=await ilSettings(db,env);
 if(d.action==='revoke'){
  if(!ilId(d.id))return ilError('Choose an invitation.');
  const result=await ilRun(db,'UPDATE signup_links SET revoked_at=now() WHERE id=? AND completed_at IS NULL AND revoked_at IS NULL'+(owner?'':' AND creator=?'),d.id,...(owner?[]:[id]));
  if(!result.meta?.changes)return ilError('Invitation unavailable.',404);
  return ilResponse({ok:true});
 }
 if(owner){
  if(d.action==='pause'){
   if(typeof d.active!=='boolean')return ilError('Choose whether registrations are paused.');
   if(!d.active&&(!env.JOURSTORY_PILOT_AVAILABLE||s.mode!=='invite'||s.community_paused||s.instant_operated||!s.controller_reviewed_at||s.controller_review_version!==s.policy_version||!s.safety_checked_at||s.safety_checked_at<=Date.now()-86400000))return ilError('Resume invited signup only after the current daily safety and owner review.',403);
   await ilRun(db,'UPDATE signup_control SET registration_paused=? WHERE slot=1',d.active);return ilResponse({ok:true,paused:d.active});
  }
  if(d.action==='member-links'){
   if(typeof d.enabled!=='boolean')return ilError('Choose whether member invitations are allowed.');
   if(d.enabled&&(d.reviewed!==true||d.monitoring!==true||d.adultOnly!==true||!env.JOURSTORY_PILOT_AVAILABLE||s.mode!=='invite'||s.community_paused||s.instant_operated||s.registration_paused||!s.controller_reviewed_at||s.controller_review_version!==s.policy_version||!s.safety_checked_at||s.safety_checked_at<=Date.now()-86400000))return ilError('Complete the adult-only delegation and safety review first.',403);
   await ilRun(db,'UPDATE signup_control SET member_links_enabled=?,member_links_reviewed_at=? WHERE slot=1',d.enabled,d.enabled?Date.now():null);return ilResponse({ok:true,enabled:d.enabled});
  }
 }
 if(!owner&&d.action==='create'){
  if(d.adultKnown!==true||d.permission!==true||d.privateShare!==true)return ilError('Confirm this invitation is for one personally known adult who wants to join. Share it privately only.');
  if(!s.ready||!await ilFirst(db,'SELECT 1 WHERE signup_link_creator_eligible(?)',id))return ilError('Member invitations are not currently available.',403);
  const limits=await ilFirst(db,"SELECT count(*) FILTER(WHERE creator=? AND revoked_at IS NULL AND completed_at IS NULL AND expires_at>now()) AS active, count(*) FILTER(WHERE creator=? AND created_at>now()-interval '1 day') AS daily, count(*) FILTER(WHERE revoked_at IS NULL AND claimed_at IS NULL AND expires_at>now()) AS total FROM signup_links",id,id);
  const seats=await ilFirst(db,'SELECT count(*) AS n FROM auth.users');
  if((!ownerUnlimited&&(Number(limits.active)>=3||Number(limits.daily)>=5))||Number(limits.total)>=250||Number(seats.n)>=Math.min(Number(s.max_accounts)||250,250))return ilError('Invitation limit reached. Try later or revoke an unused invitation.',429);
  const raw=[...crypto.getRandomValues(new Uint8Array(32))].map(n=>n.toString(16).padStart(2,'0')).join(''),digest=await ilHash(await ilHash(raw)),lid=crypto.randomUUID();
  await ilRun(db,"INSERT INTO signup_links(id,creator,digest,expires_at) VALUES(?,?,?,now()+interval '7 days')",lid,id,digest);
  return ilResponse({id:lid,link:'https://jourstory.nl/#invite='+raw},201);
 }
 return ilError('Choose an invitation action.');
}
