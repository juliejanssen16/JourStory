/* Private mutual messaging, text and allowlisted first-party stickers. All authorization is repeated server-side. */
const dmDrafts=new Map();
let dmPeerId=null,dmRefreshing=false,dmLastPoll=0,dmFingerprint='',dmInboxFingerprint='',dmMutationVersion=0;
let dmLiveStop=null,dmLivePending=false,dmLiveReady=false,dmReceivedSignal=false,dmLiveGeneration=0,dmSignalTimer=null,dmTypingTimer=null,dmTypingPeer=null,dmTypingLast=0,dmTypingStopTimer=null,dmFastUntil=0;
const dmRules='Messages are for known adults who mutually follow each other and have enabled messaging. Text and original JourStory GIF stickers only; no uploaded files or external GIF links. Do not send sensitive information, personal contact details, links, sexual or illegal content. Messages are not end-to-end encrypted. Only the participants can view ordinary messages; a reported message is shared with the owner. Messages expire after 30 days.';
function dmOwnerPanel(d){return state.admin?'<section class="panel dm-owner"><h2>Owner: invitation-only messaging</h2><p>Private messages are off until you review the additional safety and privacy assessment. Keep the 25-person, known-adult beta and review reports promptly.</p><p><a class="text-button" href="https://github.com/juliejanssen16/JourStory/blob/main/docs/DM-SAFETY-REVIEW.md" target="_blank" rel="noopener noreferrer">Read the messaging safety review ↗</a></p>'+(d.ownerEnabled?'<button type="button" class="danger-button" data-action="dm-owner-off">Pause private messages for everyone</button>':'<form id="dm-owner-form"><label class="legal-check"><input name="reviewed" type="checkbox" required> I reviewed the messaging assessment and accept the operating responsibilities.</label><label class="legal-check"><input name="monitor" type="checkbox" required> I can check reports and act promptly, including pausing messages if I cannot monitor.</label><label class="legal-check"><input name="knownAdults" type="checkbox" required> Only known, invited adults are allowed. I will not enable this for unrestricted signup.</label><button type="submit" class="primary">Enable private messaging</button><p class="error-text" role="alert"></p></form>')+'</section>':''}
function dmInboxRows(d){
 return d.peers.length?d.peers.map(p=>'<button class="dm-peer" data-action="dm-open" data-id="'+e(p.id)+'">'+avatar(p)+'<span><strong>'+e(p.display_name)+'</strong><small>@'+e(p.handle)+'</small></span>'+(p.unread?'<span class="dm-unread">'+e(p.unread)+' unread</span>':'<span class="fineprint">Open chat</span>')+'</button>').join(''):'<p class="notice-box">No mutual followers have enabled messages yet.</p>';
}
function dmView(d){
 dmInboxFingerprint=JSON.stringify(d.peers);dmLastPoll=Date.now();
 main.innerHTML=head('Messages','A quiet place for one-to-one conversations.','<button class="secondary" data-action="dm-refresh">Refresh</button>')+dmOwnerPanel(d)+'<section class="panel dm-settings"><h2>Your message preferences</h2><p>'+e(dmRules)+'</p>'+
 (!d.available?'<p class="notice-box">Private messaging is currently paused.</p>'+(d.enabled?'<button type="button" class="secondary" data-action="dm-disable">Turn off private messages</button>':''):d.enabled?'<button type="button" class="secondary" data-action="dm-disable">Turn off private messages</button>':'<form id="dm-enable-form"><label class="legal-check"><input type="checkbox" name="reviewed" required> I understand these rules and would like mutual followers to be able to message me.</label><button type="submit" class="primary">Enable messages for my account</button><p class="error-text" role="alert"></p></form>')+
 '<p class="fineprint">Turn off messages at any time. Existing messages remain available in your account export until they expire. Turning them off hides conversations; it does not erase previously saved copies.</p><button class="danger-button" type="button" data-action="dm-erase-all">Delete all my chats</button></section>'+
 (d.available&&d.enabled?'<section class="panel dm-inbox"><h2>Mutual connections</h2><p>Both people must turn on messages. Choose a friend to open your chat.</p>'+'<div id="dm-inbox-list">'+dmInboxRows(d)+'</div>'+'</section>':'');
}
async function dmRead(chat){
 if(document.hidden||state.view!=='messages'||dmPeerId!==chat.peer.id)return;
 const ids=chat.messages.filter(m=>m.author!==state.me.id&&!m.seen).map(m=>m.id);
 if(ids.length)try{await api('/dm/'+chat.peer.id+'/read','POST',{ids});if(typeof pushRefresh==='function')pushRefresh(true)}catch{}
}
async function dmLoad(seq){
 const d=await api('/dm');if(seq!==state.seq)return;
 if(d.available&&d.enabled)void dmStartLive();else dmStopLive();
 if(!dmPeerId){dmView(d);return}
 if(!d.available||!d.enabled||!d.peers.some(p=>p.id===dmPeerId)){dmPeerId=null;dmView(d);toast('This conversation is no longer available.');return}
 const chat=await api('/dm/'+dmPeerId);if(seq!==state.seq)return;
 dmConversation(chat);await dmRead(chat);
}
const dmEmojiNames=[['❤️','Love'],['👍','Like'],['🥰','Care'],['😊','Smile'],['😂','Laugh'],['😮','Wow'],['😢','Sad']];
function dmReactionButtons(mid,reactions=[],all=false){
 return dmEmojiNames.map(([emoji,title])=>{
  const r=reactions.find(x=>x.emoji===emoji),selected=!!r?.selected,count=Number(r?.count)||0;
  if(!all&&!count)return '';
  return '<button type="button" class="comment-react dm-react-chip'+(selected?' selected':'')+'" data-action="dm-react" data-id="'+e(mid)+'" data-emoji="'+e(emoji)+'" aria-label="'+e(title+' reaction'+(count?', '+count:'')+(selected?', selected':''))+'" title="'+e(title)+'" aria-pressed="'+selected+'"><span aria-hidden="true">'+emoji+'</span>'+(count?'<span class="reaction-count" aria-hidden="true">'+count+'</span>':'')+'</button>';
 }).join('');
}
function dmReactionMarkup(mid,reactions=[]){
 return '<div class="dm-reaction-wrap" data-mid="'+e(mid)+'"><div class="dm-react-counts">'+dmReactionButtons(mid,reactions)+'</div><button type="button" class="text-button dm-react-toggle" data-action="dm-react-toggle" data-id="'+e(mid)+'" aria-expanded="false">☺ React</button><div class="dm-react-picker" role="group" aria-label="Choose emoji reaction" hidden>'+dmReactionButtons(mid,reactions,true)+'</div></div>';
}
const dmSignature=items=>JSON.stringify(items.map(m=>[m.id,m.author,m.body,m.gif_id,m.created,m.author===state.me?.id?!!m.seen:false,m.reactions||[]]));
function dmThreadMarkup(items){
 return items.length?items.map(m=>'<article class="dm-message '+(m.author===state.me.id?'mine':'theirs')+'" data-message-id="'+e(m.id)+'"><div class="dm-bubble">'+(m.body?'<p>'+e(m.body)+'</p>':'')+(m.gif_id?gifMarkup(m.gif_id):'')+'<small>'+e(new Date(m.created).toLocaleString())+(m.author===state.me.id?' <span class="dm-read-label" aria-label="'+(m.seen?'Seen by recipient':'Sent')+'">'+(m.seen?'✓✓ Seen':'✓ Sent')+'</span>':'')+'</small></div>'+dmReactionMarkup(m.id,m.reactions)+'<div class="dm-msg-actions">'+(m.author!==state.me.id?'<button class="text-button" type="button" data-action="dm-report" data-id="'+e(m.id)+'">Report</button>':'')+'<button class="text-button" type="button" data-action="dm-delete" data-id="'+e(m.id)+'" aria-label="Delete message for both people">Delete</button></div></article>').join(''):'<div class="dm-empty"><h3>Say hello ♡</h3><p>No messages in this chat yet.</p></div>';
}
function dmConversation(chat){
 const p=chat.peer,items=chat.messages,peer=p.id;
 main.innerHTML=head(p.display_name,'@'+p.handle,'<button class="secondary" data-action="dm-back">All messages</button>')+
 '<section class="panel dm-chat"><div class="dm-chat-head">'+avatar(p)+'<div><strong>Private conversation</strong><small>Text &amp; GIF stickers · 30-day expiry · <span id="dm-update-status" role="status">'+(dmLiveReady&&dmReceivedSignal?'Live':'Auto-updating')+'</span></small></div><div class="dm-tools"><button class="secondary" data-action="dm-refresh">Refresh</button><button class="secondary" data-action="dm-block" data-id="'+e(peer)+'">Block</button><button class="secondary" data-action="dm-erase" data-id="'+e(peer)+'">Delete chat</button></div></div><p class="fineprint">'+e(dmRules)+'</p><div class="dm-thread" aria-label="Conversation">'+dmThreadMarkup(items)+'</div><div class="dm-typing" id="dm-typing-bubble" role="status" aria-live="polite" hidden></div><form id="dm-send-form" data-peer="'+e(peer)+'"><label class="comment-compose-label">Your message<textarea name="text" rows="4" maxlength="1000" placeholder="Write a kind message or choose a GIF…">'+e(dmDrafts.get(peer)||'')+'</textarea></label>'+'<div class="compose-assists">'+emojiControl()+gifControl('dm:'+peer)+'</div>'+privacySharingCheck()+'<p class="error-text" role="alert"></p><button class="primary" type="submit">Send message</button></form></section>';
 dmFingerprint=dmSignature(items);dmLastPoll=Date.now();const thread=main.querySelector('.dm-thread');thread.scrollTop=thread.scrollHeight;dmRenderTyping(chat);
}
function dmRenderTyping(chat){
 const bubble=main.querySelector('#dm-typing-bubble');if(!bubble)return;
 clearTimeout(dmTypingTimer);
 const ttl=Math.max(0,Number(chat.typingForMs)||0);if(ttl)dmFastUntil=Date.now()+60000;
 if(!ttl){bubble.hidden=true;bubble.textContent='';return}
 if(bubble.hidden){bubble.innerHTML='<span class="dm-typing-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>'+e(chat.peer.display_name)+' is typing…</span>';bubble.hidden=false}
 dmTypingTimer=setTimeout(()=>{if(bubble.isConnected){bubble.hidden=true;bubble.textContent=''}},ttl);
}
function dmStopTyping(notify=true){
 clearTimeout(dmTypingStopTimer);const peer=dmTypingPeer;dmTypingPeer=null;dmTypingLast=0;
 if(peer&&notify)void api('/dm/'+peer+'/typing','POST',{active:false}).catch(()=>{});
}
function dmTypingInput(peer,value){
 if(!value.trim()){dmStopTyping();return}
 if(dmTypingPeer!==peer){dmStopTyping();dmTypingPeer=peer}
 const t=Date.now();
 if(t-dmTypingLast>=4000){dmTypingLast=t;void api('/dm/'+peer+'/typing','POST',{active:true}).catch(()=>{})}
 clearTimeout(dmTypingStopTimer);dmFastUntil=Date.now()+60000;dmTypingStopTimer=setTimeout(()=>dmStopTyping(),5500);
}
document.addEventListener('input',ev=>{if(ev.target.matches('#dm-send-form textarea')){const peer=ev.target.closest('form').dataset.peer;dmDrafts.set(peer,ev.target.value);dmTypingInput(peer,ev.target.value)}});
async function dmAction(a,b){
 if(a==='dm-open'){dmPeerId=b.dataset.id;go('messages',dmPeerId);return}
 if(a==='dm-back'){dmPeerId=null;go('messages');return}
 if(a==='dm-refresh'){await dmPoll(true);return}
 if(a==='dm-disable'){if(!confirm('Turn off messages? Your conversations will be hidden until you enable them again.'))return;await api('/dm/preference','POST',{enabled:false});dmDrafts.clear();for(const key of gifDrafts.keys())if(key.startsWith('dm:'))gifDrafts.delete(key);dmPeerId=null;await loadView({quiet:true});return}
 if(a==='dm-owner-off'){if(!confirm('Pause private messages for everyone? Existing messages still expire normally.'))return;await api('/dm/owner','POST',{enabled:false});dmPeerId=null;await loadView({quiet:true});return}
 if(a==='dm-react-toggle'){
  const wrap=b.closest('.dm-reaction-wrap'),picker=wrap.querySelector('.dm-react-picker'),open=picker.hidden;
  main.querySelectorAll('.dm-react-picker').forEach(x=>{x.hidden=true;x.parentElement.querySelector('.dm-react-toggle').setAttribute('aria-expanded','false')});
  picker.hidden=!open;b.setAttribute('aria-expanded',String(open));if(open)picker.querySelector('button')?.focus();return;
 }
 if(a==='dm-react'){
  dmMutationVersion++;
  const wrap=b.closest('.dm-reaction-wrap'),mid=b.dataset.id;
  const r=await api('/dm-message/'+mid+'/reaction','POST',{emoji:b.getAttribute('aria-pressed')==='true'?null:b.dataset.emoji});
  wrap.outerHTML=dmReactionMarkup(mid,r.reactions);dmLastPoll=0;
  const updated=main.querySelector('[data-mid="'+mid+'"]');updated?.querySelector('.dm-react-toggle')?.focus({preventScroll:true});return;
 }
 if(a==='dm-report'){report('message',b.dataset.id);return}
 if(a==='dm-delete'){if(!confirm('Delete this message for both people? Reported copies may remain for safety review.'))return;await api('/dm-message/'+b.dataset.id,'DELETE');await loadView({quiet:true});return}
 if(a==='dm-erase-all'){if(!confirm('Delete all of your messages and conversations for both participants? This cannot be undone. Reported copies may remain for safety review.'))return;await api('/dm/erase-all','POST',{confirm:'DELETE'});dmDrafts.clear();for(const key of gifDrafts.keys())if(key.startsWith('dm:'))gifDrafts.delete(key);dmPeerId=null;await loadView({quiet:true});return}
 if(a==='dm-erase'){if(!confirm('Delete this entire chat for both people? This cannot be undone. Reported copies may remain for review.'))return;await api('/dm/'+b.dataset.id+'/erase','POST',{confirm:'DELETE'});dmDrafts.delete(b.dataset.id);gifDrafts.delete('dm:'+b.dataset.id);await loadView({quiet:true});return}
 if(a==='dm-block'){if(!confirm('Block this member? Neither of you will see the other’s conversation or content. Report any concerning message first.'))return;await api('/block/'+b.dataset.id,'POST',{active:true});dmDrafts.delete(b.dataset.id);gifDrafts.delete('dm:'+b.dataset.id);dmPeerId=null;go('messages');return}
}
async function dmSubmit(f){
 const d=new FormData(f);
 if(f.id==='dm-owner-form'){await api('/dm/owner','POST',{enabled:true,reviewed:d.has('reviewed'),monitor:d.has('monitor'),knownAdults:d.has('knownAdults')});toast('Private messaging has been enabled.');await loadView({quiet:true});}
 else if(f.id==='dm-enable-form'){await api('/dm/preference','POST',{enabled:true,reviewed:d.has('reviewed')});toast('Messages enabled for your account.');await loadView({quiet:true});}
 else if(f.id==='dm-send-form'){const peer=f.dataset.peer;dmStopTyping(false);await api('/dm/'+peer,'POST',{text:d.get('text'),gifId:gifValue(f),privacyReviewed:reviewedSharing(f)});dmDrafts.delete(peer);gifDrafts.delete('dm:'+peer);if(state.view==='messages'&&dmPeerId===peer){f.reset();f.querySelector('textarea').value='';await loadView({quiet:true});}}
}

