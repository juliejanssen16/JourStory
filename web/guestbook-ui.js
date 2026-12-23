const guestbookStickers={heart:'💗',flower:'🌷',star:'⭐',smile:'😊',cloud:'☁️',coffee:'☕',hug:'🫶',sparkle:'✨',cake:'🎂',gift:'🎁'};
let guestbookRequest=0;
function guestbookNoteMarkup(n,preview=false){
 const owner=state.me?.id===n.owner,writer=state.me?.id===n.writer,pending=n.approved_at==null;
 const attrs=' data-id="'+e(n.id)+'" data-owner="'+e(n.owner)+'"';
 return '<article class="guestbook-note'+(pending?' guestbook-pending':'')+'">'+(n.sticker&&Object.hasOwn(guestbookStickers,n.sticker)?'<span class="guestbook-sticker" aria-label="Sticker">'+guestbookStickers[n.sticker]+'</span>':'')+'<div class="guestbook-note-copy"><strong>'+e(n.display_name||n.handle)+(typeof verifiedBadge==='function'?verifiedBadge(n):'')+'</strong><small>@'+e(n.handle)+(n.kind==='birthday'?' · Birthday wish':'')+(pending?' · Awaiting approval':'')+'</small>'+(n.body?'<p>'+e(n.body)+'</p>':'')+(preview?'':'<div class="guestbook-note-actions">'+(pending&&owner?'<button type="button" class="secondary" data-guestbook-action="approve"'+attrs+'>Approve note</button><button type="button" class="secondary" data-guestbook-action="reject"'+attrs+'>Reject</button>':'')+(owner||writer?'<button type="button" class="text-button" data-guestbook-action="remove"'+attrs+'>Delete note</button>':'')+(!writer?'<button type="button" class="text-button" data-guestbook-action="report"'+attrs+'>Report</button>':'')+'</div>')+'</div></article>';
}
function guestbookProfilePanel(data,u){
 if(!data)return '';
 const own=u.id===state.me?.id;
 if(!data.enabled||!data.available)return own?'<section class="panel guestbook-profile"><h2>♡ Profile guestbook</h2><p class="fineprint">'+(data.available?'Off · invite mutual friends to leave little notes only when you choose.':'Temporarily unavailable.')+'</p><button class="secondary" type="button" data-guestbook-action="preference">Manage guestbook</button></section>':'';
 return '<section class="panel guestbook-profile"><div class="guestbook-heading"><div><h2>♡ '+(own?'My guestbook':'Guestbook')+'</h2><p class="fineprint">Little notes from mutual approved friends.</p></div><button class="secondary" type="button" data-guestbook-action="open" data-id="'+e(u.id)+'">'+(own?'Manage notes':'Open guestbook')+'</button></div>'+(own&&data.pending?'<p class="notice-box">'+Number(data.pending)+' awaiting your approval.</p>':'')+'<div class="guestbook-notes">'+(data.notes?.length?data.notes.map(n=>guestbookNoteMarkup(n,true)).join(''):'<p class="fineprint">No approved notes yet.</p>')+'</div></section>';
}
function guestbookSettingRow(){return '<div class="settings-item"><div><h3>Profile guestbook</h3><p>Optional · allow mutual approved friends to leave notes and stickers. You approve each one before it appears.</p></div><button type="button" class="secondary" data-guestbook-action="preference">Manage guestbook</button></div>'}
function guestbookActivityButton(){return '<button type="button" class="secondary" data-guestbook-action="open" data-id="'+e(state.me?.id||'')+'">My guestbook</button>'}
function guestbookPreferenceMarkup(d){
 return '<p>Your guestbook is '+(d.enabled?'on':'off')+'. Only your mutual approved followers can write or view approved notes. A note remains private between you and its writer until you explicitly approve it. You can reject or delete it at any time.</p><p class="fineprint">Pending notes expire after 7 days; approved notes after 180 days. Up to 30 notes total. Turning the guestbook off permanently removes its notes; specifically reported evidence may remain for 30 days.</p>'+(d.enabled?'<button type="button" class="danger-button" data-guestbook-action="disable">Turn off and delete notes</button>':d.available?'<form id="guestbook-enable-form"><label class="legal-check"><input type="checkbox" name="reviewed" required> I understand that approved notes and writers’ usernames are visible to my current and future mutual approved followers.</label><p class="error-text" role="alert"></p><button type="submit" class="primary">Enable my guestbook</button></form>':'<p class="notice-box">Guestbooks are not currently available in the reviewed private beta.</p>')+'<div class="dialog-actions"><button class="secondary" type="button" data-action="close">Done</button></div>';
}
function guestbookComposer(owner,birthday){
 return '<form id="guestbook-note-form" data-id="'+e(owner.id)+'" data-kind="'+(birthday?'birthday':'note')+'"><h3>'+(birthday?'🎂 Leave a birthday wish':'Leave a little note')+'</h3><label class="field">Your message (optional with a sticker)<textarea name="text" rows="3" maxlength="280" placeholder="Write something kind…">'+(birthday?'Happy birthday! ♡':'')+'</textarea></label><label class="field">Sticker<select name="sticker"><option value="">No sticker</option>'+Object.entries(guestbookStickers).map(([k,v])=>'<option value="'+k+'"'+(birthday&&k==='cake'?' selected':'')+'>'+v+' '+k+'</option>').join('')+'</select></label><label class="legal-check"><input type="checkbox" name="reviewed" required> This note is respectful and contains no private, sensitive or identifying information, links or identifiable children. If approved, my username and note may be seen by this profile’s current and future mutual approved followers. I can delete it anytime.</label><p class="error-text" role="alert"></p><button type="submit" class="primary">Send for private approval</button></form>';
}
function guestbookDialogMarkup(d){
 return '<p>'+e(d.own?'Your approved notes appear on your profile for mutual approved friends. Pending notes are shared only with you and their writer.':'Only approved guestbook notes are shown to mutual approved friends. Your own pending notes are private until the owner approves.')+'</p><div class="guestbook-notes">'+(d.notes?.length?d.notes.map(n=>guestbookNoteMarkup(n)).join(''):'<p class="fineprint">No notes yet.</p>')+'</div>'+(d.canWrite?guestbookComposer(d.profile,d.birthday):'')+'<div class="dialog-actions">'+(d.own?'<button class="secondary" type="button" data-guestbook-action="preference">Guestbook settings</button>':'')+'<button class="secondary" type="button" data-action="close">Done</button></div>';
}
async function guestbookPreference(){
 const actor=state.me?.id,seq=state.seq,ticket=++guestbookRequest,d=await api('/guestbooks/preference');
 if(actor===state.me?.id&&seq===state.seq&&ticket===guestbookRequest)dialog('Profile guestbook',guestbookPreferenceMarkup(d));
}
async function openGuestbook(profileId,birthday=false){
 const actor=state.me?.id,seq=state.seq,ticket=++guestbookRequest;
 if(!actor)return;
 try{
  const d=await api('/guestbooks/'+encodeURIComponent(profileId)+(birthday?'?kind=birthday':''));
  if(actor!==state.me?.id||seq!==state.seq||ticket!==guestbookRequest)return;
  if(birthday&&!d.birthday)throw Error('Birthday wishes unavailable.');
  dialog(birthday?'Leave a birthday wish':d.own?'My guestbook':'@'+d.profile.handle+'’s guestbook',guestbookDialogMarkup(d));
 }catch(error){if(actor!==state.me?.id||seq!==state.seq||ticket!==guestbookRequest)return;if(!birthday&&profileId===actor)await guestbookPreference();else toast(error.message||'Guestbook unavailable.')}
}
// Called by the optional independent birthday module; authorization still
// passes the same guestbook and current birthday server checks.
function openGuestbookWish(profileId){return openGuestbook(profileId,true)}
async function guestbookAfter(owner,message){
 guestbookRequest++;toast(message);
 if(state.view==='profile'||state.view==='person'){await loadView({quiet:true})}
 if(typeof refreshActivityBadge==='function')void refreshActivityBadge();
 await openGuestbook(owner);
}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-guestbook-action]');if(!b)return;ev.preventDefault();ev.stopImmediatePropagation();
 const action=b.dataset.guestbookAction,id=b.dataset.id,owner=b.dataset.owner;
 try{
  if(action==='open'){await openGuestbook(id);return}
  if(action==='preference'){await guestbookPreference();return}
  if(action==='report'){report('guestbook-note',id);return}
  if(action==='disable'){
   if(!confirm('Turn off your guestbook and permanently delete all of its notes?'))return;
   b.disabled=true;await api('/guestbooks/withdraw','POST',{confirmed:true});toast('Guestbook turned off.');if(state.view==='profile'||state.view==='person')await loadView({quiet:true});if(state.communityPaused||state.privacyPaused||state.suspension||state.termsRequired){dismiss();return}await guestbookPreference();return;
  }
  if(action==='remove'){
   if(!confirm('Permanently delete this guestbook note?'))return;
   b.disabled=true;await api('/guestbook-notes/'+encodeURIComponent(id),'DELETE');await guestbookAfter(owner,'Note deleted.');return;
  }
  if(action==='approve'||action==='reject'){
   if(!confirm(action==='approve'?'Approve this note so your mutual approved followers can see it?':'Reject and delete this private pending note?'))return;
   b.disabled=true;await api('/guestbook-notes/'+encodeURIComponent(id),'POST',{action,reviewed:true});await guestbookAfter(owner,action==='approve'?'Note approved.':'Note rejected.');
  }
 }catch(error){toast(error.message||'Guestbook unavailable.')}finally{b.disabled=false}
});
document.addEventListener('submit',async ev=>{
 const form=ev.target;if(!['guestbook-enable-form','guestbook-note-form'].includes(form.id))return;ev.preventDefault();ev.stopImmediatePropagation();
 const b=form.querySelector('button[type=submit]'),err=form.querySelector('.error-text');if(b)b.disabled=true;
 try{
  const d=new FormData(form);if(!d.get('reviewed'))throw Error('Review the guestbook audience first.');
  if(form.id==='guestbook-enable-form'){
   await api('/guestbooks/preference','POST',{enabled:true,reviewed:true});toast('Guestbook enabled.');if(state.view==='profile'||state.view==='person')await loadView({quiet:true});await openGuestbook(state.me.id);
  }else{
   await api('/guestbooks/'+encodeURIComponent(form.dataset.id),'POST',{text:d.get('text')||'',sticker:d.get('sticker')||null,kind:form.dataset.kind,reviewed:true});await guestbookAfter(form.dataset.id,'Your note was sent privately for approval.');
  }
 }catch(error){if(err)err.textContent=error.message;else toast(error.message)}finally{if(b)b.disabled=false}
});
