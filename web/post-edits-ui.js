/* Private revision review. No list or count of other people's saves or decisions
   is shown to a post author. Text escaped exactly; original media is unchanged. */
function editApprovalsButton(){return '<button type="button" class="secondary" data-view="edit-reviews">Post edit approvals</button>'}
function postEditIndicator(p){
 return (Number(p.revision)>1?'<span class="edit-badge" title="'+e(p.edited_at?new Date(p.edited_at).toLocaleString():'Updated post')+'">Edited · v'+Number(p.revision)+'</span>':'')+(p.edit_review_pending?'<button class="edit-pending text-button" data-view="edit-reviews" type="button">Review your old interactions</button>':'');
}
function postEditDialog(p){
 if(!p||p.author!==state.me?.id||(p.sensitive&&!p.sensitiveRevealed))return;
 dialog('Edit post text','<form id="edit-post-form" data-id="'+e(p.id)+'" data-revision="'+Number(p.revision||1)+'"><p class="notice-box">Editing creates a new version. Other people’s existing likes, saves, replies and comment reactions will be held until each person privately decides whether to keep them. A reply stays hidden until its parent is also approved.</p><div class="field"><label for="edit-post-text">Updated post</label><textarea id="edit-post-text" name="text" maxlength="1800" rows="6">'+e(p.body||'')+'</textarea></div><p class="fineprint">Your existing photo, GIF, audience and posting date are unchanged. Only people whose interactions need review can compare the previous text with the current version, for up to 30 days. Deleting the post also deletes its review records.</p><label class="legal-check"><input type="checkbox" name="reviewed" required> I reviewed my updated text for privacy, and understand that existing interactions will need renewed approval.</label><p class="error-text" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" data-action="close">Cancel</button><button type="submit" class="primary">Save edit &amp; request approvals</button></div></form>');
 const f=document.querySelector('#edit-post-form');if(!f)return;
 f.addEventListener('submit',async ev=>{
  ev.preventDefault();ev.stopPropagation();if(!f.reportValidity())return;
  const btn=f.querySelector('[type=submit]'),err=f.querySelector('.error-text');btn.disabled=true;err.textContent='';
  try{
   const r=await api('/post/'+f.dataset.id+'/edit','POST',{revision:Number(f.dataset.revision),text:f.querySelector('[name=text]').value,confirmEdit:true,...(p.sensitive?{sensitiveReviewed:true}:{}),privacyReviewed:f.querySelector('[name=reviewed]').checked});
   dismiss();toast(r.unchanged?'No change to the post.':'Post edited. Affected members can review their own interactions.');await loadView({quiet:true});
  }catch(error){err.textContent=error.message;}finally{btn.disabled=false}
 });
}
const editLabels={like:'Like',save:'Saved post',comment:'Comment or reply',reaction:'Comment reaction'};
const editKeepLabels={like:'Keep my like',save:'Keep it saved',comment:'Keep my comment',reaction:'Keep my reaction'};
function editInteractionMarkup(r){
 const detail=r.kind==='comment'?'<div class="edit-own-comment"><small>Your comment / reply</small><p>'+e(r.own_comment||'')+'</p>'+(r.own_comment_gif?gifMarkup(r.own_comment_gif):'')+'</div>':r.kind==='reaction'?'<p class="fineprint">Your emoji reaction: '+e(r.emoji)+'</p>':r.kind==='save'?'<p class="fineprint">Only you can see your saved posts and this decision.</p>':'';
 const disabled=!r.available||r.threadBlocked;
 const note=r.threadBlocked?'This comment thread is no longer available. You can remove your interaction.':r.threadWaiting?'Your reply or reaction will only reappear when the parent comment is also approved.':'';
 return '<article class="edit-interaction"><h3>'+e(editLabels[r.kind]||'Interaction')+'</h3>'+detail+(note?'<p class="fineprint">'+e(note)+'</p>':'')+'<div class="dialog-actions"><button class="secondary" type="button" data-action="edit-review-remove" data-id="'+e(r.id)+'" data-revision="'+Number(r.target_revision)+'">Remove my interaction</button><button class="primary" type="button" data-action="edit-review-keep" data-id="'+e(r.id)+'" data-revision="'+Number(r.target_revision)+'" '+(disabled?'disabled':'')+'>'+e(editKeepLabels[r.kind]||'Keep')+'</button></div></article>';
}
function editReviewCard(items){
 const r=items[0],available=!!r.available,old=r.before_text??'',current=r.after_text??'';
 return '<section class="panel edit-review-card"><div class="edit-review-heading"><div><h2>'+(available?'Post edited by @'+e(r.author_handle):'Post no longer available')+'</h2><p class="fineprint">'+items.length+' interaction'+(items.length===1?'':'s')+' to review · Expires '+e(new Date(r.expires).toLocaleDateString())+'</p></div>'+(available?'<button type="button" class="secondary" data-post="'+e(r.post)+'">Open post</button>':'')+'</div>'+
 (available?(r.sensitive?'<details class="sensitive-review"><summary>⚠ Sensitive content · reveal edited text and interaction details</summary>':'')+'<div class="edit-comparison"><div class="edit-version"><span>Original · v'+Number(r.source_revision)+'</span><p>'+e(old||'(No text; existing media)')+'</p></div><div class="edit-version current"><span>Edited · v'+Number(r.target_revision)+'</span><p>'+e(current||'(No text; existing media)')+'</p></div></div>':'<p class="notice-box">The author or audience is no longer accessible. You may remove your old interactions without seeing the private post.</p>')+
 items.map(editInteractionMarkup).join('')+(available&&r.sensitive?'</details>':'')+'</section>';
}
function editReviewsMarkup(data){
 const groups=new Map();
 for(const r of data.items||[]){const key=r.post+':'+r.source_revision+':'+r.target_revision;let group=groups.get(key);if(!group){group=[];groups.set(key,group)}group.push(r)}
 return head('Post edit approvals','Make sure your interactions still mean what you intended.','<button class="secondary" data-view="activity">Back to activity</button>')+
 '<section class="panel edit-review-explainer"><p><strong>Your choice, always.</strong> When a post is edited, your previous interactions no longer count unless you keep each one. The author cannot see your saved-post decisions; pending and removed replies are not public. If you do nothing, the interactions stay removed. Requests expire after 30 days.</p></section>'+
 (groups.size?[...groups.values()].map(editReviewCard).join(''):empty('♡','No edit approvals waiting','If someone edits a post you interacted with, your private requests will appear here.'))+
 (data.removedComments?.length?'<section class="panel"><details><summary><strong>My hidden comments</strong> · '+data.removedComments.length+'</summary><p class="fineprint">These comments are no longer public. Replies beneath them stay hidden. You may delete them permanently, including the nested thread.</p>'+data.removedComments.map(c=>'<div class="settings-item"><div><p>'+e(c.body||'(GIF comment)')+'</p><small>'+e(new Date(c.created).toLocaleString())+'</small></div><button class="danger-button" type="button" data-action="edit-withdrawn-delete" data-id="'+e(c.id)+'">Delete permanently</button></div>').join('')+'</details></section>':'');
}
async function editReviewAction(action,b){
 if(action==='edit-post'){postEditDialog(postById(b.dataset.id));return}
 if(action==='edit-withdrawn-delete'){if(!confirm('Permanently delete your hidden comment and all nested replies beneath it? This cannot be undone.'))return;b.disabled=true;await api('/comment/'+b.dataset.id,'DELETE');toast('Comment deleted.');await loadView({quiet:true});return}
 if(action==='edit-review-keep'||action==='edit-review-remove'){
  b.disabled=true;try{const r=await api('/edit-reviews/'+b.dataset.id,'POST',{action:action==='edit-review-keep'?'keep':'remove',revision:Number(b.dataset.revision)});
   toast(r.decision==='keep'?(r.threadWaiting?'Approval saved. It will only appear if the parent thread is approved.':'Interaction kept.'):'Interaction removed from the post.');await loadView({quiet:true});void pushRefresh(true);
  }catch(err){toast(err.message);await loadView({quiet:true})}finally{b.disabled=false}
 }
}
