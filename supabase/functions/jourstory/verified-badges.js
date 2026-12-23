const verifiedJson=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'cache-control':'no-store','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff','x-robots-tag':'noindex,nofollow'}});
const verifiedFirst=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const verifiedRows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
const verifiedRun=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const verifiedId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
export function verifiedOwner(identity,env,admin){return !!(admin&&identity?.emailConfirmed&&env.OWNER_EMAIL&&identity.email?.toLowerCase()===env.OWNER_EMAIL.toLowerCase())}
export async function verifiedCleanup(db){await verifiedRun(db,'DELETE FROM profile_verification_actions WHERE created<=?',Date.now()-90*86400000)}
export async function verifiedRoute(request,env,me,terms,owner,{body}){
 if(!owner||!me)return verifiedJson({error:'Only the verified JourStory owner can manage badges.'},403);
 const db=env.DB;
 if(request.method==='GET'){
  const people=await verifiedRows(db,`SELECT p.id,p.handle,p.display_name,p.color,profile_verified(p.id) AS verified,
   EXISTS(SELECT 1 FROM site_admin a WHERE a.slot=1 AND a.auth_id=p.auth_id) AS owner,
   EXISTS(SELECT 1 FROM profile_verifications v WHERE v.profile_id=p.id) AS granted,
   (p.age_confirmed=1 AND p.accepted_version=? AND member_visible(p.id,p.id)) AS eligible
   FROM profiles p ORDER BY lower(p.handle) LIMIT 100`,terms);
  const log=await verifiedRows(db,`SELECT l.id,l.profile_id,l.action,l.created,target.handle AS target_handle,actor.handle AS actor_handle
    FROM profile_verification_actions l JOIN profiles target ON target.id=l.profile_id JOIN profiles actor ON actor.id=l.actor
    WHERE l.created>? ORDER BY l.created DESC,l.id DESC LIMIT 100`,Date.now()-90*86400000);
  return verifiedJson({people,log});
 }
 if(request.method!=='POST')return verifiedJson({error:'Not found.'},404);
 const d=await body(request);
 if(!verifiedId(d.profileId)||typeof d.active!=='boolean'||d.confirmed!==true)return verifiedJson({error:'Choose a member and confirm the badge change.'},400);
 const target=await verifiedFirst(db,`SELECT p.id,EXISTS(SELECT 1 FROM site_admin a WHERE a.slot=1 AND a.auth_id=p.auth_id) AS owner,
  (p.age_confirmed=1 AND p.accepted_version=? AND member_visible(p.id,p.id)) AS eligible FROM profiles p WHERE p.id=? FOR UPDATE`,terms,d.profileId);
 if(!target)return verifiedJson({error:'Member unavailable.'},404);
 if(target.owner)return verifiedJson({error:'The owner badge is automatic and cannot be manually changed.'},409);
 if(d.active&&!target.eligible)return verifiedJson({error:'Only active eligible beta members can receive a badge.'},403);
 const time=Date.now();
 const changed=d.active?await verifiedRun(db,'INSERT INTO profile_verifications(profile_id,granted_by,granted_at) VALUES(?,?,?) ON CONFLICT(profile_id) DO NOTHING',target.id,me.id,time):await verifiedRun(db,'DELETE FROM profile_verifications WHERE profile_id=?',target.id);
 if(changed.meta?.changes)await verifiedRun(db,'INSERT INTO profile_verification_actions(id,profile_id,actor,action,created) VALUES(?,?,?,?,?)',crypto.randomUUID(),target.id,me.id,d.active?'grant':'revoke',time);
 return verifiedJson({verified:d.active,changed:!!changed.meta?.changes});
}
