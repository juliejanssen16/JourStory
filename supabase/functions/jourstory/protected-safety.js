import {protectedPhotoReview} from './protected-photo.js';
const protectedCleanAdultText=s=>typeof s==='string'&&s===s.normalize('NFKC').trim()&&s.length>0&&[...s].length<=500&&!/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f]/u.test(s)&&!/@|https?:|www\.|(?:\b[a-z0-9-]+\.)+[a-z]{2,}\b|\b[a-z0-9-]+\s*\[?dot\]?\s*(?:com|nl|net|org|io|gg)\b|(?:\d[\s()+.\-]*){7,}|(?:snapchat|telegram|discord|whats\s*app|instagram|signal)\s*[:=]/i.test(s);
const protectedAdultVisible="p.audience='global' AND p.hidden=0 AND NOT p.sensitive AND NOT EXISTS(SELECT 1 FROM profiles u WHERE u.id=p.author AND u.sensitive_profile) AND p.image_key IS NULL AND p.gif_id IS NULL AND NOT EXISTS(SELECT 1 FROM reels r WHERE r.post=p.id) AND NOT EXISTS(SELECT 1 FROM voice_notes v WHERE v.post=p.id) AND NOT EXISTS(SELECT 1 FROM post_collaborations c WHERE c.post=p.id) AND NOT EXISTS(SELECT 1 FROM polls q WHERE q.post=p.id) AND NOT EXISTS(SELECT 1 FROM quote_reposts q WHERE q.post=p.id)";
// Snapshot validity is rechecked on every read so editing, changing the audience,
// attaching media, deleting or withdrawing profile consent immediately revokes exposure.
export async function protectedReviewedPosts(db,member,{rows,json}){
 const safe=await rows(db,`SELECT s.snapshot FROM protected_safe_posts s JOIN posts p ON p.id=s.post JOIN protected_safe_profiles f ON f.owner=p.author AND f.requested
 WHERE s.status='approved' AND s.revision=p.revision AND s.snapshot=p.body AND ${protectedAdultVisible} AND signup_link_creator_eligible(p.author)
 AND protected_social_teen(?) ORDER BY s.reviewed_at DESC LIMIT 50`,member);
 return json({posts:safe.filter(x=>protectedCleanAdultText(x.snapshot)).map(x=>({text:x.snapshot}))});
}
export async function protectedSafetyRoute(request,env,me,owner,{first,rows,run,json,err,body}){
 const path=new URL(request.url).pathname,db=env.DB;
 const moderation=path.startsWith('/api/moderation/');
 if(moderation&&!owner)return err('Owner access required.',403);
 if(!await first(db,'SELECT 1 WHERE signup_link_creator_eligible(?)',me.id))return err('Membership unavailable.',403);
 if(path==='/api/moderation/teen-photos')return protectedPhotoReview(request,env,{first,rows,run,json,err,body});
 if(path==='/api/teen-safe/profile'){
  if(request.method==='GET'){const row=await first(db,'SELECT requested FROM protected_safe_profiles WHERE owner=?',me.id);return json({requested:!!row?.requested})}
  if(request.method!=='POST')return err('Method unavailable.',405);
  const d=await body(request);if(typeof d.requested!=='boolean'||Object.keys(d).length!==1)return err('Choose whether to request child-safe review.');
  if(d.requested&&me.sensitive_profile)return err('Turn off the sensitive-profile warning before asking for child-safe review.',409);
  await run(db,'INSERT INTO protected_safe_profiles(owner,requested) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET requested=excluded.requested',me.id,d.requested);
  if(!d.requested)await run(db,"UPDATE protected_safe_posts SET status='revoked' WHERE post IN (SELECT id FROM posts WHERE author=?)",me.id);
  return json({requested:d.requested});
 }
 if(path==='/api/teen-safe/posts'){
  if(request.method==='GET')return json({posts:await rows(db,'SELECT p.id,p.body,p.revision,p.audience,s.status FROM posts p LEFT JOIN protected_safe_posts s ON s.post=p.id AND p.revision=s.revision AND p.body=s.snapshot WHERE p.author=? AND NOT p.sensitive AND NOT EXISTS(SELECT 1 FROM profiles u WHERE u.id=p.author AND u.sensitive_profile) ORDER BY p.created DESC LIMIT 50',me.id)});
  if(request.method!=='POST')return err('Method unavailable.',405);
  const d=await body(request);if(typeof d.id!=='string'||typeof d.requested!=='boolean'||Object.keys(d).some(k=>!['id','requested'].includes(k)))return err('Choose the post and review request.');
  const p=await first(db,'SELECT id FROM posts WHERE id=? AND author=?',d.id,me.id);
  if(!p)return err('Post unavailable.',404);
  if(!d.requested){await run(db,"UPDATE protected_safe_posts SET status='revoked' WHERE post=?",d.id);return json({status:'revoked'})}
  const source=await first(db,`SELECT p.revision,p.body FROM posts p WHERE p.id=? AND p.author=? AND ${protectedAdultVisible} AND EXISTS(SELECT 1 FROM protected_safe_profiles WHERE owner=p.author AND requested)`,d.id,me.id);
  if(!source||!protectedCleanAdultText(source.body))return err('Only plain-text global posts without contact information can be reviewed. Opt in on your profile first.',409);
  await run(db,"INSERT INTO protected_safe_posts(post,revision,snapshot,status) VALUES(?,?,?,'pending') ON CONFLICT(post) DO UPDATE SET revision=excluded.revision,snapshot=excluded.snapshot,status='pending',reviewed_at=NULL",d.id,source.revision,source.body);
  return json({status:'pending'});
 }
 if(path==='/api/moderation/teen-safe'){
  if(request.method==='GET')return json({posts:await rows(db,`SELECT s.post AS id,s.revision,s.snapshot AS text,s.status,a.display_name AS author FROM protected_safe_posts s JOIN posts p ON p.id=s.post JOIN profiles a ON a.id=p.author WHERE s.revision=p.revision AND s.snapshot=p.body AND ${protectedAdultVisible} AND signup_link_creator_eligible(p.author) ORDER BY s.created_at DESC LIMIT 100`)});
  if(request.method!=='POST')return err('Method unavailable.',405);
  const d=await body(request);if(typeof d.id!=='string'||!Number.isInteger(d.revision)||!['approve','reject','revoke'].includes(d.action)||Object.keys(d).some(k=>!['id','revision','action'].includes(k)))return err('Choose an exact revision.');
  const row=await first(db,`SELECT s.snapshot,s.status FROM protected_safe_posts s JOIN posts p ON p.id=s.post JOIN protected_safe_profiles f ON f.owner=p.author AND f.requested WHERE s.post=? AND s.revision=? AND p.revision=s.revision AND p.body=s.snapshot AND ${protectedAdultVisible} AND signup_link_creator_eligible(p.author)`,d.id,d.revision);
  if(!row||!protectedCleanAdultText(row.snapshot)||(d.action!=='revoke'&&row.status!=='pending'))return err('The reviewed post has changed.',409);
  const status={approve:'approved',reject:'rejected',revoke:'revoked'}[d.action];
  await run(db,'UPDATE protected_safe_posts SET status=?,reviewed_at=clock_timestamp() WHERE post=? AND revision=?',status,d.id,d.revision);
  return json({status});
 }
 if(path==='/api/moderation/teen-reports'){
  if(request.method==='GET')return json({reports:await rows(db,"SELECT id,type,reason,evidence,reviewed,resolution FROM protected_teen_reports WHERE created>now()-interval '30 days' ORDER BY reviewed,created DESC LIMIT 100")});
  if(request.method!=='POST')return err('Method unavailable.',405);
  const d=await body(request);if(typeof d.id!=='string'||!['dismiss','remove','pause'].includes(d.action)||typeof d.reason!=='string'||d.reason.trim().length<3||d.reason.length>240)return err('Choose a decision and reason.');
  await first(db,"SELECT pg_advisory_xact_lock(794824)");
  const item=await first(db,"SELECT * FROM protected_teen_reports WHERE id=? AND NOT reviewed AND created>now()-interval '30 days' FOR UPDATE",d.id);if(!item)return err('Report unavailable.',404);
  if(d.action==='remove'){
   if(item.type==='post')await run(db,'DELETE FROM protected_teen_posts WHERE id=? AND author=?',item.target,item.subject_id);
   else if(item.type==='message')await run(db,'DELETE FROM protected_teen_messages WHERE id=? AND author=?',item.target,item.subject_id);
   else return err('Choose pause for a reported profile.');
  }else if(d.action==='pause')await run(db,'UPDATE protected_members SET active=false WHERE id=?',item.subject_id);
  await run(db,'UPDATE protected_teen_reports SET reviewed=true,resolution=? WHERE id=?',d.action+': '+d.reason.trim(),d.id);
  return json({ok:true});
 }
 return null;
}
