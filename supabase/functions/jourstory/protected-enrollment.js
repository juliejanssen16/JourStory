import {protectedPhotoRoute,protectedPhotoDecode} from './protected-photo.js';
import {protectedReviewedPosts} from './protected-safety.js';
import {protectedSocialRoute} from './protected-social.js';
// Backend-only pending enrollment boundary. The adult profile trigger is the second line of defense.
// Only a verified owner may record their separate in-person confirmation; no client-supplied age proof is accepted.
export async function protectedEnrollmentRoute(request,env,identity,{first,rows,run,json,err,body,isTrustedWrite}){
 const path=new URL(request.url).pathname,method=request.method,db=env.DB;
 const record=await first(db,'SELECT invite_id,declared_age,declaration_version,declaration_text,declared_at,status,requested_at,request_handle,request_name,alert_status,review_decision FROM protected_enrollments WHERE auth_id=?',identity.id);
 if(!record){
  if(path==='/api/protected/enrollment')return err('No protected account is available for this sign-in.',404);
  return null;
 }
 const member=await first(db,'SELECT id,display_name,protected_social_teen(id) AS active FROM protected_members WHERE auth_id=?',identity.id);
 const active=!!member?.active;
 if(path==='/api/me'&&method==='GET')return json({signedIn:true,profile:null,protectedEnrollment:true,protectedActive:active,protectedProfile:active?{id:member.id,display_name:member.display_name}:null,registrationOpen:false,termsRequired:false,status:active?'active':'pending'});
 if(active&&path==='/api/teen/safe-posts'&&method==='GET')return protectedReviewedPosts(db,member.id,{rows,json});
 if(active&&path.startsWith('/api/teen/')){
  if(method!=='GET'&&!isTrustedWrite(request,env))return err('Use the JourStory page.',403);
  if(path==='/api/teen/photo'){const photo=await protectedPhotoRoute(request,env,member.id,{first,rows,run,json,err,body});if(photo)return photo;}
  const adapter={async query(sql,args=[]){return {rows:(await db.prepare(sql).bind(...args).all()).results||[]}},transaction:fn=>fn(adapter)};
  const result=await protectedSocialRoute({db:adapter,actor:{id:member.id,role:'teen',verified:true,active:true},method,path,query:Object.fromEntries(new URL(request.url).searchParams),body:method==='POST'?await body(request):{}});
  if(result)return json(result.data,result.status);
 }

 if(path==='/api/protected/enrollment'&&method==='GET')return json({status:active?'active':'pending',declaredAge:record.declared_age,wording:record.declaration_text,version:record.declaration_version,acceptedAt:record.declared_at,verifiedAge:active,requestSent:!!record.requested_at,reviewDecision:record.review_decision,alertStatus:record.alert_status,username:record.request_handle,displayName:record.request_name});
 if(path==='/api/protected/enrollment'&&method==='POST'){
  if(active||!isTrustedWrite(request,env))return err('Verification request unavailable.',403);
  const d=await body(request,120000),handle=typeof d.username==='string'?d.username.trim().toLowerCase():'',name=typeof d.displayName==='string'?d.displayName.trim():'';
  if(!/^[a-z0-9_]{3,24}$/.test(handle)||!name||name.length>32||/[<>@\r\n]/.test(name)||d.informed!==true||Object.keys(d).some(k=>!['username','displayName','pixels','informed'].includes(k)))return err('Choose a username, display name and review consent.');
  let png=null;if(d.pixels!=null){png=await protectedPhotoDecode(d.pixels);if(!png)return err('Invalid profile photo.');}
  const saved=await first(db,"UPDATE protected_enrollments SET requested_at=clock_timestamp(),request_handle=?,request_name=?,request_photo=?,alert_status=? WHERE auth_id=? AND requested_at IS NULL RETURNING auth_id",handle,name,png,env.TEEN_ALERT_CONFIGURED?'pending':'unconfigured',identity.id);
  if(!saved)return err('Your verification request is already waiting. Contact the owner for a correction.',409);
  if(typeof env.TEEN_ALERT_REQUESTED==='function')env.TEEN_ALERT_REQUESTED(identity.id);
  return json({status:'pending',requestSent:true});
 }
 if(path==='/api/export'&&method==='GET'){
  const own=member?{profile:await first(db,'SELECT display_name,bio,avatar FROM protected_members m LEFT JOIN protected_teen_profiles p ON p.id=m.id WHERE m.id=?',member.id),photo:await first(db,'SELECT png,status,created_at FROM protected_photos WHERE member=?',member.id),posts:(await db.prepare('SELECT id,body,created FROM protected_teen_posts WHERE author=?').bind(member.id).all()).results,messages:(await db.prepare('SELECT id,body,created FROM protected_teen_messages WHERE author=?').bind(member.id).all()).results}:null;
  return json({exported:new Date().toISOString(),protectedEnrollment:{status:active?'active':'pending',declaredAge:record.declared_age,wording:record.declaration_text,version:record.declaration_version,acceptedAt:record.declared_at,verifiedAge:active,request:record.requested_at?{username:record.request_handle,displayName:record.request_name,requestedAt:record.requested_at,reviewDecision:record.review_decision}:null},protectedData:own});
 }
 // Do not delete the marker before Auth deletion: a transient Auth deletion failure could permit adult profile creation.
 // The edge handler will remove the receipt only after confirmed Auth deletion.
 if(path==='/api/account'&&method==='DELETE'){
  if(!isTrustedWrite(request,env))return err('Use the JourStory account page.',403);
  const d=await body(request);
  if(d.confirm!=='DELETE')return err('Type DELETE to confirm.');
  return json({ok:true,authDeletionRequired:true,protectedEnrollment:true});
 }
 return err('Protected enrollment is pending. Adult JourStory routes are unavailable for this account.',403);
}
const protectedHash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
export async function protectedInviteRoute(request,env,me,owner,{first,rows,run,json,err,body}){
 const path=new URL(request.url).pathname,db=env.DB;
 const moderation=path==='/api/moderation/teen-invites';
 if(moderation&&!owner)return err('Owner access required.',403);
 const control=await first(db,'SELECT allow_requests,allow_signup,policy_version FROM protected_enrollment_control WHERE slot=1');
 if(!control||!control.allow_requests)return err('Protected teen invitations are currently disabled.',403);
 if(!await first(db,'SELECT 1 WHERE signup_link_creator_eligible(?)',me.id))return err('Membership is unavailable.',403);
 if(request.method==='GET'){
  const invites=moderation?await rows(db,'SELECT id,sponsor,status,created_at,expires_at,(unreviewed_digest IS NOT NULL) AS link_open FROM protected_invites ORDER BY created_at DESC LIMIT 100'):await rows(db,'SELECT id,status,created_at,expires_at,(unreviewed_digest IS NOT NULL) AS link_open FROM protected_invites WHERE sponsor=? ORDER BY created_at DESC LIMIT 30',me.id);
  return json({invites,signupOpen:control.allow_signup,ownerUnlimited:owner});
 }
 if(request.method!=='POST')return err('Method not allowed.',405);
 const d=await body(request);
 if(!moderation){
  if(Object.keys(d).length!==1||!['request','create'].includes(d.action))return err('Only a link request without recipient information is accepted.');
  await first(db,'SELECT pg_advisory_xact_lock(4921290001)');
  const gate=await first(db,"SELECT max_accounts,registration_paused,community_paused,mode,safety_checked_at FROM signup_control WHERE slot=1");
  const seats=await first(db,'SELECT count(*) AS n FROM auth.users');
  if(!gate||gate.mode!=='invite'||gate.registration_paused||gate.community_paused||!gate.safety_checked_at||gate.safety_checked_at<=Date.now()-86400000)return err('Protected registration is not enabled.',403);
  if(Number(seats.n)>=Math.min(Number(gate.max_accounts)||250,250))return err('Current beta membership limit reached.',429);
  await first(db,"SELECT pg_advisory_xact_lock(hashtextextended('teen-request:'||?,0))",me.id);
  if(d.action==='create'){
   if(!control.allow_signup)return err('Protected registration is not enabled.',403);
   const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
   const created=await first(db,"INSERT INTO protected_invites(id,sponsor,status,expires_at,unreviewed_digest) SELECT ?,?,'pending',clock_timestamp()+interval '1 day',? WHERE (?::boolean OR (SELECT count(*) FROM protected_invites WHERE sponsor=? AND created_at>clock_timestamp()-interval '1 day' AND (status<>'pending' OR unreviewed_digest IS NOT NULL))<3) AND (SELECT count(*) FROM protected_invites WHERE status IN ('pending','issued') AND expires_at>clock_timestamp() AND (digest IS NOT NULL OR unreviewed_digest IS NOT NULL))<250 RETURNING id,expires_at",crypto.randomUUID(),me.id,await protectedHash(secret),owner,me.id);
   return created?json({id:created.id,status:'link-ready',secret,expiresAt:created.expires_at},201):err('Daily invitation link limit reached.',429);
  }
  const added=await first(db,"INSERT INTO protected_invites(id,sponsor,status,expires_at) SELECT ?,?,'pending',clock_timestamp()+interval '7 days' WHERE (?::boolean OR (SELECT count(*) FROM protected_invites WHERE sponsor=? AND created_at>clock_timestamp()-interval '1 day')<3) RETURNING id",crypto.randomUUID(),me.id,owner,me.id);
  return added?json({id:added.id,status:'pending'},201):err('Daily invitation request limit reached.',429);
 }
 if(typeof d.id!=='string'||!['approve','reject','revoke'].includes(d.action)||Object.keys(d).some(k=>!['action','id','email','age','inPersonConfirmed','guardianConfirmed','expiresDate','expiryConfirmed'].includes(k)))return err('Invalid invitation review.');
 if(d.action==='approve'){
  if(!control.allow_signup)return err('Protected registration is not enabled.',403);
  const email=typeof d.email==='string'?d.email.trim().toLowerCase():'',age=d.age,expiry=protectedManualExpiry(d.expiresDate);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||![15,16,17].includes(age)||d.inPersonConfirmed!==true||d.expiryConfirmed!==true||!expiry||(age===15&&d.guardianConfirmed!==true))return err('Enter the intended verified email, age, in-person confirmation, guardian authorization if 15, and renewal date.');
  const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
  const issued=await first(db,"UPDATE protected_invites SET status='issued',digest=?,expires_at=least(clock_timestamp()+interval '1 day',?::timestamptz),expected_age=?,guardian_confirmed=?,reviewed_by=?,reviewed_at=clock_timestamp(),proof_expires=?::timestamptz WHERE id=? AND status='pending' AND unreviewed_digest IS NULL AND expires_at>clock_timestamp() AND signup_link_creator_eligible(sponsor) RETURNING id,expires_at",await protectedHash(secret+':'+email),expiry,age,age===15&&d.guardianConfirmed===true,me.id,expiry,d.id);
  return issued?json({id:issued.id,status:'issued',secret,expiresAt:issued.expires_at}):err('Invitation unavailable.',409);
 }
 const status=d.action==='reject'?'rejected':'revoked';
 const changed=await first(db,"UPDATE protected_invites SET status=?,digest=NULL,unreviewed_digest=NULL WHERE id=? AND (status='pending' OR (status='issued' AND ?='revoked')) RETURNING id",status,d.id,status);
 return changed?json({status}):err('Invitation unavailable.',409);
}

