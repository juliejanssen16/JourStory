const collabJson=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'cache-control':'no-store','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff','x-robots-tag':'noindex,nofollow'}});
const collabErr=(error,status=400)=>collabJson({error},status);
const collabFirst=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const collabRows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
const collabRun=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const collabId=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
export async function collabCleanup(db){
 await collabRun(db,'DELETE FROM post_collaborations c WHERE (c.accepted_at IS NULL AND c.expires<=?) OR NOT collab_eligible(c.post,c.creator,c.collaborator,c.revision)',Date.now());
}
export async function collabExport(db,id){
 return collabRows(db,'SELECT id,post,creator,collaborator,revision,created,expires,accepted_at FROM post_collaborations c WHERE (creator=? OR collaborator=?) AND (accepted_at IS NOT NULL OR expires>?) AND collab_eligible(c.post,c.creator,c.collaborator,c.revision)',id,id,Date.now());
}
async function collabList(db,id){
 return collabRows(db,`SELECT c.id,c.post,c.creator,c.collaborator,c.revision,c.created,c.expires,c.accepted_at,p.handle,p.display_name,p.color,profile_verified(p.id) AS verified
 FROM post_collaborations c JOIN profiles p ON p.id=CASE WHEN c.creator=? THEN c.collaborator ELSE c.creator END
 WHERE (c.creator=? OR c.collaborator=?) AND (c.accepted_at IS NOT NULL OR c.expires>?) AND collab_eligible(c.post,c.creator,c.collaborator,c.revision)
 ORDER BY c.created DESC LIMIT 100`,id,id,id,Date.now());
}
async function collabCandidates(db,post,id){
 return collabRows(db,`SELECT p.id,p.handle,p.display_name,p.color,profile_verified(p.id) AS verified FROM profiles p
 WHERE collab_eligible(?,?,p.id,?) ORDER BY p.handle LIMIT 100`,post.id,id,post.revision);
}
export async function collabRoute(request,env,me,{body,lockPair,limited}){
 const db=env.DB,id=me.id,path=new URL(request.url).pathname,method=request.method;
 if(path==='/api/collab-posts'&&method==='GET')return collabJson({items:env.JOURSTORY_COMMUNITY_PAUSED?[]:await collabList(db,id)});
 const match=path.match(/^\/api\/collab-posts\/([a-f0-9-]{36})$/);
 if(!match)return collabErr('Not found.',404);
 const postId=match[1];
 // Every detail/decision is restricted to the original owner or the exact
 // current invitation's recipient. Hidden/expired/revoked content fails closed.
 const post=await collabFirst(db,'SELECT p.id,p.author,p.revision,p.audience,p.hidden,(p.sensitive OR EXISTS(SELECT 1 FROM profiles u WHERE u.id=p.author AND u.sensitive_profile)) AS sensitive FROM posts p WHERE p.id=?',postId);
 let record=await collabFirst(db,'SELECT * FROM post_collaborations WHERE post=?',postId);
 if(!post||(post.sensitive&&!record)||(post.author!==id&&record?.collaborator!==id))return collabErr('Collaboration unavailable.',404);
 if(method==='GET'){
  if(env.JOURSTORY_COMMUNITY_PAUSED||!await collabFirst(db,'SELECT 1 WHERE collab_open()'))return collabErr('Collaborations are available in the private beta.',403);
  if(!await collabFirst(db,'SELECT 1 WHERE post_visible(?,?)',id,postId))return collabErr('Collaboration unavailable.',404);
  const own=post.author===id,active=record&&(record.accepted_at!=null||record.expires>Date.now())&&await collabFirst(db,'SELECT 1 WHERE collab_eligible(?,?,?,?)',record.post,record.creator,record.collaborator,record.revision);
  if(!own&&!active)return collabErr('Collaboration unavailable.',404);
  const item=active?await collabFirst(db,`SELECT c.id,c.post,c.creator,c.collaborator,c.revision,c.created,c.expires,c.accepted_at,p.handle,p.display_name,p.color,profile_verified(p.id) AS verified FROM post_collaborations c JOIN profiles p ON p.id=CASE WHEN c.creator=? THEN c.collaborator ELSE c.creator END WHERE c.id=? AND (c.creator=? OR c.collaborator=?) AND collab_eligible(c.post,c.creator,c.collaborator,c.revision)`,id,record.id,id,id):null;
  if(!own&&!item)return collabErr('Collaboration unavailable.',404);
  const audio=await collabFirst(db,'SELECT collab_voice_attached(?) AS present',postId);
  return collabJson({own,revision:post.revision,audience:post.audience,sensitive:!!post.sensitive,hasVoice:!!audio?.present,item,candidates:own&&!active&&!post.sensitive?await collabCandidates(db,post,id):[]});
 }
 if(method!=='POST')return collabErr('Not found.',404);
 const d=await body(request),action=d.action;
 if(!['invite','accept','remove'].includes(action))return collabErr('Choose a collaboration action.');
 if(action==='invite'){
  if(post.author!==id||!collabId(d.peer)||d.peer===id||d.reviewed!==true||!Number.isSafeInteger(d.revision))return collabErr('Only the original author can invite a reviewed mutual follower.',403);
  if(env.JOURSTORY_COMMUNITY_PAUSED)return collabErr('Collaborations unavailable.',403);
  await lockPair(db,id,d.peer);
 }else{
  if(!record||!collabId(d.inviteId)||d.inviteId!==record.id)return collabErr('This invitation changed or is unavailable.',409);
  await lockPair(db,record.creator,record.collaborator);
 }
 // Lock original post and then the relationship row. Edits/audience changes
 // and moderation detach consent atomically in their DB triggers.
 const locked=await collabFirst(db,'SELECT p.id,p.author,p.revision,p.audience,p.hidden,(p.sensitive OR EXISTS(SELECT 1 FROM profiles u WHERE u.id=p.author AND u.sensitive_profile)) AS sensitive FROM posts p WHERE p.id=? FOR UPDATE',postId);
 if(!locked||(locked.sensitive&&action!=='remove'))return collabErr('Sensitive posts cannot start or accept a collaboration.',404);
 record=await collabFirst(db,'SELECT * FROM post_collaborations WHERE post=? FOR UPDATE',postId);
 if(action==='remove'){
  if(!record||record.id!==d.inviteId||![record.creator,record.collaborator].includes(id))return collabErr('This invitation changed or is unavailable.',409);
  await collabRun(db,'DELETE FROM post_collaborations WHERE id=?',record.id);return collabJson({removed:true});
 }
 if(action==='invite'){
  if(locked.author!==id||locked.revision!==d.revision||!await collabFirst(db,'SELECT 1 WHERE collab_eligible(?,?,?,?)',postId,id,d.peer,locked.revision))return collabErr('Choose a mutual approved follower who can already view this exact post.',409);
  if(record&&(record.accepted_at!=null||record.expires>Date.now()))return collabErr('Remove the current collaboration before inviting someone else.',409);
  if(await limited(db,id,'collab-invite',10))return collabErr('Please wait before inviting more collaborators.',429);
  if(record)await collabRun(db,'DELETE FROM post_collaborations WHERE id=?',record.id);
  const invite=crypto.randomUUID(),created=Date.now();
  await collabRun(db,'INSERT INTO post_collaborations(id,post,creator,collaborator,revision,created,expires) VALUES(?,?,?,?,?,?,?)',invite,postId,id,d.peer,locked.revision,created,created+604800000);
  await collabRun(db,'INSERT INTO notices(id,target,actor,kind,post,created) VALUES(?,?,?,?,?,?)',crypto.randomUUID(),d.peer,id,'collab-invite',postId,created);
  return collabJson({id:invite,pending:true},201);
 }
 if(env.JOURSTORY_COMMUNITY_PAUSED||!record||record.id!==d.inviteId||record.collaborator!==id||record.accepted_at!=null||record.expires<=Date.now()||d.reviewed!==true||!Number.isSafeInteger(d.revision)||d.revision!==record.revision||d.revision!==locked.revision||!await collabFirst(db,'SELECT 1 WHERE collab_eligible(?,?,?,?)',record.post,record.creator,record.collaborator,record.revision))return collabErr('Review the exact current invitation. The intended recipient must accept before it expires.',409);
 await collabRun(db,'UPDATE post_collaborations SET accepted_at=? WHERE id=?',Date.now(),record.id);
 return collabJson({accepted:true});
}
