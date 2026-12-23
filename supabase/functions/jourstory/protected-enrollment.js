import {protectedPhotoRoute} from './protected-photo.js';
import {protectedReviewedPosts} from './protected-safety.js';
import {protectedSocialRoute} from './protected-social.js';
// Backend-only pending enrollment boundary. The adult profile trigger is the second line of defense.
// There is deliberately no action for activating a protected account or accepting a client age proof.
export async function protectedEnrollmentRoute(request,env,identity,{first,rows,run,json,err,body,isTrustedWrite}){
 const path=new URL(request.url).pathname,method=request.method,db=env.DB;
 const record=await first(db,'SELECT invite_id,declared_age,declaration_version,declaration_text,declared_at,status FROM protected_enrollments WHERE auth_id=?',identity.id);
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

 if(path==='/api/protected/enrollment'&&method==='GET')return json({status:active?'active':'pending',declaredAge:record.declared_age,wording:record.declaration_text,version:record.declaration_version,acceptedAt:record.declared_at,verifiedAge:active});
 if(path==='/api/export'&&method==='GET'){
  const own=member?{profile:await first(db,'SELECT display_name,bio,avatar FROM protected_members m LEFT JOIN protected_teen_profiles p ON p.id=m.id WHERE m.id=?',member.id),photo:await first(db,'SELECT png,status,created_at FROM protected_photos WHERE member=?',member.id),posts:(await db.prepare('SELECT id,body,created FROM protected_teen_posts WHERE author=?').bind(member.id).all()).results,messages:(await db.prepare('SELECT id,body,created FROM protected_teen_messages WHERE author=?').bind(member.id).all()).results}:null;
  return json({exported:new Date().toISOString(),protectedEnrollment:{status:active?'active':'pending',declaredAge:record.declared_age,wording:record.declaration_text,version:record.declaration_version,acceptedAt:record.declared_at,verifiedAge:active},protectedData:own});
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
  const invites=moderation?await rows(db,'SELECT id,sponsor,status,created_at,expires_at FROM protected_invites ORDER BY created_at DESC LIMIT 100'):await rows(db,'SELECT id,status,created_at,expires_at FROM protected_invites WHERE sponsor=? ORDER BY created_at DESC LIMIT 30',me.id);
  return json({invites,signupOpen:control.allow_signup});
 }
 if(request.method!=='POST')return err('Method not allowed.',405);
 const d=await body(request);
 if(!moderation){
  if(Object.keys(d).length!==1||d.action!=='request')return err('Only a request without recipient information is accepted.');
  await first(db,"SELECT pg_advisory_xact_lock(hashtextextended('teen-request:'||?,0))",me.id);
  const added=await first(db,"INSERT INTO protected_invites(id,sponsor,status,expires_at) SELECT ?,?,'pending',clock_timestamp()+interval '7 days' WHERE (SELECT count(*) FROM protected_invites WHERE sponsor=? AND created_at>clock_timestamp()-interval '1 day')<3 RETURNING id",crypto.randomUUID(),me.id,me.id);
  return added?json({id:added.id,status:'pending'},201):err('Daily invitation request limit reached.',429);
 }
 if(typeof d.id!=='string'||!['approve','reject','revoke'].includes(d.action)||Object.keys(d).some(k=>!['action','id'].includes(k)))return err('Invalid invitation review.');
 if(d.action==='approve'){
  if(!control.allow_signup)return err('Protected registration is not enabled.',403);
  const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
  const issued=await first(db,"UPDATE protected_invites SET status='issued',digest=?,expires_at=clock_timestamp()+interval '1 day' WHERE id=? AND status='pending' AND expires_at>clock_timestamp() AND signup_link_creator_eligible(sponsor) RETURNING id,expires_at",await protectedHash(secret),d.id);
  return issued?json({id:issued.id,status:'issued',secret,expiresAt:issued.expires_at}):err('Invitation unavailable.',409);
 }
 const status=d.action==='reject'?'rejected':'revoked';
 const changed=await first(db,"UPDATE protected_invites SET status=?,digest=NULL WHERE id=? AND (status='pending' OR (status='issued' AND ?='revoked')) RETURNING id",status,d.id,status);
 return changed?json({status}):err('Invitation unavailable.',409);
}
