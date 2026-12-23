const wlFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
const wlRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[];
const wlRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const wlReply=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private,no-store'}});
const wlError=(error,status=400)=>wlReply({error},status);
const wlId=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const wlLock=db=>wlFirst(db,'SELECT pg_advisory_xact_lock(4921290001)');
async function wlGate(db,env){
 const g=await wlFirst(db,'SELECT mode,max_accounts,registration_paused,community_paused,instant_operated,controller_reviewed_at,controller_review_version,policy_version,safety_checked_at,(SELECT count(*) FROM auth.users) AS accounts,(SELECT count(*) FROM profiles) AS profiles FROM signup_control WHERE slot=1');
 const cap=Math.min(Number(g?.max_accounts)||25,250),used=Math.max(Number(g?.accounts)||0,Number(g?.profiles)||0);
 const open=!!env.JOURSTORY_PILOT_AVAILABLE&&!env.JOURSTORY_COMMUNITY_PAUSED&&g?.mode==='invite'&&!g.registration_paused&&!g.community_paused&&!g.instant_operated&&!!g.controller_reviewed_at&&g.controller_review_version===g.policy_version&&!!g.safety_checked_at&&g.safety_checked_at>Date.now()-86400000;
 return {g,cap,used,open,full:used>=cap};
}
export async function waitlistPublicState(env){const g=await wlGate(env.DB,env);return{atCapacity:g.open&&g.full,waitlistOpen:g.open&&g.full};}
export async function waitlistCleanup(env){await wlRun(env.DB,'DELETE FROM access_requests WHERE expires_at<=now()');}
export async function waitlistComplete(env,email){const db=env.DB,r=await wlFirst(db,'SELECT * FROM access_requests WHERE email=lower(?)',email);if(!r)return;if(r.owns_invite&&r.invite_expires_at)await wlRun(db,'DELETE FROM signup_invites WHERE email=? AND expires_at=?::timestamptz',r.email,r.invite_expires_at);await wlRun(db,'DELETE FROM access_requests WHERE id=?',r.id);}
export async function waitlistRequest(request,env,identity,helpers){
 if(identity)return wlError('Access requests are for visitors without an account.',403);
 const db=env.DB,d=await helpers.body(request),email=typeof d.email==='string'?d.email.toLowerCase().trim():'';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||d.ageConfirmed!==true||d.consented!==true)return wlError('Enter your own valid email and confirm the adult and privacy notice.');
 await wlLock(db);const gate=await wlGate(db,env);
 if(!gate.open||!gate.full)return wlError('Access requests are not available right now. Please check the sign-in page again later.',403);
 if(d.version!==gate.g.policy_version)return wlError('Refresh and review the current privacy notice.',409);
 const recent=await wlFirst(db,"SELECT count(*) FILTER(WHERE created_at>now()-interval '1 day') AS daily,count(*) FILTER(WHERE expires_at>now() AND status IN ('pending','approved_waiting','invited')) AS total FROM access_requests");
 if(Number(recent.daily)>=30||Number(recent.total)>=500)return wlError('The request queue is temporarily busy. Please try again later.',429);
 const inserted=await wlFirst(db,"INSERT INTO access_requests(id,email,consent_version,age_confirmed,consented,alert_status) VALUES(?,?,?,true,true,?) ON CONFLICT(email) DO NOTHING RETURNING id",crypto.randomUUID(),email,d.version,env.WAITLIST_ALERT_CONFIGURED?'pending':'unconfigured');
 if(inserted&&typeof env.WAITLIST_ALERT_REQUESTED==='function')env.WAITLIST_ALERT_REQUESTED(inserted.id);
 // Never tell a visitor if their address is already requested, declined or invited.
 return wlReply({ok:true,message:'Thank you. If an access request can be recorded, the owner will review it when possible. This is not a guaranteed account or invitation.'},202);
}
export async function waitlistOwnerRoute(request,env,admin,helpers){
 if(!admin)return wlError('Owner only.',403);
 const db=env.DB,method=request.method;
 if(method==='GET'){
  const gate=await wlGate(db,env),requests=await wlRows(db,"SELECT id,email,status,created_at,updated_at,expires_at,alert_status,owns_invite,invite_expires_at FROM access_requests WHERE expires_at>now() ORDER BY CASE status WHEN 'approved_waiting' THEN 0 WHEN 'pending' THEN 1 WHEN 'invited' THEN 2 ELSE 3 END,created_at LIMIT 500");
  const counts=await wlFirst(db,"SELECT count(*) FILTER(WHERE status='pending') AS pending,count(*) FILTER(WHERE status='approved_waiting') AS waiting FROM access_requests WHERE expires_at>now()");
  return wlReply({cap:gate.cap,used:gate.used,open:gate.open,full:gate.full,mode:gate.g.mode,pending:Number(counts.pending),waiting:Number(counts.waiting),emailAlerts:!!env.WAITLIST_ALERT_CONFIGURED,requests});
 }
 if(method!=='POST')return wlError('Not found.',404);
 const d=await helpers.body(request);await wlLock(db);const gate=await wlGate(db,env);
 if(d.action==='capacity'){
  if(d.confirm!==true||!gate.open)return wlError('Complete the current invited-adult safety review before setting capacity.',403);
  await wlRun(db,'UPDATE signup_control SET max_accounts=250 WHERE slot=1 AND mode=? AND NOT instant_operated','invite');return wlReply({ok:true,cap:250});
 }
 if(!wlId(d.id)||!['approve','reject','revoke','delete'].includes(d.action))return wlError('Choose an access request and action.');
 const r=await wlFirst(db,'SELECT * FROM access_requests WHERE id=? AND expires_at>now() FOR UPDATE',d.id);if(!r)return wlError('Request unavailable.',404);
 async function removeOwnedInvite(){if(r.owns_invite&&r.invite_expires_at)await wlRun(db,'DELETE FROM signup_invites WHERE email=? AND expires_at=?::timestamptz',r.email,r.invite_expires_at);}
 if(d.action==='delete'){await removeOwnedInvite();await wlRun(db,'DELETE FROM access_requests WHERE id=?',r.id);return wlReply({ok:true});}
 if(d.action==='reject'||d.action==='revoke'){await removeOwnedInvite();await wlRun(db,"UPDATE access_requests SET status=?,updated_at=now(),expires_at=now()+interval '30 days',owns_invite=false,invite_expires_at=NULL WHERE id=?",d.action==='reject'?'rejected':'revoked',r.id);return wlReply({ok:true});}
 if(!['pending','approved_waiting'].includes(r.status))return wlError('This request has already been handled.',409);
 if(d.adultReviewed!==true||d.consented!==true)return wlError('Confirm this request has been reviewed and the person is a known adult who wants an invitation.');
 // If full, record the human decision but never issue an email-specific invitation.
 const reservations=await wlFirst(db,"SELECT count(*) AS n FROM access_requests ar JOIN signup_invites i ON i.email=ar.email WHERE ar.status='invited' AND ar.expires_at>now() AND i.expires_at>now() AND ar.id<>?",r.id);
 if(!gate.open||gate.full||gate.used+Number(reservations.n)>=gate.cap){
  await wlRun(db,"UPDATE access_requests SET status='approved_waiting',updated_at=now() WHERE id=?",r.id);return wlReply({ok:true,status:'approved_waiting'});
 }
 const existing=await wlFirst(db,'SELECT expires_at FROM signup_invites WHERE email=? AND expires_at>now()',r.email);
 let issued=existing,owned=false;
 if(!issued){issued=await wlFirst(db,"INSERT INTO signup_invites(email,expires_at) VALUES(?,now()+interval '7 days') ON CONFLICT(email) DO UPDATE SET expires_at=excluded.expires_at,created_at=now() RETURNING expires_at",r.email);owned=true;}
 await wlRun(db,"UPDATE access_requests SET status='invited',updated_at=now(),expires_at=?::timestamptz+interval '30 days',owns_invite=?,invite_expires_at=?::timestamptz WHERE id=?",issued.expires_at,owned,issued.expires_at,r.id);
 return wlReply({ok:true,status:'invited',expiresAt:issued.expires_at});
}
// Optional Brevo alert; only the fixed owner mailbox and generic moderation link are sent.
// An existing Supabase SMTP secret is not reused or accessed.
export async function sendWaitlistAlert(config,fetcher=fetch){
 if(!config?.ready||!config.key||config.sender!=='no-reply@notify.jourstory.nl')return false;
 try{const response=await fetcher('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':config.key,'content-type':'application/json',accept:'application/json'},body:JSON.stringify({sender:{name:'JourStory',email:config.sender},to:[{email:'jourhelp@icloud.com'}],subject:'New JourStory access request',textContent:'A new access request is waiting for private review. Open JourStory and go to Moderation → Access requests: https://jourstory.nl/#moderation. No applicant information is included in this alert.'}),redirect:'error',signal:AbortSignal.timeout(6000)});return response.ok}catch{return false}
}

// Owner-only generic email; no minor identity, name, username, email, photo or age is transmitted.
export async function sendTeenVerificationAlert(config,fetcher=fetch){
 if(!config?.ready||!config.key||config.sender!=='no-reply@notify.jourstory.nl')return false;
 try{const response=await fetcher('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':config.key,'content-type':'application/json',accept:'application/json'},body:JSON.stringify({sender:{name:'JourStory',email:config.sender},to:[{email:'jourhelp@icloud.com'}],subject:'New JourStory verification request',textContent:'A protected account is waiting for private in-person verification review. Sign in to JourStory and go to Moderation → Teen moderation: https://jourstory.nl/#moderation. No applicant information is included in this alert.'}),redirect:'error',signal:AbortSignal.timeout(6000)});return response.ok}catch{return false}
}
