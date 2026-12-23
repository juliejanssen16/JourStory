// A quote is a live, audience-restricted reference, not a local content copy.
function quoteRepostMarkup(p){
 const q=p?.quote;
 if(!q||!q.id)return '';
 return '<div class="quote-repost-preview"><span class="quote-repost-label">❝ Quoted original · @'+e(q.handle)+'</span>'+(q.preview?'<p>'+e(q.preview)+(q.truncated?'…':'')+'</p>':'<p class="fineprint">This original includes shared media or another interactive item.</p>')+'<button type="button" class="secondary" data-post="'+e(q.id)+'">View original post ↗</button></div>';
}
function quoteRepostButton(p){
 return p&&!p.sensitive&&!p.quote&&!p.reel_seconds&&p.author!==state.me?.id?'<button type="button" class="quote-repost-button" data-quote-repost="'+e(p.id)+'" aria-label="Quote repost" title="Quote repost">↻ <span>Quote</span></button>':'';
}
function quoteRepostComposer(p){
 if(!p||p.sensitive||p.quote||p.reel_seconds||p.author===state.me?.id)return;
 dialog('Quote repost','<form id="quote-repost-form" data-id="'+e(p.id)+'" data-revision="'+Number(p.revision||1)+'"><p class="fineprint">Your commentary will appear on your profile and followers’ feeds, but only to people who can still see the exact original post. If its author edits, hides or removes the post, your quote will be removed. You cannot widen its audience.</p><div class="quote-repost-preview"><span class="quote-repost-label">Original by @'+e(p.handle)+'</span>'+(p.body?'<p>'+e([...p.body].slice(0,280).join(''))+([...p.body].length>280?'…':'')+'</p>':'<p>Open the original post to review the media before sharing.</p>')+'</div><label class="field">Your commentary<textarea name="text" rows="4" maxlength="1800" required placeholder="Add your own thoughts…"></textarea></label>'+privacySharingCheck()+'<label class="legal-check"><input type="checkbox" name="audienceReviewed" required> I understand that only eligible followers who can still see the original post will see this quote.</label><p class="error-text" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" data-action="close">Cancel</button><button type="submit" class="primary">Share quote repost</button></div></form>');
}
document.addEventListener('click',ev=>{
 const b=ev.target.closest('[data-quote-repost]');if(!b)return;
 ev.preventDefault();ev.stopImmediatePropagation();if(!state.me||state.protectedEnrollment||state.termsRequired)return;
 quoteRepostComposer(postById(b.dataset.quoteRepost));
},true);
document.addEventListener('submit',async ev=>{
 const f=ev.target;if(f.id!=='quote-repost-form')return;
 ev.preventDefault();ev.stopImmediatePropagation();
 if(!state.me||state.protectedEnrollment||state.termsRequired||!f.reportValidity())return;
 const b=f.querySelector('[type=submit]');if(b.disabled)return;b.disabled=true;
 try{
  const d=new FormData(f),text=String(d.get('text')||'').trim();if(!text)throw Error('Write your own commentary.');
  if(!d.has('privacyReviewed')||!d.has('audienceReviewed'))throw Error('Review both confirmations.');
  await api('/post/'+f.dataset.id+'/quote-repost','POST',{text,revision:Number(f.dataset.revision),privacyReviewed:true,audienceReviewed:true});
  dismiss();toast('Quote repost shared.');go('home');
 }catch(error){f.querySelector('.error-text').textContent=error.message}finally{b.disabled=false}
},true);