async function dmPoll(force=false,signal=false){
 if(dmRefreshing||document.hidden||state.view!=='messages'||!state.me||state.termsRequired||state.privacyPaused||state.suspension||state.communityPaused||document.querySelector('#dialog[open],#cookie-dialog[open]'))return;
 const chatThread=main.querySelector('.dm-thread'),inbox=main.querySelector('#dm-inbox-list');
 if(!chatThread&&!inbox){if(force)await loadView({quiet:true});return}
 if(!force&&((!signal&&Date.now()-dmLastPoll<(dmLiveReady&&dmReceivedSignal?(chatThread?15000:30000):chatThread?(Date.now()<dmFastUntil?2500:5000):15000))||main.querySelector('button:disabled')||main.querySelector('.dm-react-picker:not([hidden])')))return;
 dmRefreshing=true;dmLastPoll=Date.now();const seq=state.seq,peer=dmPeerId,actor=state.me.id,mutation=dmMutationVersion;
 const current=()=>mutation===dmMutationVersion&&seq===state.seq&&state.view==='messages'&&dmPeerId===peer&&state.me?.id===actor;
 try{
  if(chatThread&&peer){
   const chat=await api('/dm/'+peer);if(!current()||!chatThread.isConnected)return;
   if(!force&&(chatThread.querySelector('button:disabled')||chatThread.querySelector('.dm-react-picker:not([hidden])')))return;
   const signature=dmSignature(chat.messages);
   if(signature!==dmFingerprint){dmFastUntil=Date.now()+60000;
    const wasBottom=chatThread.scrollHeight-chatThread.scrollTop-chatThread.clientHeight<80,top=chatThread.scrollTop,focused=document.activeElement,focusData=focused&&chatThread.contains(focused)?{action:focused.dataset.action,id:focused.dataset.id,emoji:focused.dataset.emoji}:null;
    chatThread.innerHTML=dmThreadMarkup(chat.messages);dmFingerprint=signature;
    chatThread.scrollTop=wasBottom?chatThread.scrollHeight:top;
    if(focusData?.id){[...chatThread.querySelectorAll('button')].find(x=>x.dataset.id===focusData.id&&x.dataset.action===focusData.action&&x.dataset.emoji===focusData.emoji)?.focus({preventScroll:true})}
   }
   const status=main.querySelector('#dm-update-status');if(status)status.textContent=dmLiveReady&&dmReceivedSignal?'Live':'Auto-updating';dmRenderTyping(chat);
   await dmRead(chat);
  }else if(inbox){
   const d=await api('/dm');if(!current()||!inbox.isConnected)return;
   if(!d.available||!d.enabled){dmView(d);return}
   const fingerprint=JSON.stringify(d.peers);if(fingerprint!==dmInboxFingerprint){inbox.innerHTML=dmInboxRows(d);dmInboxFingerprint=fingerprint;}
  }
 }catch(error){
  if(current()){
   if(/unavailable|not enabled|paused|sign in|verify your account/i.test(error.message)){dmPeerId=null;go('messages');toast(error.message)}
   else {const status=main.querySelector('#dm-update-status');if(status)status.textContent='Connection interrupted · retrying';if(force)toast(error.message)}
  }
 }finally{dmRefreshing=false}
}
function dmStopLive(){
 dmLiveGeneration++;dmLiveReady=false;dmReceivedSignal=false;dmLivePending=false;clearTimeout(dmSignalTimer);if(dmLiveStop){dmLiveStop();dmLiveStop=null}
}
async function dmStartLive(){
 if(dmLiveStop||dmLivePending||document.hidden||state.view!=='messages'||!state.me)return;
 const generation=++dmLiveGeneration;dmLivePending=true;
 try{
  const stop=await JSAuth.subscribeDmSignal(()=>{
   if(generation!==dmLiveGeneration||state.view!=='messages'||document.hidden)return;
   dmReceivedSignal=true;clearTimeout(dmSignalTimer);dmSignalTimer=setTimeout(()=>{if(dmRefreshing){dmLastPoll=0;setTimeout(()=>dmPoll(false,true),450)}else dmPoll(false,true)},120);
  },status=>{
   if(generation!==dmLiveGeneration)return;dmLiveReady=status==='SUBSCRIBED';
   const label=main.querySelector('#dm-update-status');if(label)label.textContent=dmLiveReady&&dmReceivedSignal?'Live':'Auto-updating';
   if(dmLiveReady){dmLastPoll=0;dmPoll(false,true)}else dmReceivedSignal=false
  });
  if(generation!==dmLiveGeneration||state.view!=='messages'||document.hidden){stop();return}
  dmLiveStop=stop;
 }catch{}finally{if(generation===dmLiveGeneration)dmLivePending=false}
}
function dmLeave(){dmStopTyping();dmStopLive();clearTimeout(dmTypingTimer)}
setInterval(()=>{if(state.view!=='messages'){if(dmLiveStop||dmLivePending)dmLeave();return}dmPoll();},2500);
document.addEventListener('visibilitychange',()=>{if(document.hidden){dmLeave()}else if(state.view==='messages'){dmLastPoll=0;if(main.querySelector('.dm-thread,#dm-inbox-list'))void dmStartLive();dmPoll(false,true)}});
