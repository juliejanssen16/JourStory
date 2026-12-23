const mtFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
const mtRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[];
const mtRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const mtId=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const mtReply=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private,no-store'}});
export function mentionHandles(text){
 const matches=String(text||'').matchAll(/(^|[^a-z0-9_@.])@([a-z0-9_]{3,24})(?![a-z0-9_])/gi);
 return [...new Set([...matches].map(m=>m[2].toLowerCase()))].slice(0,5);
}
export async function syncMentions(db,actor,kind,ref,text,post=null,comment=null,groupMessage=null){
 const keys=mentionHandles(text),t=Date.now();
 // Deactivate removed tags but retain unique history for the same source, so editing
 // a post repeatedly cannot repeatedly alert a previously mentioned member.
 await mtRun(db,'UPDATE content_mentions SET active=false WHERE kind=? AND ref=? AND actor=?',kind,ref,actor);
 for(const handle of keys){
  const target=await mtFirst(db,'SELECT p.id,p.handle FROM profiles p WHERE lower(p.handle)=? AND p.id<>? AND p.age_confirmed=1 AND p.accepted_version=(SELECT policy_version FROM signup_control WHERE slot=1) AND member_visible(?,p.id) AND ( ?=\'group\' OR approved_viewer(?,p.id) OR approved_viewer(p.id,?) ) AND mention_source_visible(p.id,?,?,?,?,?)',handle,actor,actor,kind,actor,actor,kind,post,comment,groupMessage,actor);
  if(!target)continue;
  const mid=crypto.randomUUID(),inserted=await mtFirst(db,'INSERT INTO content_mentions(id,actor,target,handle,kind,post,comment_id,group_message,repost_actor,ref,created) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(kind,ref,actor,target) DO NOTHING RETURNING id',mid,actor,target.id,target.handle,kind,post,comment,groupMessage,kind==='repost'?actor:null,ref,t);
  if(!inserted){await mtRun(db,'UPDATE content_mentions SET active=true,handle=? WHERE kind=? AND ref=? AND actor=? AND target=?',target.handle,kind,ref,actor,target.id);continue}
  const limits=await mtFirst(db,'SELECT count(*) AS total,count(*) FILTER(WHERE target=?) AS personal FROM notices WHERE actor=? AND mention_id IS NOT NULL AND created>?',target.id,actor,t-3600000);
  if(Number(limits.total)>=25||Number(limits.personal)>=5)continue;
  await mtRun(db,'INSERT INTO notices(id,target,actor,kind,post,comment_id,created,mention_id) VALUES(?,?,?,?,?,?,?,?)',crypto.randomUUID(),target.id,actor,'mention-'+kind,post,comment,t,mid);
 }
}
export async function mentionMaps(db,viewer,kind,refs){
 if(!refs.length)return [];
 return mtRows(db,'SELECT m.ref,m.actor,m.target AS id,m.handle FROM content_mentions m WHERE m.kind=? AND m.ref IN ('+refs.map(()=>'?').join(',')+') AND mention_visible(?,m.id) ORDER BY m.handle,m.target',kind,...refs,viewer);
}
export function attachMentions(items,maps){for(const x of items)x.mentions=maps.filter(m=>m.ref===x.id).map(({id,handle})=>({id,handle}));return items}
export async function mentionSuggestions(request,db,me){
 const q=new URL(request.url).searchParams,scope=q.get('scope'),ref=q.get('ref'),prefix=(q.get('q')||'').toLowerCase(),id=me.id;
 if(!['post','edit','comment','repost','group'].includes(scope)||!/^[a-z0-9_]{0,24}$/.test(prefix))return mtReply({people:[]});
 const filter='p.id<>? AND p.age_confirmed=1 AND p.accepted_version=(SELECT policy_version FROM signup_control WHERE slot=1) AND member_visible(?,p.id) AND left(lower(p.handle),?)=?';
 let sql='SELECT p.id,p.handle,CASE WHEN approved_viewer(?,p.id) THEN p.display_name ELSE p.handle END AS display_name FROM profiles p WHERE '+filter,params=[id,id,id,prefix.length,prefix];
 if(scope==='group'){
  if(!mtId(ref)||!me.dm_enabled)return mtReply({people:[]});
  sql+=" AND EXISTS(SELECT 1 FROM chat_groups g JOIN chat_group_members a ON a.group_id=g.id JOIN chat_group_members b ON b.group_id=g.id WHERE g.id=? AND g.opened IS NOT NULL AND g.closed_at IS NULL AND a.profile_id=? AND a.accepted_at IS NOT NULL AND b.profile_id=p.id AND b.accepted_at IS NOT NULL AND group_roster_eligible(g.id) AND EXISTS(SELECT 1 FROM dm_control d CROSS JOIN signup_control c WHERE d.enabled AND d.reviewed_at IS NOT NULL AND c.mode='invite' AND NOT c.instant_operated AND NOT c.community_paused))";params.push(ref,id);
 }else{
  sql+=' AND (approved_viewer(?,p.id) OR approved_viewer(p.id,?))';params.push(id,id);
  if(scope==='post'){
   if(q.get('audience')==='selected'){
    const selected=[...new Set((q.get('recipients')||'').split(',').filter(mtId))].slice(0,100);if(!selected.length)return mtReply({people:[]});
    sql+=' AND p.id IN ('+selected.map(()=>'?').join(',')+')';params.push(...selected);
   }
   sql+=' AND approved_viewer(p.id,?)';params.push(id);
  }else if(scope==='edit'){
   if(!mtId(ref)||!await mtFirst(db,'SELECT 1 FROM posts WHERE id=? AND author=? AND hidden=0',ref,id))return mtReply({people:[]});
   sql+=' AND post_visible(p.id,?)';params.push(ref);
  }else if(scope==='comment'){
   if(!mtId(ref)||!await mtFirst(db,'SELECT 1 WHERE post_visible(?,?)',id,ref))return mtReply({people:[]});
   sql+=' AND post_visible(p.id,?)';params.push(ref);
  }else{
   if(!mtId(ref)||!await mtFirst(db,'SELECT 1 FROM reels WHERE post=? AND repost_allowed AND post_visible(?,post)',ref,id))return mtReply({people:[]});
   sql+=' AND approved_viewer(p.id,?) AND post_visible(p.id,?)';params.push(id,ref);
  }
 }
 return mtReply({people:await mtRows(db,sql+' ORDER BY p.handle LIMIT 12',...params)});
}
