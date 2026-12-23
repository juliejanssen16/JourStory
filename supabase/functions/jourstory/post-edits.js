import {voiceHas} from './voice-notes.js';
import {syncMentions} from './mentions.js';
// Strong review boundary: likes/saves/reactions move out of public tables, while
// comments are hidden by the recursive visibility rule until their own author
// explicitly keeps them. Each decision applies to exactly one current revision.
const peDay=86400000;
const peFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
const peRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[];
const peRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const peJson=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'private,no-store'}});
const peError=(message,status=400)=>peJson({error:message},status);
const peId=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
export const postRevisionMatches=(post,expected)=>Number(post.revision||1)===(expected===undefined?1:expected)&&Number.isSafeInteger(expected===undefined?1:expected);
export async function lockPostEdit(db,id){return peFirst(db,'SELECT * FROM posts WHERE id=? FOR UPDATE',id)}
export async function pendingPostReview(db,post,actor,kind,interaction=''){return !!await peFirst(db,'SELECT 1 FROM post_edit_reviews WHERE post=? AND actor=? AND kind=? AND interaction=? AND expires>?',post,actor,kind,interaction||post,Date.now())}
async function peClearNotice(db,post,actor){
 if(!await peFirst(db,'SELECT 1 FROM post_edit_reviews WHERE post=? AND actor=? AND expires>?',post,actor,Date.now()))await peRun(db,"DELETE FROM notices WHERE post=? AND target=? AND kind='edit-review'",post,actor);
}
export async function postEditsCleanup(env){
 const db=env.DB,t=Date.now();
 await peRun(db,"UPDATE comments SET edit_state='withdrawn' WHERE edit_state='pending' AND id IN (SELECT comment_id FROM post_edit_reviews WHERE expires<=? AND kind='comment')",t);
 await peRun(db,'DELETE FROM post_edit_reviews WHERE expires<=?',t);
 await peRun(db,"DELETE FROM notices n WHERE n.kind='edit-review' AND NOT EXISTS(SELECT 1 FROM post_edit_reviews r WHERE r.post=n.post AND r.actor=n.target)");
 await peRun(db,'DELETE FROM post_edit_snapshots s WHERE s.expires<=? OR NOT EXISTS(SELECT 1 FROM post_edit_reviews r WHERE r.post=s.post AND r.source_revision=s.revision)',t);
}
export async function postEditExport(env,profile){
 const db=env.DB,id=profile.id;
 return {pending:await peRows(db,'SELECT id,post,kind,interaction,comment_id,emoji,source_revision,target_revision,created,expires FROM post_edit_reviews WHERE actor=? AND expires>? ORDER BY created DESC',id,Date.now()),ownSnapshots:await peRows(db,'SELECT s.post,s.revision,s.body,s.created,s.expires FROM post_edit_snapshots s JOIN posts p ON p.id=s.post WHERE p.author=?',id)};
}
export async function updatePostText(env,post,profile,d){
 const db=env.DB,id=profile.id,t=Date.now(),rev=Number(post.revision||1),next=rev+1;
 if(post.author!==id||post.hidden!==0&&Number(post.hidden)!==0)return peError('Only the author can edit a visible post.',403);
 if(!postRevisionMatches(post,d?.revision))return peError('This post has changed. Refresh it before editing.',409);
 if(d.confirmEdit!==true||d.privacyReviewed!==true)return peError('Review the edit and interaction approval notice.');
 if((post.sensitive||profile.sensitive_profile)&&d.sensitiveReviewed!==true)return peError('Reveal the sensitive post in the current app before editing.',409);
 if(typeof d.text!=='string'||d.text.trim().length>1800||(!d.text.trim()&&!post.image_key&&!post.gif_id&&!await voiceHas(db,'post',post.id)))return peError('Write up to 1,800 characters or keep the existing photo/GIF.');
 const text=d.text.trim();if(text===post.body)return peJson({ok:true,unchanged:true,revision:rev});
 if(await peFirst(db,"SELECT 1 FROM reports WHERE target_type='post' AND target_id=? AND status='open' LIMIT 1",post.id))return peError('This post is under moderation review. It cannot be edited right now.',409);
 // Enforce a predictable edit cooldown, independent of client clocks.
 if(post.edited_at&&Number(post.edited_at)>t-15000)return peError('Wait a few seconds before editing again.',429);
 await peRun(db,"UPDATE comments SET edit_state='withdrawn' WHERE post=? AND edit_state='pending' AND id IN (SELECT comment_id FROM post_edit_reviews WHERE post=? AND expires<=? AND kind='comment')",post.id,post.id,t);
 await peRun(db,'DELETE FROM post_edit_reviews WHERE post=? AND expires<=?',post.id,t);
 await peRun(db,'INSERT INTO post_edit_snapshots(post,revision,body,created,expires) VALUES(?,?,?,?,?)',post.id,rev,post.body,t,t+30*peDay);
 // Capture still-active interactions; existing open requests retain original
 // wording on repeated edits, and are re-targeted to the latest revision.
 const likes=await peRows(db,'SELECT actor FROM likes WHERE post=? AND actor<>?',post.id,id);
 const saves=await peRows(db,'SELECT actor FROM bookmarks WHERE post=? AND actor<>?',post.id,id);
 const comments=await peRows(db,"SELECT id,author FROM comments WHERE post=? AND author<>? AND hidden=0 AND edit_state='visible'",post.id,id);
 const reactions=await peRows(db,"SELECT r.actor,r.comment,r.emoji FROM comment_reactions r JOIN comments c ON c.id=r.comment WHERE c.post=? AND c.edit_state<>'withdrawn' AND c.hidden=0 AND r.actor<>?",post.id,id);
 async function review(actor,kind,interaction,comment=null,emoji=null){
  await peRun(db,'INSERT INTO post_edit_reviews(id,post,actor,kind,interaction,comment_id,emoji,source_revision,target_revision,created,expires) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(post,actor,kind,interaction) DO UPDATE SET target_revision=EXCLUDED.target_revision',crypto.randomUUID(),post.id,actor,kind,interaction,comment,emoji,rev,next,t,t+30*peDay);
 }
 for(const r of likes)await review(r.actor,'like',post.id);
 for(const r of saves)await review(r.actor,'save',post.id);
 for(const r of comments)await review(r.author,'comment',r.id,r.id);
 for(const r of reactions)await review(r.actor,'reaction',r.comment,r.comment,r.emoji);
 await peRun(db,"UPDATE post_edit_reviews SET target_revision=? WHERE post=? AND expires>?",next,post.id,t);
 await peRun(db,'DELETE FROM likes WHERE post=? AND actor<>?',post.id,id);
 await peRun(db,'DELETE FROM bookmarks WHERE post=? AND actor<>?',post.id,id);
 await peRun(db,"UPDATE comments SET edit_state='pending' WHERE post=? AND author<>? AND hidden=0 AND edit_state='visible'",post.id,id);
 await peRun(db,"UPDATE comments SET edit_state='withdrawn' WHERE post=? AND author<>? AND hidden<>0 AND edit_state='visible'",post.id,id);
 await peRun(db,'DELETE FROM comment_reactions WHERE actor<>? AND comment IN (SELECT id FROM comments WHERE post=?)',id,post.id);
 // Old view receipts described a different revision. Never transfer them.
 await peRun(db,'DELETE FROM post_view_receipts WHERE post=?',post.id);
 // Clear stale interaction notices and previous edit-review notice.
 await peRun(db,"DELETE FROM notices WHERE post=? AND kind IN ('like','comment','reply','comment-reaction','edit-review')",post.id);
 await peRun(db,'UPDATE posts SET body=?,revision=?,edited_at=? WHERE id=? AND revision=?',text,next,t,post.id,rev);
 await syncMentions(db,id,'post',post.id,text,post.id);
 // Private request for every affected member including private saves. No count
 // or recipient list is returned to the author; each member sees their own only.
 const recipients=await peRows(db,'SELECT DISTINCT actor FROM post_edit_reviews WHERE post=? AND expires>? AND post_visible(actor,?)',post.id,t,post.id);
 for(const r of recipients)await peRun(db,'INSERT INTO notices(id,target,actor,kind,post,created) VALUES(?,?,?,?,?,?)',crypto.randomUUID(),r.actor,id,'edit-review',post.id,t);
 await peRun(db,'DELETE FROM post_edit_snapshots s WHERE s.post=? AND NOT EXISTS(SELECT 1 FROM post_edit_reviews r WHERE r.post=s.post AND r.source_revision=s.revision)',post.id);
 return peJson({ok:true,revision:next});
}
async function peCommentThreadStatus(db,cid){
 const c=await peFirst(db,`WITH RECURSIVE chain AS (SELECT id,parent_id,hidden,edit_state,0 AS d FROM comments WHERE id=? UNION ALL SELECT p.id,p.parent_id,p.hidden,p.edit_state,chain.d+1 FROM comments p JOIN chain ON p.id=chain.parent_id WHERE chain.d<3) SELECT bool_or(hidden<>0 OR edit_state='withdrawn') AS blocked,bool_or(edit_state='pending' AND d>0) AS waiting,bool_or(edit_state='pending' AND d=0) AS self_pending FROM chain`,cid);
 return {blocked:!!c?.blocked,waiting:!!c?.waiting,selfPending:!!c?.self_pending};
}
export async function postEditReviewsRoute(request,env,profile){
 const db=env.DB,id=profile.id,t=Date.now(),path=new URL(request.url).pathname;
 if(path==='/api/edit-reviews'&&request.method==='GET'){
  const items=await peRows(db,`SELECT r.id,r.post,r.kind,r.comment_id,r.emoji,r.source_revision,r.target_revision,r.created,r.expires,(p.sensitive OR u.sensitive_profile) AS sensitive,CASE WHEN post_visible(?,p.id) THEN p.author ELSE NULL END AS author,p.revision,CASE WHEN post_visible(?,p.id) THEN p.edited_at ELSE NULL END AS edited_at,
   CASE WHEN post_visible(?,p.id) THEN s.body ELSE NULL END AS before_text,
   CASE WHEN post_visible(?,p.id) THEN p.body ELSE NULL END AS after_text,
   CASE WHEN post_visible(?,p.id) THEN u.handle ELSE NULL END AS author_handle,
   post_visible(?,p.id) AS available,
   CASE WHEN r.kind='comment' AND c.author=? THEN c.body ELSE NULL END AS own_comment,
   CASE WHEN r.kind='comment' AND c.author=? THEN c.gif_id ELSE NULL END AS own_comment_gif
   FROM post_edit_reviews r JOIN posts p ON p.id=r.post JOIN profiles u ON u.id=p.author JOIN post_edit_snapshots s ON s.post=r.post AND s.revision=r.source_revision
   LEFT JOIN comments c ON c.id=r.comment_id WHERE r.actor=? AND r.expires>? ORDER BY p.edited_at DESC,r.created,r.id LIMIT 200`,id,id,id,id,id,id,id,id,id,t);
  for(const item of items)if(item.available&&item.comment_id){const status=await peCommentThreadStatus(db,item.comment_id);item.threadBlocked=status.blocked;item.threadWaiting=status.waiting||(item.kind==='reaction'&&status.selfPending)}
  const removedComments=await peRows(db,"SELECT id,post,body,gif_id,created FROM comments WHERE author=? AND edit_state='withdrawn' ORDER BY created DESC LIMIT 100",id);
  return peJson({items,removedComments});
 }
 const m=path.match(/^\/api\/edit-reviews\/([a-f0-9-]{36})$/);
 if(!m||request.method!=='POST')return peError('Not found.',404);
 let d;try{d=await request.json()}catch{return peError('Invalid request.')}
 if(!['keep','remove'].includes(d.action)||!Number.isSafeInteger(d.revision))return peError('Choose whether to keep or remove this interaction.');
 let review=await peFirst(db,'SELECT * FROM post_edit_reviews WHERE id=? AND actor=? AND expires>?',m[1],id,t);
 if(!review)return peError('This review is no longer available.',404);
 const post=await lockPostEdit(db,review.post);if(!post)return peError('This post is no longer available.',404);
 review=await peFirst(db,'SELECT * FROM post_edit_reviews WHERE id=? AND actor=? AND expires>?',m[1],id,t);
 if(!review)return peError('This review is no longer available.',404);
 if(d.revision!==review.target_revision||d.revision!==Number(post.revision))return peError('The author edited the post again. Refresh and review the newest version first.',409);
 if(d.action==='keep'){
  if(!await peFirst(db,'SELECT 1 WHERE post_visible(?,?)',id,review.post))return peError('This post is no longer visible to you. You can remove your previous interaction instead.',403);
  if(review.comment_id){const status=await peCommentThreadStatus(db,review.comment_id);if(status.blocked)return peError('This comment thread is no longer available. You can remove your interaction.',409)}
  if(review.kind==='like')await peRun(db,'INSERT OR IGNORE INTO likes(post,actor,created) VALUES(?,?,?)',review.post,id,t);
  if(review.kind==='save')await peRun(db,'INSERT OR IGNORE INTO bookmarks(actor,post,created) VALUES(?,?,?)',id,review.post,t);
  if(review.kind==='comment')await peRun(db,"UPDATE comments SET edit_state='visible' WHERE id=? AND author=? AND edit_state='pending' AND hidden=0",review.comment_id,id);
  if(review.kind==='reaction')await peRun(db,'INSERT OR IGNORE INTO comment_reactions(comment,actor,emoji,created) VALUES(?,?,?,?)',review.comment_id,id,review.emoji,t);
 }else if(review.kind==='comment'){
  await peRun(db,"UPDATE comments SET edit_state='withdrawn' WHERE id=? AND author=? AND edit_state='pending'",review.comment_id,id);
 }
 await peRun(db,'DELETE FROM post_edit_reviews WHERE id=? AND actor=?',review.id,id);
 await peClearNotice(db,review.post,id);
 await peRun(db,'DELETE FROM post_edit_snapshots s WHERE s.post=? AND NOT EXISTS(SELECT 1 FROM post_edit_reviews r WHERE r.post=s.post AND r.source_revision=s.revision)',review.post);
 return peJson({ok:true,decision:d.action,threadWaiting:d.action==='keep'&&review.comment_id?!(await peFirst(db,'SELECT 1 WHERE comment_thread_visible(?,?,?)',id,review.comment_id,post.author)):false});
}