function protectedManualExpiry(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const d=new Date(value+'T00:00:00.000Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value||d.getTime()<=Date.now()||d.getTime()>Date.now()+30*86400000)return null;
 return d.toISOString();
}
export async function protectedManualReview(request,env,me,owner,{first,rows,run,json,err,body}){
 if(!owner)return err('Owner access required.',403);
 const db=env.DB;
 if(request.method==='GET'){
  const pending=await rows(db,`SELECT e.auth_id,u.email,e.declared_age,e.declared_at,e.requested_at,e.request_handle,e.request_name,e.request_photo,e.alert_status,e.review_decision,i.expected_age,i.guardian_confirmed,i.proof_expires,v.expires AS current_proof_expires,
  (u.email_confirmed_at IS NOT NULL) AS email_confirmed,COALESCE(m.active,false) AS member_active,
  CASE WHEN m.id IS NULL THEN false ELSE protected_social_teen(m.id) END AS eligible
  FROM protected_enrollments e JOIN auth.users u ON u.id::text=e.auth_id JOIN protected_invites i ON i.id=e.invite_id
  LEFT JOIN protected_members m ON m.auth_id=e.auth_id LEFT JOIN protected_age_proofs v ON v.auth_id=e.auth_id WHERE e.requested_at IS NOT NULL ORDER BY e.declared_at DESC LIMIT 100`);
  const control=await first(db,'SELECT allow_requests,allow_signup,allow_social FROM protected_enrollment_control WHERE slot=1');
  const gate=await first(db,"SELECT mode,community_paused,safety_checked_at FROM signup_control WHERE slot=1");
  const safetyCurrent=!!(gate?.mode==='invite'&&!gate.community_paused&&gate.safety_checked_at>Date.now()-86400000);
  const current=new Date(), reviewDateMin=new Date(current.getTime()+86400000).toISOString().slice(0,10),reviewDateMax=new Date(current.getTime()+30*86400000).toISOString().slice(0,10);
  return json({accounts:pending,control,safetyCurrent,reviewDateMin,reviewDateMax});
 }
 if(request.method!=='POST')return err('Method unavailable.',405);
 const d=await body(request);
 if(d.action==='controls'){
  if(typeof d.open!=='boolean'||d.confirmed!==true||Object.keys(d).some(k=>!['action','open','confirmed'].includes(k)))return err('Confirm the protected admission setting.');
  await first(db,"SELECT pg_advisory_xact_lock(794824)");
  if(d.open){
   const g=await first(db,"SELECT 1 FROM signup_control WHERE slot=1 AND mode='invite' AND NOT registration_paused AND NOT community_paused AND safety_checked_at>? ",Date.now()-86400000);
   if(!g)return err('The invited beta must have a current safety review before protected admission can open.',409);
  }
  await run(db,'UPDATE protected_enrollment_control SET allow_requests=?,allow_signup=?,allow_social=? WHERE slot=1',d.open,d.open,d.open);
  return json({open:d.open});
 }
 if(typeof d.authId!=='string'||!['approve','revoke','reject'].includes(d.action))return err('Choose a protected account.');
 await first(db,'SELECT pg_advisory_xact_lock(794824)');
 const r=await first(db,`SELECT e.auth_id,e.declared_age,e.requested_at,e.request_handle,e.request_name,e.request_photo,u.email_confirmed_at,i.expected_age,i.guardian_confirmed,i.proof_expires,i.reviewed_by,e.review_decision
 FROM protected_enrollments e JOIN auth.users u ON u.id::text=e.auth_id JOIN protected_invites i ON i.id=e.invite_id
 WHERE e.auth_id=? FOR UPDATE OF e,i`,d.authId);
 if(!r)return err('Account unavailable.',404);
 if(d.action==='revoke'||d.action==='reject'){await run(db,'DELETE FROM protected_age_proofs WHERE auth_id=?',r.auth_id);await run(db,'UPDATE protected_members SET active=false WHERE auth_id=?',r.auth_id);const status=d.action==='reject'?'rejected':'revoked';await run(db,'UPDATE protected_enrollments SET review_decision=?,request_photo=NULL WHERE auth_id=?',status,r.auth_id);return json({status})}
 const c=await first(db,'SELECT allow_social FROM protected_enrollment_control WHERE slot=1');
 const declaredAge=Number(r.declared_age);
 const newlyChecked=protectedManualExpiry(d.expiresDate);
 const expiryProvided=Object.hasOwn(d,'expiresDate')||Object.hasOwn(d,'expiryConfirmed');
 const expiration=expiryProvided?(newlyChecked&&d.expiryConfirmed===true?Date.parse(newlyChecked):0):r.reviewed_by&&Number(r.expected_age)===declaredAge&&r.proof_expires?Date.parse(r.proof_expires):0;
 if(!c?.allow_social)return err('Protected social access is paused. Review the protected account controls first.',409);
 const liveGate=await first(db,"SELECT 1 FROM signup_control WHERE slot=1 AND mode='invite' AND NOT community_paused AND safety_checked_at>?",Date.now()-86400000);
 if(!liveGate)return err('Complete Moderation → Daily safety check before approving a teen account.',409);
 if(!r.requested_at||!r.request_handle||!r.request_name)return err('The account has not requested access yet.',409);
 if(!r.email_confirmed_at)return err('The teen must verify their email before approval.',409);
 if(![15,16,17].includes(declaredAge)||d.confirmAge!==declaredAge)return err('The confirmed age must match the declared age. Do not approve a mismatched account.',409);
 if(d.inPersonConfirmed!==true||d.samePerson!==true)return err('Confirm the in-person age and account identity checks first.',409);
 if(declaredAge===15&&d.guardianConfirmed!==true)return err('Confirm permission from their parent or legal guardian first.',409);
 if(!Number.isFinite(expiration)||expiration<=Date.now()||expiration>Date.now()+30*86400000)return err('Choose a future review renewal date within 30 days, before the 18th birthday. This is not their date of birth.',409);
 if(r.review_decision==='approved'){const old=await first(db,'SELECT expires FROM protected_age_proofs WHERE auth_id=?',r.auth_id);if(old&&expiration<=Date.parse(old.expires))return err('Choose a renewal date later than the current deadline.',409);}
 if(Object.keys(d).some(k=>!['action','authId','confirmAge','inPersonConfirmed','samePerson','guardianConfirmed','expiresDate','expiryConfirmed'].includes(k)))return err('Invalid confirmation.');
 const statement='Owner confirms an in-person age and account-identity check. The declared age matches the known person; guardian authorization was confirmed when required. Not a government or biometric verification.';
 await run(db,`INSERT INTO protected_age_proofs(auth_id,age,guardian_confirmed,method,reviewer,confirmation_statement,expires) VALUES(?,?,?,'owner-confirmed-in-person',?,?,?::timestamptz)
 ON CONFLICT(auth_id) DO UPDATE SET age=excluded.age,guardian_confirmed=excluded.guardian_confirmed,reviewer=excluded.reviewer,confirmation_statement=excluded.confirmation_statement,checked_at=clock_timestamp(),expires=excluded.expires`,r.auth_id,declaredAge,declaredAge===15,me.id,statement,new Date(expiration).toISOString());
 const member=await first(db,"INSERT INTO protected_members(id,auth_id,handle,display_name) VALUES(?,?,?,?) ON CONFLICT(auth_id) DO UPDATE SET active=true RETURNING id",crypto.randomUUID(),r.auth_id,r.request_handle,r.request_name);
 if(r.request_photo)await run(db,"INSERT INTO protected_photos(member,revision,png,status) VALUES(?,?,?,'pending') ON CONFLICT(member) DO NOTHING",member.id,crypto.randomUUID(),r.request_photo);
 await run(db,"UPDATE protected_enrollments SET request_photo=NULL,review_decision='approved' WHERE auth_id=?",r.auth_id);
 return json({status:'approved'});
}
