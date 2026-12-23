// Private foreground availability; no last-seen timestamps or historical events.
const presenceLeaseMs=4*60*1000;
const presenceRead=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const presenceRows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
const presenceWrite=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const presenceJson=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'cache-control':'no-store','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff','x-robots-tag':'noindex,nofollow'}});
export function presenceOwn(p){return {enabled:!!p.presence_enabled,noticed:!!p.presence_notice_seen}}
export async function presenceCleanup(db){await presenceWrite(db,'DELETE FROM online_presence WHERE expires<=?',Date.now())}
export async function presenceStop(db,id){await presenceRead(db,'SELECT id FROM profiles WHERE id=? FOR UPDATE',id);await presenceWrite(db,'DELETE FROM online_presence WHERE profile_id=?',id)}
export async function presenceRoute(request,env,me,terms,{body}){
 const db=env.DB,id=me.id,path=new URL(request.url).pathname;
 if(path==='/api/presence/preference'&&request.method==='POST'){
  const d=await body(request);
  if(typeof d.enabled!=='boolean'||d.noticeReviewed!==true)return presenceJson({error:'Review the online status notice before choosing.'},400);
  if(d.enabled&&!await presenceAvailable(env,me,terms))return presenceJson({error:'Online status is available only in the invited adult beta.'},403);
  await presenceWrite(db,'UPDATE profiles SET presence_enabled=?,presence_notice_seen=true WHERE id=?',d.enabled,id);
  if(!d.enabled)await presenceStop(db,id);
  return presenceJson({enabled:d.enabled,noticed:true});
 }
 if(path!=='/api/presence/sync'||request.method!=='POST')return presenceJson({error:'Not found.'},404);
 if(!await presenceAvailable(env,me,terms))return presenceJson({available:false,peers:[]});
 const d=await body(request);
 if(d.active!==true)return presenceJson({error:'Expected a foreground refresh.'},400);
 const at=Date.now();
 // Serialize the preference and lease operation with changes in Settings,
 // and let the database enforce the current account/visibility gates.
 const own=await presenceRead(db,'SELECT presence_enabled,presence_notice_seen FROM profiles WHERE id=? FOR UPDATE',id);
 if(own?.presence_enabled&&own.presence_notice_seen){
  await presenceWrite(db,`INSERT INTO online_presence(profile_id,expires) SELECT p.id,? FROM profiles p
   WHERE p.id=? AND p.presence_enabled AND p.presence_notice_seen AND p.age_confirmed=1 AND p.accepted_version=? AND member_visible(p.id,p.id)
   ON CONFLICT(profile_id) DO UPDATE SET expires=excluded.expires WHERE online_presence.expires<=?`,at+presenceLeaseMs,id,terms,at+presenceLeaseMs-90000);
 }
 // Every returned person is a currently approved mutual follower, opted in
 // and notified, adult, terms-current, and visible in both directions. The
 // timestamp never leaves the server; paused/block/unfollow fail closed.
 const peers=await presenceRows(db,`SELECT p.id,p.handle,p.display_name,p.color,profile_verified(p.id) AS verified,(p.avatar_key IS NOT NULL) AS has_avatar,
  EXISTS(SELECT 1 FROM online_presence live WHERE live.profile_id=p.id AND live.expires>?) AS online
  FROM profiles p WHERE p.id<>? AND p.presence_enabled AND p.presence_notice_seen AND p.age_confirmed=1 AND p.accepted_version=?
  AND approved_viewer(?,p.id) AND approved_viewer(p.id,?) ORDER BY p.handle LIMIT 250`,at,id,terms,id,id);
 // Opportunistic clean-up is bounded by the 250-member private beta and also
 // runs through the existing retention worker. No extra scheduled service.
 await presenceCleanup(db);
 return presenceJson({available:true,peers,preference:presenceOwn(own||me)});
}
async function presenceAvailable(env,me,terms){
 if(!me||me.age_confirmed!==1||me.accepted_version!==terms||env.JOURSTORY_COMMUNITY_PAUSED)return false;
 const d=await presenceRead(env.DB,'SELECT mode,instant_operated,community_paused,member_visible(?,?) AS visible FROM signup_control WHERE slot=1',me.id,me.id);
 return !!d&&d.mode!=='public'&&!d.instant_operated&&!d.community_paused&&!!d.visible;
}
