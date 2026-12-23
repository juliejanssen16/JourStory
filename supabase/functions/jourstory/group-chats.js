import {syncMentions,mentionMaps,attachMentions} from './mentions.js';
/* Private fixed-roster groups. */
const gcIcons=new Set(['heart','flower','star','moon','sparkle','coffee','rainbow','friends']);
const gcId=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const gcDay=86400000;
const gcReactionEmojis=new Set(['❤️','👍','🥰','😊','😂','😮','😢']);
const gcFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
const gcRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[];
const gcRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const gcReply=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private,no-store','x-content-type-options':'nosniff'}});
const gcError=(s,n=400)=>gcReply({error:s},n);
const gcText=(v,n)=>typeof v==='string'&&v.trim().length<=n?v.trim():null;
const gcLinks=/https?:\/\/|www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|nl|io|gg)\b/i;
const gcRosterHash=ids=>[...ids].sort().join(',');
async function gcLockPairs(db,ids){
 const sorted=[...ids].sort();
 for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length;j++)
  await gcFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended(least(?,?) || ':' || greatest(?,?),0))",sorted[i],sorted[j],sorted[i],sorted[j]);
}
async function gcGate(db,env){
 const g=await gcFirst(db,"SELECT d.enabled,d.reviewed_at,c.mode,c.instant_operated,c.community_paused FROM dm_control d CROSS JOIN signup_control c WHERE d.slot=1 AND c.slot=1");
 return !!g?.enabled&&!!g.reviewed_at&&g.mode==='invite'&&!g.instant_operated&&!g.community_paused&&!env.JOURSTORY_COMMUNITY_PAUSED;
}
async function gcLimit(db,id,kind,cap,period=3600000){
 const bucket=Math.floor(Date.now()/period)*period;
 return !(await gcFirst(db,'INSERT INTO interaction_limits(actor,kind,bucket,hits) VALUES(?,?,?,1) ON CONFLICT(actor,kind,bucket) DO UPDATE SET hits=interaction_limits.hits+1 WHERE interaction_limits.hits<? RETURNING hits',id,kind,bucket,cap));
}
async function gcSignal(db,env,ids){
 if(!env.DM_SIGNAL)return;
 for(const id of new Set(ids)){const p=await gcFirst(db,'SELECT auth_id FROM profiles WHERE id=?',id);if(p)env.DM_SIGNAL(p.auth_id)}
}
async function gcRoster(db,gid){
 return gcRows(db,'SELECT m.profile_id AS id,m.accepted_at,p.handle,p.display_name,p.color,profile_verified(p.id) AS verified FROM chat_group_members m JOIN profiles p ON p.id=m.profile_id WHERE m.group_id=? ORDER BY m.profile_id',gid);
}
async function gcGroup(db,id,gid){
 return gcFirst(db,'SELECT g.*,m.accepted_at,m.last_read,group_roster_eligible(g.id) AS eligible FROM chat_groups g JOIN chat_group_members m ON m.group_id=g.id WHERE g.id=? AND m.profile_id=?',gid,id);
}
const gcState=(g,t)=>g?.closed_at||!g?.eligible||(!g.opened&&g.invite_expires<=t)?'closed':g.opened?'active':'pending';
const gcSummary=(g,t)=>gcState(g,t)==='closed'?{id:g.id,state:'closed',closedAt:g.closed_at||null}:{id:g.id,name:g.name,icon:g.icon,state:gcState(g,t),created:g.created,inviteExpires:g.invite_expires,accepted:!!g.accepted_at,creator:g.creator,creatorOnly:!!g.creator_only,rosterSize:g.roster_size};
async function gcClose(db,env,gid,t,roster){await gcRun(db,'SELECT group_close(?,?)',gid,t);await gcSignal(db,env,roster.map(r=>r.id))}
async function gcLocked(db,id,gid){
 const initial=await gcGroup(db,id,gid);if(!initial)return null;
 const roster=await gcRoster(db,gid);await gcLockPairs(db,roster.map(r=>r.id));
 await gcFirst(db,'SELECT id FROM chat_groups WHERE id=? FOR UPDATE',gid);
 const g=await gcGroup(db,id,gid);return g?{g,roster:await gcRoster(db,gid)}:null;
}
async function gcReactionRows(db,viewer,gid,ids){
 if(!ids.length)return [];
 const rows=await gcRows(db,'SELECT r.message,r.emoji,count(*) AS count,bool_or(r.actor=?) AS selected FROM chat_group_reactions r JOIN chat_group_messages m ON m.id=r.message AND m.group_id=r.group_id JOIN chat_group_members u ON u.group_id=r.group_id AND u.profile_id=r.actor WHERE r.group_id=? AND r.message IN ('+ids.map(()=>'?').join(',')+') AND u.accepted_at IS NOT NULL AND m.hidden=0 AND m.expires>? GROUP BY r.message,r.emoji ORDER BY r.message,r.emoji',viewer,gid,...ids,Date.now());
 return rows.map(({message,emoji,count,selected})=>({message,emoji,count:Number(count),selected:!!selected}));
}
function gcReactionList(rows,mid){return rows.filter(r=>r.message===mid).map(({emoji,count,selected})=>({emoji,count,selected}));}
export async function groupCleanup(env){
 const db=env.DB,t=Date.now();
 await gcRun(db,'DELETE FROM chat_group_messages WHERE expires<=?',t);
 const expired=await gcRows(db,'SELECT id FROM chat_groups WHERE closed_at IS NULL AND opened IS NULL AND invite_expires<=? ORDER BY invite_expires LIMIT 100',t);
 for(const g of expired)await gcRun(db,'SELECT group_close(?,?)',g.id,t);
 await gcRun(db,'DELETE FROM chat_groups WHERE closed_at<=?',t-30*gcDay);
}
export async function groupExport(env,id){
 const db=env.DB,t=Date.now();
 return {groups:await gcRows(db,'SELECT g.id,g.name,g.icon,g.created,g.opened,g.closed_at,g.invite_expires,g.creator_only,m.accepted_at FROM chat_groups g JOIN chat_group_members m ON m.group_id=g.id WHERE m.profile_id=? ORDER BY g.created',id),
 messages:await gcRows(db,'SELECT m.id,m.group_id,m.author,m.body,m.gif_id,m.created,m.expires,m.hidden FROM chat_group_messages m JOIN chat_group_members u ON u.group_id=m.group_id JOIN chat_groups g ON g.id=m.group_id WHERE u.profile_id=? AND m.expires>? AND (m.author=? OR (g.opened IS NOT NULL AND g.closed_at IS NULL AND group_roster_eligible(g.id) AND m.hidden=0)) ORDER BY m.created',id,t,id),
 reactions:await gcRows(db,'SELECT r.message,r.group_id,r.emoji,r.created FROM chat_group_reactions r JOIN chat_group_messages m ON m.id=r.message AND m.group_id=r.group_id JOIN chat_groups g ON g.id=r.group_id WHERE r.actor=? AND m.hidden=0 AND m.expires>? AND g.opened IS NOT NULL AND g.closed_at IS NULL AND group_roster_eligible(g.id) ORDER BY r.created',id,t)};
}
export async function groupEraseAll(env,id){
 const db=env.DB,t=Date.now();
 for(const {group_id:gid} of await gcRows(db,'SELECT m.group_id FROM chat_group_members m JOIN chat_groups g ON g.id=m.group_id WHERE m.profile_id=? AND g.closed_at IS NULL ORDER BY m.group_id',id)){
  const locked=await gcLocked(db,id,gid);if(locked)await gcClose(db,env,gid,t,locked.roster);
 }
}
export async function groupReportTarget(env,me,messageId){
 const db=env.DB;
 if(!me.dm_enabled||!await gcGate(db,env))return null;
 const found=await gcFirst(db,'SELECT group_id FROM chat_group_messages WHERE id=? AND author<>?',messageId,me.id);
 if(!found)return null;
 const group=await gcLocked(db,me.id,found.group_id);
 if(!group||gcState(group.g,Date.now())!=='active'||!group.g.accepted_at)return null;
 return gcFirst(db,'SELECT * FROM chat_group_messages WHERE id=? AND group_id=? AND author<>? AND hidden=0 AND expires>? FOR UPDATE',messageId,found.group_id,me.id,Date.now());
}
export async function groupInbox(env,me){
 const db=env.DB,id=me.id,t=Date.now();
 if(!me.dm_enabled||!await gcGate(db,env))return [];
 const lists=await gcRows(db,'SELECT g.*,m.accepted_at,m.last_read,group_roster_eligible(g.id) AS eligible FROM chat_groups g JOIN chat_group_members m ON m.group_id=g.id WHERE m.profile_id=? AND (g.closed_at IS NULL OR g.closed_at>?) ORDER BY g.created DESC LIMIT 50',id,t-30*gcDay);
 const items=[];for(const g of lists){const item=gcSummary(g,t);if(item.state==='active')item.unread=Number((await gcFirst(db,'SELECT count(*) AS n FROM chat_group_messages WHERE group_id=? AND author<>? AND hidden=0 AND expires>? AND created>?',g.id,id,t,g.last_read)).n||0);items.push(item)}return items;
}
export async function groupChatRoute(request,env,me,terms,helpers){
 const db=env.DB,id=me.id,t=Date.now(),path=new URL(request.url).pathname,method=request.method;
 if(!me.dm_enabled||!await gcGate(db,env))return gcError('Group messaging is not enabled.',403);
 if(path==='/api/groups'&&method==='GET')return gcReply({groups:await groupInbox(env,me)});
 if(path==='/api/groups'&&method==='POST'){
  const d=await helpers.body(request),name=gcText(d.name,48);
  if(!name||gcLinks.test(name)||!gcIcons.has(d.icon)||d.reviewed!==true||d.privacyReviewed!==true||!Array.isArray(d.members)||d.members.length<2||d.members.length>7||d.members.some(x=>!gcId(x)||x===id)||new Set(d.members).size!==d.members.length)return gcError('Choose a group name, icon, 2–7 distinct friends, and confirm the privacy reminder.');
  const ids=[id,...d.members];await gcLockPairs(db,ids);
  if(!await gcGate(db,env))return gcError('Group messaging is not enabled.',403);
  for(const member of ids){
   if(!await gcFirst(db,'SELECT 1 FROM profiles p WHERE p.id=? AND p.dm_enabled AND p.age_confirmed=1 AND p.accepted_version=? AND member_visible(p.id,p.id)',member,terms))return gcError('Every group member must be eligible.',409);
   if(member!==id&&!await gcFirst(db,'SELECT 1 WHERE approved_viewer(?,?) AND approved_viewer(?,?)',id,member,member,id))return gcError('The creator must mutually follow every invited participant.',409);
   for(const other of ids)if(other!==member&&!await gcFirst(db,'SELECT 1 WHERE member_visible(?,?)',member,other))return gcError('A blocked or unavailable participant cannot join this group.',409);
  }
  for(const member of [...ids].sort()){
   await gcFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended('group-create:'||?,0))",member);
   if(Number((await gcFirst(db,'SELECT count(*) AS n FROM chat_groups g JOIN chat_group_members m ON m.group_id=g.id WHERE m.profile_id=? AND g.closed_at IS NULL AND (g.opened IS NOT NULL OR g.invite_expires>?)',member,t)).n)>=20)return gcError('One participant has reached the group limit.',429);
  }
  if(await gcLimit(db,id,'group-create',5))return gcError('Too many group invitations. Try again later.',429);
  const gid=crypto.randomUUID();await gcRun(db,'INSERT INTO chat_groups(id,creator,name,icon,roster_size,created,invite_expires,creator_only) VALUES(?,?,?,?,?,?,?,true)',gid,id,name,d.icon,ids.length,t,t+7*gcDay);
  for(const member of ids)await gcRun(db,'INSERT INTO chat_group_members(group_id,profile_id,accepted_at) VALUES(?,?,?)',gid,member,member===id?t:null);
  await gcSignal(db,env,ids);return gcReply({id:gid},201);
 }
 const route=path.match(/^\/api\/groups\/([a-f0-9-]{36})(?:\/(accept|leave|send|read|delete-message|reaction))?$/);
 if(!route)return gcError('Not found.',404);
 const [,gid,action]=route;
 if(!action&&method==='GET'){
  const g=await gcGroup(db,id,gid);if(!g)return gcError('Group unavailable.',404);
  const summary=gcSummary(g,t);
  if(summary.state==='closed')return gcReply({group:summary,roster:[],messages:[]});
  const roster=await gcRoster(db,gid),messages=summary.state==='active'&&g.accepted_at?await gcRows(db,'SELECT id,author,body,gif_id,created,expires FROM chat_group_messages WHERE group_id=? AND expires>? AND hidden=0 ORDER BY created DESC,id DESC LIMIT 100',gid,t):[];
  attachMentions(messages,await mentionMaps(db,id,'group',messages.map(m=>m.id)));
  const reactions=await gcReactionRows(db,id,gid,messages.map(m=>m.id));
  for(const m of messages)m.reactions=gcReactionList(reactions,m.id);
  const fresh=await gcGroup(db,id,gid);if(gcState(fresh,Date.now())==='closed')return gcReply({group:{id:gid,state:'closed'},roster:[],messages:[]});
  if(summary.state!==gcState(fresh,Date.now()))return gcError('Group changed. Refresh and try again.',409);
  return gcReply({group:summary,roster,messages:messages.reverse(),rosterKey:gcRosterHash(roster.map(x=>x.id))});
 }
 if(method!=='POST'||!action)return gcError('Not found.',404);
 const d=await helpers.body(request),locked=await gcLocked(db,id,gid);
 if(!locked)return gcError('Group unavailable.',404);
 const {g,roster}=locked,state=gcState(g,Date.now());
 if(state==='closed')return gcError('Group unavailable.',404);
 if(action==='leave'){if(d.confirm!==true)return gcError('Confirm closing this group for everyone.');await gcClose(db,env,gid,Date.now(),roster);return gcReply({ok:true})}
 if(!await gcGate(db,env))return gcError('Group messaging is not enabled.',403);
 if(action==='accept'){
  if(state!=='pending'||d.reviewed!==true||d.rosterKey!==gcRosterHash(roster.map(x=>x.id)))return gcError('Review the exact group roster before accepting.',409);
  await gcRun(db,'UPDATE chat_group_members SET accepted_at=COALESCE(accepted_at,?) WHERE group_id=? AND profile_id=?',Date.now(),gid,id);
  if(!(await gcFirst(db,'SELECT 1 FROM chat_group_members WHERE group_id=? AND accepted_at IS NULL LIMIT 1',gid)))await gcRun(db,'UPDATE chat_groups SET opened=? WHERE id=? AND closed_at IS NULL AND invite_expires>?',Date.now(),gid,Date.now());
  await gcSignal(db,env,roster.map(r=>r.id));return gcReply({ok:true});
 }
 if(state!=='active'||!g.accepted_at)return gcError('Every participant must accept before messaging.',409);
 if(action==='read'){
  if(!Number.isSafeInteger(d.through)||d.through<0||d.through>Date.now())return gcError('Invalid read timestamp.');
  await gcRun(db,'UPDATE chat_group_members SET last_read=GREATEST(last_read,?) WHERE group_id=? AND profile_id=?',d.through,gid,id);return gcReply({ok:true});
 }
 if(action==='send'){
  const message=gcText(d.text??'',1000);
  if(message===null||!await helpers.validGif(d.gifId)||(!message&&!d.gifId)||d.privacyReviewed!==true||gcLinks.test(message))return gcError('Write up to 1,000 characters or choose a library GIF; external links are not allowed. Check the privacy reminder.');
  if(await gcLimit(db,id,'dm-send',40)||await gcLimit(db,id,'dm-minute',8,60000))return gcError('Please slow down and try again later.',429);
  const when=Date.now(),mid=crypto.randomUUID();
  await gcRun(db,'INSERT INTO chat_group_messages(id,group_id,author,body,gif_id,created,expires) VALUES(?,?,?,?,?,?,?)',mid,gid,id,message,d.gifId||null,when,when+30*gcDay);
  await syncMentions(db,id,'group',mid,message,null,null,mid);
  await gcSignal(db,env,roster.map(r=>r.id));return gcReply({ok:true,id:mid},201);
 }
 if(action==='reaction'){
  if(!gcId(d.message)||d.emoji!==null&&!gcReactionEmojis.has(d.emoji))return gcError('Choose a supported reaction and available message.');
  const m=await gcFirst(db,'SELECT id FROM chat_group_messages WHERE id=? AND group_id=? AND hidden=0 AND expires>? FOR UPDATE',d.message,gid,Date.now());
  if(!m)return gcError('Message unavailable.',404);
  const previous=await gcFirst(db,'SELECT emoji FROM chat_group_reactions WHERE message=? AND group_id=? AND actor=?',m.id,gid,id);
  if((previous?.emoji||null)===d.emoji)return gcReply({reactions:gcReactionList(await gcReactionRows(db,id,gid,[m.id]),m.id)});
  if(d.emoji===null)await gcRun(db,'DELETE FROM chat_group_reactions WHERE message=? AND group_id=? AND actor=?',m.id,gid,id);
  else{
   if(await gcLimit(db,id,'dm-reaction',60))return gcError('Please slow down your interactions.',429);
   await gcRun(db,'INSERT INTO chat_group_reactions(message,group_id,actor,emoji,created) VALUES(?,?,?,?,?) ON CONFLICT(message,actor) DO UPDATE SET emoji=excluded.emoji,created=excluded.created',m.id,gid,id,d.emoji,Date.now());
  }
  await gcSignal(db,env,roster.map(r=>r.id));
  return gcReply({reactions:gcReactionList(await gcReactionRows(db,id,gid,[m.id]),m.id)});
 }
 if(action==='delete-message'){
  if(!gcId(d.id)||d.confirm!==true)return gcError('Choose a message and confirm deletion.');
  const result=await gcRun(db,'DELETE FROM chat_group_messages WHERE id=? AND group_id=? AND author=?',d.id,gid,id);
  if(!result.meta?.changes)return gcError('Message unavailable.',404);
  await gcSignal(db,env,roster.map(r=>r.id));return gcReply({ok:true});
 }
 return gcError('Not found.',404);
}
