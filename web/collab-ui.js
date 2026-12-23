let collabRequest=0;
function collabAttributionMarkup(c){
 if(!c||typeof c.id!=='string')return '';
 return '<span>♡ Collaborative post with</span><button type="button" class="text-button" data-person="'+e(c.id)+'">@'+e(c.handle)+(typeof verifiedBadge==='function'?verifiedBadge(c):'')+'</button>';
}
function collabLabel(post){return '<div class="collab-label" data-collab-label'+(post.collaboration?'':' hidden')+'>'+collabAttributionMarkup(post.collaboration)+'</div>'}
function collabLiveApply(card,post,metric){
 if(!metric||Number(metric.revision)!==Number(card.dataset.postRevision||1))metric={collaboration:null};
 if(!Object.hasOwn(metric,'collaboration'))return;
 const value=metric.collaboration||null,markup=collabAttributionMarkup(value),slot=card.querySelector('[data-collab-label]');
 post.collaboration=value;
 if(slot){if(slot.dataset.collabMarkup!==markup){slot.innerHTML=markup;slot.dataset.collabMarkup=markup}slot.hidden=!value}
}
function collabManageButton(post){
 if((post.sensitive&&!post.collaboration)||post.reel_seconds||!(post.author===state.me?.id||post.collaboration?.id===state.me?.id))return '';
 return '<button class="secondary" type="button" data-collab-action="open" data-id="'+e(post.id)+'">'+(post.author===state.me.id?'Manage collaboration':'Leave collaboration')+'</button>';
}
function collabComposerChoice(){return '<label class="sharing-check"><input type="checkbox" name="collabAfter"> Invite a collaborator after sharing this post (they must approve).</label>'}
function collabRequestsButton(){return '<button class="secondary" type="button" data-collab-action="list">Collab requests</button>'}
function collabAudience(a){return a==='global'?'All invited JourStory members':a==='selected'?'Specific approved recipients':'Approved followers'}
function collabPreview(post){
 return '<section class="collab-preview"><h3>Original post · revision '+Number(post.revision||1)+'</h3><p class="fineprint">Audience: '+e(collabAudience(post.audience))+'</p>'+(post.body?'<p>'+e(post.body)+'</p>':'')+(post.has_image?'<img data-private-media="/media/'+e(post.id)+'" alt="'+e(post.alt||'')+'">':'')+(post.gif_id&&typeof gifMarkup==='function'?gifMarkup(post.gif_id):'')+(post.voice&&typeof voicePlayer==='function'?voicePlayer(post.voice):'')+(post.poll?'<p><strong>'+e(post.poll.question)+'</strong></p><ul>'+post.poll.options.map(o=>'<li>'+e(o.label??o.text)+'</li>').join('')+'</ul>':'')+'</section>';
}
function collabListMarkup(items){
 const list=items||[];
 return '<p>Collaboration requests are private until the invited person accepts. You can manage any current invitation or collaboration here, including after its Activity message is read.</p><div class="collab-rows">'+(list.length?list.map(c=>'<div class="settings-item"><span><strong>@'+e(c.handle)+'</strong><br><small>'+e(c.accepted_at?'Accepted':c.creator===state.me.id?'Invitation sent':'Invitation received')+'</small></span><button type="button" class="secondary" data-collab-action="open" data-id="'+e(c.post)+'">Review</button></div>').join(''):'<p class="fineprint">No current collaboration requests.</p>')+'</div><div class="dialog-actions"><button class="secondary" data-action="close">Done</button></div>';
}
function collabManageMarkup(data,postId,original=null){
 const item=data.item,owner=data.own;
 const about='<p>One mutual approved follower can join your original post. A collaboration never widens the original audience or copies the post. Each viewer also needs approved access to the collaborator’s profile to see their name or the post on that profile. Likes, comments and saves stay with the original. The original author controls editing and deletion. Any content or audience change ends the collaboration; a new invitation is needed.</p><p class="fineprint">Original audience: '+e(collabAudience(data.audience))+'</p>';
 if(item){
  const pending=item.accepted_at==null;
  const remove='<button class="secondary" type="button" data-collab-action="remove" data-id="'+e(postId)+'" data-invite="'+e(item.id)+'">'+(owner?(pending?'Cancel invitation':'Remove collaborator'):(pending?'Decline invitation':'Leave collaboration'))+'</button>';
  if(!owner&&pending&&data.sensitive)return about+'<p class="notice-box">This post is now marked sensitive. The invitation cannot be accepted while this warning is enabled.</p><div class="dialog-actions">'+remove+'<button class="secondary" data-action="close">Done</button></div>';
  if(!owner&&pending)return about+collabPreview(original)+'<form id="collab-accept-form" data-id="'+e(postId)+'" data-invite="'+e(item.id)+'" data-revision="'+Number(data.revision)+'"><label class="legal-check"><input type="checkbox" name="reviewed" required> I reviewed this exact post and its audience. I agree to have my name associated with it and to show it on my profile only where the original audience allows. I can leave any time.</label><p class="error-text" role="alert"></p><div class="dialog-actions">'+remove+'<button type="submit" class="primary">Accept collaboration</button></div></form>';
  return about+'<p class="notice-box">'+(pending?'Waiting for @'+e(item.handle)+' to accept. This private invitation expires in seven days.':'Collaboration accepted with @'+e(item.handle)+'.')+'</p><div class="dialog-actions">'+remove+'<button class="secondary" data-action="close">Done</button></div>';
 }
 if(!owner)return '<p>This collaboration is unavailable.</p>';
 if(!data.candidates?.length)return about+'<p class="fineprint">No mutual approved followers can already view this exact post. No audience changes will be made.</p>';
 return about+'<form id="collab-invite-form" data-id="'+e(postId)+'" data-revision="'+Number(data.revision)+'"><label class="field">Choose one collaborator<select name="peer" required><option value="">Select a mutual follower…</option>'+data.candidates.map(p=>'<option value="'+e(p.id)+'">'+e(p.display_name)+' (@'+e(p.handle)+')</option>').join('')+'</select></label><label class="legal-check"><input type="checkbox" name="reviewed" required> I understand that their approval is required and the original audience will stay unchanged.</label><p class="error-text" role="alert"></p><div class="dialog-actions"><button class="secondary" data-action="close" type="button">Cancel</button><button class="primary" type="submit">Send private invitation</button></div></form>';
}
async function collabOpen(id){
 const actor=state.me?.id,seq=state.seq,ticket=++collabRequest,current=()=>actor===state.me?.id&&seq===state.seq&&ticket===collabRequest;
 if(!actor)return;
 if(!id){const d=await api('/collab-posts');if(current())dialog('Collab requests',collabListMarkup(d.items));return}
 const d=await api('/collab-posts/'+encodeURIComponent(id));if(!current())return;
 let original=null;
 if(!d.own&&d.item&&!d.item.accepted_at&&!d.sensitive){original=(await api('/post/'+encodeURIComponent(id))).post;if(!current())return;if(Number(original?.revision)!==Number(d.revision))throw Error('The original post changed. Open the request again.');if(d.hasVoice&&(!original.voice||typeof voicePlayer!=='function'))throw Error('The original voice note is unavailable. Refresh before reviewing this invitation.');if(!original.body&&!original.has_image&&!original.gif_id&&!original.poll&&!original.voice)throw Error('The original content is unavailable. Refresh before reviewing this invitation.')}
 dialog(d.own?'Manage collaboration':'Review collaboration',collabManageMarkup(d,id,original));
}
async function collabAfter(message){collabRequest++;dismiss();toast(message);await loadView({quiet:true});if(typeof refreshActivityBadge==='function')void refreshActivityBadge()}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-collab-action]');if(!b)return;ev.preventDefault();ev.stopImmediatePropagation();
 try{
  if(b.dataset.collabAction==='list')await collabOpen();
  else if(b.dataset.collabAction==='open')await collabOpen(b.dataset.id);
  else if(b.dataset.collabAction==='remove'){
   if(!confirm('Remove this invitation or collaboration? The original post and its existing interactions will remain.'))return;
   b.disabled=true;await api('/collab-posts/'+encodeURIComponent(b.dataset.id),'POST',{action:'remove',inviteId:b.dataset.invite});await collabAfter('Collaboration removed.');
  }
 }catch(error){toast(error.message||'Collaboration unavailable.')}finally{b.disabled=false}
});
document.addEventListener('submit',async ev=>{
 const form=ev.target;if(!['collab-invite-form','collab-accept-form'].includes(form.id))return;ev.preventDefault();ev.stopImmediatePropagation();
 const b=form.querySelector('button[type=submit]'),err=form.querySelector('.error-text');if(b)b.disabled=true;
 try{
  const d=new FormData(form),invite=form.id==='collab-invite-form';if(!d.get('reviewed'))throw Error('Review the collaboration first.');
  await api('/collab-posts/'+encodeURIComponent(form.dataset.id),'POST',{action:invite?'invite':'accept',revision:Number(form.dataset.revision),reviewed:true,...(invite?{peer:d.get('peer')}:{inviteId:form.dataset.invite})});
  await collabAfter(invite?'Private collaboration invitation sent.':'Collaboration accepted.');
 }catch(error){if(err)err.textContent=error.message;else toast(error.message)}finally{if(b)b.disabled=false}
});
