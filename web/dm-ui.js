/* Private, text-only mutual messaging. All authorization is repeated server-side. */
const dmDrafts=new Map();
let dmPeerId=null,dmRefreshing=false;
const dmRules='Messages are for known adults who mutually follow each other and have enabled messaging. Do not send sensitive information, personal contact details, links, sexual or illegal content. Messages are not end-to-end encrypted. Only the participants can view ordinary messages; a reported message is shared with the owner. Messages expire after 30 days.';
function dmOwnerPanel(d){return state.admin?'<section class="panel dm-owner"><h2>Owner: invitation-only messaging</h2><p>Private messages are off until you review the additional safety and privacy assessment. Keep the 25-person, known-adult beta and review reports promptly.</p><p><a class="text-button" href="https://github.com/juliejanssen16/JourStory/blob/main/docs/DM-SAFETY-REVIEW.md" target="_blank" rel="noopener noreferrer">Read the messaging safety review ↗</a></p>'+(d.ownerEnabled?'<button type="button" class="danger-button" data-action="dm-owner-off">Pause private messages for everyone</button>':'<form id="dm-owner-form"><label class="legal-check"><input name="reviewed" type="checkbox" required> I reviewed the messaging assessment and accept the operating responsibilities.</label><label class="legal-check"><input name="monitor" type="checkbox" required> I can check reports and act promptly, including pausing messages if I cannot monitor.</label><label class="legal-check"><input name="knownAdults" type="checkbox" required> Only known, invited adults are allowed. I will not enable this for unrestricted signup.</label><button type="submit" class="primary">Enable private messaging</button><p class="error-text" role="alert"></p></form>')+'</section>':''}
function dmView(d){
 main.innerHTML=head('Messages','A quiet place for one-to-one conversations.','<button class="secondary" data-action="dm-refresh">Refresh</button>')+dmOwnerPanel(d)+'<section class="panel dm-settings"><h2>Your message preferences</h2><p>'+e(dmRules)+'</p>'+
 (!d.available?'<p class="notice-box">Private messaging is currently paused.</p>'+(d.enabled?'<button type="button" class="secondary" data-action="dm-disable">Turn off private messages</button>':''):d.enabled?'<button type="button" class="secondary" data-action="dm-disable">Turn off private messages</button>':'<form id="dm-enable-form"><label class="legal-check"><input type="checkbox" name="reviewed" required> I understand these rules and would like mutual followers to be able to message me.</label><button type="submit" class="primary">Enable messages for my account</button><p class="error-text" role="alert"></p></form>')+
 '<p class="fineprint">Turn off messages at any time. Existing messages remain available in your account export until they expire. Turning them off hides conversations; it does not erase previously saved copies.</p><button class="danger-button" type="button" data-action="dm-erase-all">Delete all my chats</button></section>'+
 (d.available&&d.enabled?'<section class="panel dm-inbox"><h2>Mutual connections</h2><p>Both people must turn on messages. Choose a friend to open your chat.</p>'+(d.peers.length?d.peers.map(p=>'<button class="dm-peer" data-action="dm-open" data-id="'+e(p.id)+'">'+avatar(p)+'<span><strong>'+e(p.display_name)+'</strong><small>@'+e(p.handle)+'</small></span>'+(p.unread?'<span class="dm-unread">'+e(p.unread)+' unread</span>':'<span class="fineprint">Open chat</span>')+'</button>').join(''):'<p class="notice-box">No mutual followers have enabled messages yet.</p>')+'</section>':'');
}
async function dmLoad(seq){
 const d=await api('/dm');if(seq!==state.seq)return;
 if(!dmPeerId){dmView(d);return}
 if(!d.available||!d.enabled||!d.peers.some(p=>p.id===dmPeerId)){dmPeerId=null;dmView(d);toast('This conversation is no longer available.');return}
 const chat=await api('/dm/'+dmPeerId);if(seq!==state.seq)return;
 dmConversation(chat);
 const ids=chat.messages.filter(m=>m.author!==state.me.id&&!m.seen).map(m=>m.id);
 if(ids.length)try{await api('/dm/'+chat.peer.id+'/read','POST',{ids})}catch{}
}
function dmConversation(chat){
 const p=chat.peer,items=chat.messages,peer=p.id;
 main.innerHTML=head(p.display_name,'@'+p.handle,'<button class="secondary" data-action="dm-back">All messages</button>')+
 '<section class="panel dm-chat"><div class="dm-chat-head">'+avatar(p)+'<div><strong>Private conversation</strong><small>Text only · 30-day expiry · refreshes while open</small></div><div class="dm-tools"><button class="secondary" data-action="dm-refresh">Refresh</button><button class="secondary" data-action="dm-block" data-id="'+e(peer)+'">Block</button><button class="secondary" data-action="dm-erase" data-id="'+e(peer)+'">Delete chat</button></div></div><p class="fineprint">'+e(dmRules)+'</p><div class="dm-thread" aria-label="Conversation">'+(items.length?items.map(m=>'<article class="dm-message '+(m.author===state.me.id?'mine':'theirs')+'"><div class="dm-bubble"><p>'+e(m.body)+'</p><small>'+e(new Date(m.created).toLocaleString())+'</small></div><div class="dm-msg-actions">'+(m.author!==state.me.id?'<button class="text-button" type="button" data-action="dm-report" data-id="'+e(m.id)+'">Report</button>':'')+'<button class="text-button" type="button" data-action="dm-delete" data-id="'+e(m.id)+'" aria-label="Delete message for both people">Delete</button></div></article>').join(''):'<div class="dm-empty"><h3>Say hello ♡</h3><p>No messages in this chat yet.</p></div>')+'</div><form id="dm-send-form" data-peer="'+e(peer)+'"><label class="comment-compose-label">Your message<textarea name="text" rows="4" maxlength="1000" required placeholder="Write a kind message…">'+e(dmDrafts.get(peer)||'')+'</textarea></label>'+privacySharingCheck()+'<p class="error-text" role="alert"></p><button class="primary" type="submit">Send message</button></form></section>';
 const thread=main.querySelector('.dm-thread');thread.scrollTop=thread.scrollHeight;
}
document.addEventListener('input',ev=>{if(ev.target.matches('#dm-send-form textarea'))dmDrafts.set(ev.target.closest('form').dataset.peer,ev.target.value)});
async function dmAction(a,b){
 if(a==='dm-open'){dmPeerId=b.dataset.id;go('messages',dmPeerId);return}
 if(a==='dm-back'){dmPeerId=null;go('messages');return}
 if(a==='dm-refresh'){await loadView({quiet:true});return}
 if(a==='dm-disable'){if(!confirm('Turn off messages? Your conversations will be hidden until you enable them again.'))return;await api('/dm/preference','POST',{enabled:false});dmDrafts.clear();dmPeerId=null;await loadView({quiet:true});return}
 if(a==='dm-owner-off'){if(!confirm('Pause private messages for everyone? Existing messages still expire normally.'))return;await api('/dm/owner','POST',{enabled:false});dmPeerId=null;await loadView({quiet:true});return}
 if(a==='dm-report'){report('message',b.dataset.id);return}
 if(a==='dm-delete'){if(!confirm('Delete this message for both people? Reported copies may remain for safety review.'))return;await api('/dm-message/'+b.dataset.id,'DELETE');await loadView({quiet:true});return}
 if(a==='dm-erase-all'){if(!confirm('Delete all of your messages and conversations for both participants? This cannot be undone. Reported copies may remain for safety review.'))return;await api('/dm/erase-all','POST',{confirm:'DELETE'});dmDrafts.clear();dmPeerId=null;await loadView({quiet:true});return}
 if(a==='dm-erase'){if(!confirm('Delete this entire chat for both people? This cannot be undone. Reported copies may remain for review.'))return;await api('/dm/'+b.dataset.id+'/erase','POST',{confirm:'DELETE'});dmDrafts.delete(b.dataset.id);await loadView({quiet:true});return}
 if(a==='dm-block'){if(!confirm('Block this member? Neither of you will see the other’s conversation or content. Report any concerning message first.'))return;await api('/block/'+b.dataset.id,'POST',{active:true});dmDrafts.delete(b.dataset.id);dmPeerId=null;go('messages');return}
}
async function dmSubmit(f){
 const d=new FormData(f);
 if(f.id==='dm-owner-form'){await api('/dm/owner','POST',{enabled:true,reviewed:d.has('reviewed'),monitor:d.has('monitor'),knownAdults:d.has('knownAdults')});toast('Private messaging has been enabled.');await loadView({quiet:true});}
 else if(f.id==='dm-enable-form'){await api('/dm/preference','POST',{enabled:true,reviewed:d.has('reviewed')});toast('Messages enabled for your account.');await loadView({quiet:true});}
 else if(f.id==='dm-send-form'){const peer=f.dataset.peer;await api('/dm/'+peer,'POST',{text:d.get('text'),privacyReviewed:reviewedSharing(f)});dmDrafts.delete(peer);if(state.view==='messages'&&dmPeerId===peer)await loadView({quiet:true});}
}

setInterval(async()=>{if(dmRefreshing||document.hidden||state.view!=='messages'||!state.me||state.termsRequired||state.privacyPaused||state.suspension||state.communityPaused||document.querySelector('#dialog[open],#cookie-dialog[open]')||document.activeElement?.closest?.('form')||main.querySelector('button:disabled'))return;dmRefreshing=true;try{await loadView({quiet:true})}finally{dmRefreshing=false}},60000);
