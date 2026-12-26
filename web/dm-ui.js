/* Private mutual messaging, text and allowlisted first-party stickers. All authorization is repeated server-side. */
const dmDrafts=new Map();
let dmRowsById=new Map(),dmSearchRowsById=new Map(),dmReplyTarget=null,dmPinFingerprint='',dmChatStamp='',dmSearchStamp='';
let dmPeerId=null,dmRefreshing=false,dmLastPoll=0,dmFingerprint='',dmInboxFingerprint='',dmMutationVersion=0;
let dmDeliveryBusy=false,dmDeliveryQueued=false,dmDeliveryLast=0,dmDeliveryTimer=null,dmLiveActor=null;
let dmLiveStop=null,dmLivePending=false,dmLiveReady=false,dmReceivedSignal=false,dmLiveGeneration=0,dmSignalTimer=null,dmTypingTimer=null,dmTypingPeer=null,dmTypingLast=0,dmTypingStopTimer=null,dmFastUntil=0;
const dmRules='Messages are for known adults who mutually follow each other and have enabled messaging. Text, original JourStory GIF stickers and references to existing posts or Reels; no uploaded files or external GIF links. Shared originals are visible only while both participants can independently view them. Do not send sensitive information, personal contact details, links, sexual or illegal content. Messages are not end-to-end encrypted. Recipients may choose to show your username and a short message preview on their device lock screen. Others near that device may see it. Only the participants can view ordinary messages in JourStory; a reported message is shared with the owner. Message status: Sent means saved by JourStory; Delivered means the recipient’s app received this message version or their registered device confirmed receiving its notification; Seen means they opened it in the conversation. When no device can confirm delivery, the status remains Sent. These states do not prove someone personally read it. Only the sender sees status on their messages. Messages expire after 30 days. Editing text never extends expiry; your own pins stay private and expire with the messages.';
function dmOwnerPanel(d){return state.admin?'<section class="panel dm-owner"><h2>Owner: invitation-only messaging</h2><p>Private messages are off until you review the additional safety and privacy assessment. Keep the 250-person, invitation-only known-adult beta and review reports promptly.</p><p><a class="text-button" href="https://github.com/juliejanssen16/JourStory/blob/main/docs/DM-SAFETY-REVIEW.md" target="_blank" rel="noopener noreferrer">Read the messaging safety review ↗</a></p>'+(d.ownerEnabled?'<button type="button" class="danger-button" data-action="dm-owner-off">Pause private messages for everyone</button>':'<form id="dm-owner-form"><label class="legal-check"><input name="reviewed" type="checkbox" required> I reviewed the messaging assessment and accept the operating responsibilities.</label><label class="legal-check"><input name="monitor" type="checkbox" required> I can check reports and act promptly, including pausing messages if I cannot monitor.</label><label class="legal-check"><input name="knownAdults" type="checkbox" required> Only known, invited adults are allowed. I will not enable this for unrestricted signup.</label><button type="submit" class="primary">Enable private messaging</button><p class="error-text" role="alert"></p></form>')+'</section>':''}
function dmInboxRows(d){
 return d.peers.length?d.peers.map(p=>'<button class="dm-peer" data-action="dm-open" data-id="'+e(p.id)+'">'+avatar(p)+'<span><strong>'+e(p.display_name)+(typeof verifiedBadge==='function'?verifiedBadge(p):'')+'</strong><small>@'+e(p.handle)+'</small></span>'+(p.unread?'<span class="dm-unread">'+e(p.unread)+' unread</span>':'<span class="fineprint">Open chat</span>')+'</button>').join(''):'<p class="notice-box">No mutual followers have enabled messages yet.</p>';
}
function dmView(d){
 dmInboxFingerprint=JSON.stringify(d.peers);dmLastPoll=Date.now();
 main.innerHTML=head('Messages','A quiet place for one-to-one conversations.','<button class="secondary" data-action="dm-refresh">Refresh</button>')+dmOwnerPanel(d)+'<section class="panel dm-settings"><h2>Your message preferences</h2><p>'+e(dmRules)+'</p>'+
 (!d.available?'<p class="notice-box">Private messaging is currently paused.</p>'+(d.enabled?'<button type="button" class="secondary" data-action="dm-disable">Turn off private messages</button>':''):d.enabled?'<button type="button" class="secondary" data-action="dm-disable">Turn off private messages</button>':'<form id="dm-enable-form"><label class="legal-check"><input type="checkbox" name="reviewed" required> I understand these rules and would like mutual followers to be able to message me.</label><button type="submit" class="primary">Enable messages for my account</button><p class="error-text" role="alert"></p></form>')+
 '<p class="fineprint">Turn off messages at any time. Existing messages remain available in your account export until they expire. Turning them off hides direct chats and permanently closes shared groups, letters and plans. Previously saved copies cannot be recalled.</p><button class="danger-button" type="button" data-action="dm-erase-all">Delete all my chats</button></section>'+
 (d.available&&d.enabled?groupInboxPanel(d)+'<section class="panel dm-inbox"><h2>Mutual connections</h2><p>Both people must turn on messages. Choose a friend to open your chat.</p>'+'<div id="dm-inbox-list">'+dmInboxRows(d)+'</div>'+'</section>':'');
}
// A fetched payload can be acknowledged even if navigation/visibility changed while it was
// in flight. Only the currently rendered visible conversation receives a Seen receipt.
async function dmRead(chat,actor=state.me?.id,rendered=true){
 if(!actor||actor!==state.me?.id||state.termsRequired||state.privacyPaused||state.suspension||state.communityPaused)return;
 const visible=rendered&&!document.hidden&&state.view==='messages'&&dmPeerId===chat.peer.id;
 const received=chat.messages.filter(m=>m.author!==actor&&!m.seen);
 const read=visible?received.map(m=>({id:m.id,revision:m.revision||1})):[];
 const readIds=new Set(read.map(m=>m.id));
 const pending=[...new Map([...received,...(chat.pins||[])].filter(m=>m.author!==actor&&m.deliveryPending===true&&!readIds.has(m.id)).map(m=>[m.id,{id:m.id,revision:m.revision||1}])).values()];
 if(read.length)try{await api('/dm/'+chat.peer.id+'/read','POST',{messages:read});if(typeof pushRefresh==='function')pushRefresh(true)}catch{}
 if(pending.length&&actor===state.me?.id)try{await api('/dm/'+chat.peer.id+'/delivered','POST',{messages:pending})}catch{}
}
async function dmLoad(seq){
 const actor=state.me?.id,peer=dmPeerId;
 const current=()=>seq===state.seq&&actor===state.me?.id&&state.view==='messages';
 if(peer&&!dmGroupId){
  // The detail endpoint already enforces both enabled accounts, mutual
  // follow approval, block/pause and invite gates before returning messages.
  try{
   const chat=await api('/dm/'+peer);if(!current()||dmPeerId!==peer){await dmRead(chat,actor,false);return;}
   dmLastPoll=Date.now();dmConversation(chat);void dmStartLive();await dmRead(chat);return;
  }catch(error){if(!current()||dmPeerId!==peer)return;dmPeerId=null;toast('This conversation is unavailable. Try opening it again.')}
 }
 const d=await api('/dm');if(!current())return;
 if(d.available&&d.enabled)void dmStartLive();else dmStopLive();
 if(dmGroupId){if(!d.available||!d.enabled){groupReset();dmView(d);return}await groupLoad(seq);return}
 dmView(d);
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
 return '<div class="dm-reaction-wrap" data-mid="'+e(mid)+'"><div class="dm-react-counts">'+dmReactionButtons(mid,reactions)+'</div><button type="button" class="text-button dm-react-toggle" data-action="dm-react-toggle" data-id="'+e(mid)+'" aria-expanded="false" aria-label="React to message" title="React">☺</button><div class="dm-react-picker" role="group" aria-label="Choose emoji reaction" hidden>'+dmReactionButtons(mid,reactions,true)+'</div></div>';
}
function dmDayKey(value){const d=new Date(value);return [d.getFullYear(),d.getMonth(),d.getDate()].join('-')}
function dmDateLabel(value,today=new Date()){
 const d=new Date(value),yesterday=new Date(today);yesterday.setDate(yesterday.getDate()-1);
 if(dmDayKey(d)===dmDayKey(today))return 'Today';
 if(dmDayKey(d)===dmDayKey(yesterday))return 'Yesterday';
 return d.toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
}
function dmMessageTime(value){return new Date(value).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})}
function dmTimelineMarkup(items,render,today=new Date()){
 let prior=null;return items.map(m=>{const key=dmDayKey(m.created),label=prior===key?'':'<div class="dm-day-divider" role="separator" aria-label="'+e(dmDateLabel(m.created,today))+'"><span>'+e(dmDateLabel(m.created,today))+'</span></div>';prior=key;return label+render(m)}).join('');
}
const dmSignature=items=>JSON.stringify([dmDayKey(Date.now()),items.map(m=>[m.id,m.author,m.body,m.gif_id,m.created,m.author===state.me?.id?[!!m.seen,!!m.delivered]:null,m.reactions||[],m.revision,m.edited_at,m.pinned,m.reply,m.storyReply,m.sharedPost,m.voice])]);
function dmShareButton(post){
 return '<button type="button" class="dm-share-button" data-action="dm-share" data-id="'+e(post.id)+'" aria-label="Send '+(post.reel_seconds?'Reel':'post')+' in a private message">'+ico('send')+' <span>Send</span></button>';
}
function dmSharedPostMarkup(shared){
 if(!shared)return '';
 if(shared.unavailable||!shared.id)return '<div class="dm-shared-post dm-shared-unavailable"><strong>Shared post or Reel</strong><span>Original unavailable or no longer shared with both of you.</span></div>';
 return '<div class="dm-shared-post"><strong>'+(shared.reel?'▷ Shared Reel':'♡ Shared post')+'</strong><span>@'+e(shared.handle)+'</span>'+(shared.caption?'<p>'+e(shared.caption)+(shared.caption.length>=220?'…':'')+'</p>':'')+'<button type="button" class="secondary" data-post="'+e(shared.id)+'">Open original '+(shared.reel?'Reel':'post')+'</button></div>';
}
async function dmShareDialog(postId){
 const owner=state.me?.id,seq=state.seq,post=postById(postId);
 if(!owner||!post)return;
 if(typeof reelStop==='function')reelStop();
 const data=await api('/dm-share/'+encodeURIComponent(postId));
 if(owner!==state.me?.id||seq!==state.seq||!postById(postId))return;
 const label=post.reel_seconds?'Reel':'post',peers=data.peers||[];
 dialog('Send '+label+' privately','<p>Share a link inside JourStory with a mutual follower who is already allowed to see the original. Sending does not change its audience or copy its photo, video or text. The original disappears from the shared card if either of you loses access.</p>'+(peers.length?'<form id="dm-share-form" data-id="'+e(postId)+'"><label class="field">Send to<select name="peer" required><option value="">Choose a mutual follower</option>'+peers.map(p=>'<option value="'+e(p.id)+'">'+e(p.display_name)+' · @'+e(p.handle)+'</option>').join('')+'</select></label><label class="field">Add a message (optional)<textarea name="text" maxlength="1000" rows="3" placeholder="Thought you might like this…"></textarea></label><label class="legal-check"><input type="checkbox" name="shareReviewed" required> I understand that only members who already have access can open the original, and it may stop being available at any time.</label>'+privacySharingCheck()+'<p class="fineprint">Recipients may choose to display your username and a generic shared-content description on their lock screen, not the original content.</p><p class="error-text" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" data-action="close">Cancel</button><button type="submit" class="primary">Send privately</button></div></form>':'<p class="notice-box">No mutual followers with messaging enabled can currently view this original.</p><button class="secondary" data-action="close">Done</button>'));
}
function dmReplyQuote(reply){
 if(!reply)return '';
 if(reply.unavailable)return '<div class="dm-quote"><strong>Reply to a message</strong><span>Original message unavailable</span></div>';
 const who=reply.author===state.me?.id?'You':'Them';
 return '<div class="dm-quote"><strong>Replying to '+who+'</strong><span>'+e(reply.changed?'Original was edited after this reply.':(reply.body||'')+(reply.gif_id?' 🖼 GIF sticker':'')+(reply.shared?' · Shared post or Reel':'')+(reply.voice?' · Voice note':''))+'</span></div>';
}
function dmStoryReplyMarkup(reply){
 if(!reply)return '';
 return '<div class="dm-quote"><strong>Story reply</strong>'+(reply.id?'<button type="button" class="text-button" data-action="story-open" data-id="'+e(reply.id)+'">View original story</button>':'<span>Original story expired or unavailable</span>')+'</div>';
}
function dmPinButton(m){return '<button class="text-button" type="button" data-action="dm-pin" data-id="'+e(m.id)+'" data-active="'+String(!m.pinned)+'" aria-pressed="'+String(!!m.pinned)+'">'+(m.pinned?'Unpin':'Pin for me')+'</button>'}
function dmReplyButton(m){return '<button class="text-button" type="button" data-action="dm-reply" data-id="'+e(m.id)+'">Reply</button>'}
function dmEditButton(m){return m.author===state.me.id?'<button class="text-button" type="button" data-action="dm-edit" data-id="'+e(m.id)+'">Edit</button>':''}
// All actions remain reachable by touch, mouse and keyboard without reserving
// a full toolbar for every message.
function dmMessageMenu(actions){
 return '<details class="dm-message-menu"><summary aria-label="Message actions" title="Message actions">⋯</summary><div class="dm-msg-actions">'+actions+'</div></details>';
}
function dmChatComposer(key,draft,voice=false){
 return '<div class="dm-compose-row"><label class="dm-compose-input"><span class="dm-sr-only">Your message</span><textarea name="text" rows="1" maxlength="1000" placeholder="Write a message…">'+e(draft||'')+'</textarea></label><button class="primary dm-send-button" type="submit" aria-label="Send message" title="Send message"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 19 9-19 9 4-9zM7 12h15"/></svg><span>Send</span></button></div><details class="dm-compose-media"'+(typeof gifDrafts!=='undefined'&&gifDrafts.has(key)?' open':'')+'><summary>＋ Emoji, GIFs'+(voice&&state.voiceAvailable?' &amp; voice notes':'')+'</summary><div class="compose-assists">'+emojiControl()+gifControl(key)+'</div>'+(voice&&typeof voiceComposer==='function'?voiceComposer():'')+'</details>'+privacySharingCheck()+'<p class="error-text" role="alert"></p>';
}
function dmChatBack(action){
 return '<button class="dm-back-button icon-btn" type="button" data-action="'+action+'" aria-label="All messages" title="All messages"><span aria-hidden="true">‹</span></button>';
}
function dmThreadMarkup(items){
 return items.length?dmTimelineMarkup(items,m=>'<article class="dm-message '+(m.author===state.me.id?'mine':'theirs')+'" data-message-id="'+e(m.id)+'" tabindex="-1"><div class="dm-bubble">'+dmReplyQuote(m.reply)+dmStoryReplyMarkup(m.storyReply)+dmSharedPostMarkup(m.sharedPost)+(m.body?'<p>'+e(m.body)+'</p>':'')+(m.gif_id?gifMarkup(m.gif_id):'')+(m.voice&&typeof voicePlayer==='function'?voicePlayer(m.voice):'')+'<div class="dm-bubble-footer"><small>'+e(dmMessageTime(m.created))+(m.edited_at?' <span class="dm-edited" title="'+e(new Date(m.edited_at).toLocaleString())+'">Edited</span>':'')+(m.author===state.me.id?' <span class="dm-read-label" aria-label="'+(m.seen?'Seen by recipient':m.delivered?'Delivered to recipient’s JourStory client':'Sent; awaiting delivery confirmation')+'">'+(m.seen?'✓✓ Seen':m.delivered?'✓✓ Delivered':'✓ Sent')+'</span>':'')+'</small><div class="dm-message-controls">'+dmReactionMarkup(m.id,m.reactions)+dmMessageMenu(dmReplyButton(m)+dmPinButton(m)+dmEditButton(m)+(m.author!==state.me.id?'<button class="text-button" type="button" data-action="dm-report" data-id="'+e(m.id)+'">Report</button>':'')+'<button class="text-button" type="button" data-action="dm-delete" data-id="'+e(m.id)+'" aria-label="Delete message for both people">Delete</button>')+'</div></div></div></article>'):'<div class="dm-empty"><h3>Say hello ♡</h3><p>No messages in this chat yet.</p></div>';
}
function dmCompactMessage(m){
 const active=main.querySelector('.dm-thread [data-message-id="'+m.id+'"]');
 return '<article class="dm-compact-message"><strong>'+e(m.author===state.me.id?'You':'Them')+' · '+e(new Date(m.created).toLocaleString())+(m.edited_at?' · Edited':'')+'</strong>'+dmStoryReplyMarkup(m.storyReply)+dmSharedPostMarkup(m.sharedPost)+'<p>'+e((m.body||'')+(m.gif_id?' 🖼 GIF sticker':''))+'</p>'+(m.voice&&typeof voicePlayer==='function'?voicePlayer(m.voice):'')+'<div class="dm-msg-actions">'+(active?'<button class="text-button" type="button" data-action="dm-jump" data-id="'+e(m.id)+'">Jump to message</button>':'')+dmReplyButton(m)+dmPinButton(m)+dmEditButton(m)+'</div></article>';
}
function dmPinsMarkup(pins){return pins.length?pins.map(dmCompactMessage).join(''):'<p class="fineprint">No pinned messages yet. Choose “Pin for me” on any message to keep it handy until it expires.</p>'}
function dmCurrentMessage(id){return dmRowsById.get(id)||dmSearchRowsById.get(id)}
function dmRememberChat(chat){
 dmRowsById=new Map([...(chat.pins||[]),...chat.messages].map(m=>[m.id,m]));
 dmChatStamp=chat.stamp||'';
 if(dmSearchStamp&&dmSearchStamp!==dmChatStamp){dmSearchRowsById.clear();dmSearchStamp='';const results=main.querySelector('#dm-search-results');if(results)results.innerHTML='<p class="fineprint">The chat has changed. Search again to see current results.</p>'}
}
function dmRenderReplyTarget(){
 const slot=main.querySelector('#dm-reply-target');if(!slot)return;
 if(!dmReplyTarget||dmReplyTarget.peer!==dmPeerId){slot.hidden=true;slot.innerHTML='';delete slot._renderedMarkup;return}
 const target=dmCurrentMessage(dmReplyTarget.id);const matches=target&&(target.revision||1)===dmReplyTarget.revision;
 const markup='<div><strong>Replying to '+(matches?e(target.author===state.me.id?'your message':'their message'):'a previous message')+'</strong><p>'+e(matches?((target.body||'')+(target.gif_id?' 🖼 GIF sticker':'')).slice(0,220):'Original message may have changed. Choose it again or cancel.')+'</p></div><button class="secondary" type="button" data-action="dm-reply-cancel">Cancel reply</button>';slot.hidden=false;if(slot._renderedMarkup!==markup){slot.innerHTML=markup;slot._renderedMarkup=markup}
}
function dmResetConversation(){dmRowsById.clear();dmSearchRowsById.clear();dmChatStamp='';dmSearchStamp='';dmPinFingerprint='';dmReplyTarget=null;}
function dmConversation(chat){
 const p=chat.peer,items=chat.messages,peer=p.id;if(dmReplyTarget?.peer!==peer)dmReplyTarget=null;dmSearchRowsById.clear();dmSearchStamp='';dmRememberChat(chat);
 main.innerHTML='<section class="panel dm-chat dm-compact-chat"><div class="dm-chat-head">'+dmChatBack('dm-back')+avatar(p)+'<div class="dm-chat-identity"><h1>'+e(p.display_name)+(typeof verifiedBadge==='function'?verifiedBadge(p):'')+'</h1><small>@'+e(p.handle)+' · <span id="dm-update-status" role="status">'+(dmLiveReady&&dmReceivedSignal?'Live':'Auto-updating')+'</span> · 30-day expiry</small></div><details class="dm-chat-options"><summary aria-label="Conversation options" title="Conversation options">⋯</summary><div class="dm-chat-options-body"><div class="dm-tools"><button class="secondary" data-action="dm-refresh">Refresh</button><button class="secondary" data-action="dm-block" data-id="'+e(peer)+'">Block</button><button class="secondary" data-action="dm-erase" data-id="'+e(peer)+'">Delete chat</button></div><details class="dm-chat-rules"><summary>Privacy &amp; message rules · 30-day expiry</summary><p class="fineprint">'+e(dmRules)+'</p></details><div class="dm-upgrade-tools"><details class="dm-pins"><summary>📌 Pinned for you (<span id="dm-pin-count">'+(chat.pins||[]).length+'</span>)</summary><p class="fineprint">Only you see your pins. They disappear when the message expires.</p><div id="dm-pin-list"></div></details><details class="dm-search"><summary>🔎 Search this conversation</summary><form id="dm-search-form"><label class="field">Search messages<input type="search" name="query" minlength="2" maxlength="100" autocomplete="off" required placeholder="Find a word or phrase…"></label><p class="fineprint">Search the last 30 days of message text and captions you typed (not the text of shared originals).</p><p class="error-text" role="alert"></p><button class="secondary" type="submit">Search</button></form><div id="dm-search-results" aria-live="polite"></div></details></div></div></details></div><div class="dm-thread" aria-label="Conversation">'+dmThreadMarkup(items)+'</div><div class="dm-typing" id="dm-typing-bubble" role="status" aria-live="polite" hidden></div><form id="dm-send-form" data-peer="'+e(peer)+'"><div id="dm-reply-target" class="dm-reply-target" hidden></div>'+dmChatComposer('dm:'+peer,dmDrafts.get(peer),true)+'</form></section>';
 main.querySelector('#dm-pin-list').innerHTML=dmPinsMarkup(chat.pins||[]);dmPinFingerprint=dmSignature(chat.pins||[]);dmRenderReplyTarget();dmFingerprint=dmSignature(items);dmLastPoll=Date.now();const thread=main.querySelector('.dm-thread');thread.scrollTop=thread.scrollHeight;dmRenderTyping(chat);dmResizeInput(main.querySelector('#dm-send-form textarea'));dmKeepLatest(thread);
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
 const menu=b.closest?.('.dm-message-menu');if(menu?.matches?.('.dm-message-menu')){menu.open=false;menu.querySelector('summary')?.focus({preventScroll:true})}
 if(a==='dm-reply'||a==='dm-jump') {const options=b.closest?.('.dm-chat-options');if(options)options.open=false}
 if(a.startsWith('dm-group-'))return groupAction(a,b);
 if(a==='dm-share'){await dmShareDialog(b.dataset.id);return}
 if(a==='dm-open'){groupReset();dmResetConversation();dmPeerId=b.dataset.id;go('messages',dmPeerId);return}
 if(a==='dm-back'){dmResetConversation();dmPeerId=null;go('messages');return}
 if(a==='dm-refresh'){await dmPoll(true);return}
 if(a==='dm-disable'){if(!confirm('Turn off messages? Direct conversations will be hidden. Fixed-roster groups, Open When letters and JourPlans permanently close, and their ordinary content is deleted for everyone. Report concerns first.'))return;await api('/dm/preference','POST',{enabled:false});groupReset();dmResetConversation();dmDrafts.clear();for(const key of gifDrafts.keys())if(key.startsWith('dm:'))gifDrafts.delete(key);dmPeerId=null;await loadView({quiet:true});return}
 if(a==='dm-owner-off'){if(!confirm('Pause private messages for everyone? Existing messages still expire normally.'))return;await api('/dm/owner','POST',{enabled:false});dmResetConversation();dmPeerId=null;await loadView({quiet:true});return}
 if(a==='dm-reply-cancel'){dmReplyTarget=null;dmRenderReplyTarget();return}
 if(a==='dm-reply'){
  const m=dmCurrentMessage(b.dataset.id);if(!m)return toast('This message is unavailable. Refresh the chat.');
  dmReplyTarget={peer:dmPeerId,id:m.id,revision:m.revision||1};dmRenderReplyTarget();main.querySelector('#dm-send-form textarea')?.focus();return;
 }
 if(a==='dm-jump'){
  const target=main.querySelector('.dm-thread [data-message-id="'+b.dataset.id+'"]');if(target){target.scrollIntoView({block:'center',behavior:document.body.classList.contains('comfort')||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});target.focus({preventScroll:true})}else toast('This older message is shown in your search or pins.');return;
 }
 if(a==='dm-pin'){
  const mid=b.dataset.id,active=b.dataset.active==='true';await api('/dm-message/'+mid+'/pin','POST',{active});dmMutationVersion++;dmLastPoll=0;
  const result=dmSearchRowsById.get(mid);if(result){result.pinned=active;const results=main.querySelector('#dm-search-results');if(results)results.querySelectorAll('[data-action="dm-pin"][data-id="'+mid+'"]').forEach(x=>{x.dataset.active=String(!active);x.setAttribute('aria-pressed',String(active));x.textContent=active?'Unpin':'Pin for me'})}
  await dmPoll(true);toast(active?'Pinned privately.':'Unpinned.');return;
 }
 if(a==='dm-edit'){
  const m=dmCurrentMessage(b.dataset.id);if(!m||m.author!==state.me.id)return toast('This message is unavailable. Refresh the chat.');
  dialog('Edit your message','<form id="dm-edit-form" data-id="'+e(m.id)+'" data-revision="'+e(m.revision||1)+'"><p>Only text can be edited. The message keeps its original expiry; your friend will see an Edited label and the read receipt resets. Replies to the previous version will show that their original changed.</p><label class="field">Message text<textarea name="text" rows="4" maxlength="1000" '+(!m.gif_id&&!m.sharedPost?'required':'')+'>'+e(m.body||'')+'</textarea></label>'+privacySharingCheck()+'<p class="error-text" role="alert"></p><div class="dialog-actions"><button class="secondary" type="button" data-action="close">Cancel</button><button class="primary" type="submit">Save edit</button></div></form>');return;
 }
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
 if(a==='dm-erase-all'){if(!confirm('Delete all direct conversations, groups and Open When letters for everyone? Ordinary messages and letters are deleted and this cannot be undone. Reported copies may remain for safety review.'))return;await api('/dm/erase-all','POST',{confirm:'DELETE'});groupReset();dmResetConversation();dmDrafts.clear();for(const key of gifDrafts.keys())if(key.startsWith('dm:'))gifDrafts.delete(key);dmPeerId=null;await loadView({quiet:true});return}
 if(a==='dm-erase'){if(!confirm('Delete this entire chat for both people? This cannot be undone. Reported copies may remain for review.'))return;await api('/dm/'+b.dataset.id+'/erase','POST',{confirm:'DELETE'});dmResetConversation();dmDrafts.delete(b.dataset.id);gifDrafts.delete('dm:'+b.dataset.id);await loadView({quiet:true});return}
 if(a==='dm-block'){if(!confirm('Block this member? Neither of you will see the other’s conversation or content. Shared groups, letters, scrapbooks and plans will close and delete ordinary shared content for everyone. Report any concerning message first.'))return;await api('/block/'+b.dataset.id,'POST',{active:true});dmResetConversation();dmDrafts.delete(b.dataset.id);gifDrafts.delete('dm:'+b.dataset.id);dmPeerId=null;go('messages');return}
}
async function dmSubmit(f){
 if(f.id.startsWith('dm-group-'))return groupSubmit(f);
 const d=new FormData(f);
 if(f.id==='dm-owner-form'){await api('/dm/owner','POST',{enabled:true,reviewed:d.has('reviewed'),monitor:d.has('monitor'),knownAdults:d.has('knownAdults')});toast('Private messaging has been enabled.');await loadView({quiet:true});}
 else if(f.id==='dm-enable-form'){await api('/dm/preference','POST',{enabled:true,reviewed:d.has('reviewed')});toast('Messages enabled for your account.');await loadView({quiet:true});}
 else if(f.id==='dm-share-form'){const owner=state.me?.id,peer=d.get('peer');await api('/dm/'+encodeURIComponent(peer),'POST',{text:d.get('text')||'',sharePost:f.dataset.id,shareReviewed:d.has('shareReviewed'),privacyReviewed:reviewedSharing(f)});if(owner===state.me?.id&&f.isConnected){dismiss();toast('Sent privately.')} }
 else if(f.id==='dm-search-form'){
  const peer=dmPeerId,actor=state.me.id;f.querySelector('.error-text').textContent='';const result=await api('/dm/'+peer+'/search','POST',{query:d.get('query')});
  await dmRead({peer:{id:peer},messages:result.messages},actor,false);
  if(!f.isConnected||document.hidden||state.view!=='messages'||dmPeerId!==peer||state.me.id!==actor)return;
  dmSearchRowsById=new Map(result.messages.map(m=>[m.id,m]));dmSearchStamp=result.stamp||'';
  main.querySelector('#dm-search-results').innerHTML='<p class="fineprint">'+(result.more?'Showing the 50 newest matches. Refine your search for more specific results.':e(result.messages.length+' matching message'+(result.messages.length===1?'':'s'))+'.')+'</p>'+result.messages.map(dmCompactMessage).join('');
 }
 else if(f.id==='dm-edit-form'){
  await api('/dm-message/'+f.dataset.id+'/edit','POST',{text:d.get('text'),privacyReviewed:reviewedSharing(f),revision:Number(f.dataset.revision)});dismiss();dmMutationVersion++;dmLastPoll=0;await dmPoll(true);toast('Message updated.');
 }
 else if(f.id==='dm-send-form'){const peer=f.dataset.peer,reply=dmReplyTarget?.peer===peer?dmReplyTarget:null;dmStopTyping(false);await api('/dm/'+peer,'POST',{...(typeof voicePayload==='function'?voicePayload(f):{}),text:d.get('text'),gifId:gifValue(f),privacyReviewed:reviewedSharing(f),replyTo:reply?.id||null,replyRevision:reply?.revision||null});if(typeof voiceDiscard==='function')voiceDiscard(f);dmDrafts.delete(peer);gifDrafts.delete('dm:'+peer);if(state.view==='messages'&&dmPeerId===peer){dmReplyTarget=null;f.reset();f.querySelector('textarea').value='';await loadView({quiet:true});}}
}

async function dmPoll(force=false,signal=false){
 if(dmGroupId)return groupPoll(force,signal);
 if(dmRefreshing||document.hidden||state.view!=='messages'||!state.me||state.termsRequired||state.privacyPaused||state.suspension||state.communityPaused||document.querySelector('#dialog[open],#cookie-dialog[open]'))return;
 const chatThread=main.querySelector('.dm-thread'),inbox=main.querySelector('#dm-inbox-list');
 if(!chatThread&&!inbox){if(force)await loadView({quiet:true});return}
 if(!force&&((!signal&&Date.now()-dmLastPoll<(dmLiveReady&&dmReceivedSignal?(chatThread?15000:30000):chatThread?(Date.now()<dmFastUntil?2500:5000):15000))||main.querySelector('button:disabled')||main.querySelector('.dm-react-picker:not([hidden]),.dm-message-menu[open]')))return;
 dmRefreshing=true;dmLastPoll=Date.now();const seq=state.seq,peer=dmPeerId,actor=state.me.id,mutation=dmMutationVersion;
 const current=()=>mutation===dmMutationVersion&&seq===state.seq&&state.view==='messages'&&dmPeerId===peer&&state.me?.id===actor;
 try{
  if(chatThread&&peer){
   const chat=await api('/dm/'+peer);if(!current()||!chatThread.isConnected){await dmRead(chat,actor,false);return;}
   if(!force&&(chatThread.querySelector('button:disabled')||chatThread.querySelector('.dm-react-picker:not([hidden]),.dm-message-menu[open]'))){await dmRead(chat,actor,false);return;}
   dmRememberChat(chat);const signature=dmSignature(chat.messages);
   if(signature!==dmFingerprint){dmFastUntil=Date.now()+60000;
    const wasBottom=chatThread.scrollHeight-chatThread.scrollTop-chatThread.clientHeight<80,top=chatThread.scrollTop,focused=document.activeElement,focusData=focused&&chatThread.contains(focused)?{action:focused.dataset.action,id:focused.dataset.id,emoji:focused.dataset.emoji}:null;
    chatThread.innerHTML=dmThreadMarkup(chat.messages);dmFingerprint=signature;
    chatThread.scrollTop=wasBottom?chatThread.scrollHeight:top;
    if(focusData?.id){[...chatThread.querySelectorAll('button')].find(x=>x.dataset.id===focusData.id&&x.dataset.action===focusData.action&&x.dataset.emoji===focusData.emoji)?.focus({preventScroll:true})}
   }
   const pinSignature=dmSignature(chat.pins||[]);if(pinSignature!==dmPinFingerprint){const list=main.querySelector('#dm-pin-list');if(list)list.innerHTML=dmPinsMarkup(chat.pins||[]);const count=main.querySelector('#dm-pin-count');if(count)count.textContent=String((chat.pins||[]).length);dmPinFingerprint=pinSignature;}
   dmRenderReplyTarget();
   const status=main.querySelector('#dm-update-status');if(status)status.textContent=dmLiveReady&&dmReceivedSignal?'Live':'Auto-updating';dmRenderTyping(chat);
   await dmRead(chat);
  }else if(inbox){
   const d=await api('/dm');if(!current()||!inbox.isConnected)return;
   if(!d.available||!d.enabled){dmView(d);return}
   groupUpdateInbox(d);const fingerprint=JSON.stringify(d.peers);if(fingerprint!==dmInboxFingerprint){inbox.innerHTML=dmInboxRows(d);dmInboxFingerprint=fingerprint;}
  }
 }catch(error){
  if(current()){
   if(/unavailable|not enabled|paused|sign in|verify your account/i.test(error.message)){dmResetConversation();dmPeerId=null;go('messages');toast(error.message)}
   else {const status=main.querySelector('#dm-update-status');if(status)status.textContent='Connection interrupted · retrying';if(force)toast(error.message)}
  }
 }finally{dmRefreshing=false}
}
// Receiving the actual pending records is distinct from reading a conversation.
// Acknowledge only IDs/revisions just returned by the authenticated endpoint.
// No message body is cached, rendered or logged by this background delivery step.
function dmDeliveryActive(actor=state.me?.id){return !!actor&&actor===state.me?.id&&!document.hidden&&!state.protectedEnrollment&&!state.termsRequired&&!state.privacyPaused&&!state.suspension&&!state.communityPaused}
function dmDeliverySchedule(force=false){
 if(!dmDeliveryActive())return;
 if(dmDeliveryBusy){dmDeliveryQueued=true;return;}
 clearTimeout(dmDeliveryTimer);dmDeliveryTimer=null;
 const delay=force?0:Math.max(0,4000-(Date.now()-dmDeliveryLast));
 if(delay)dmDeliveryTimer=setTimeout(()=>{dmDeliveryTimer=null;void dmDeliverySync()},delay);else void dmDeliverySync();
}
async function dmDeliverySync(){
 const actor=state.me?.id;if(!dmDeliveryActive(actor)||dmDeliveryBusy)return;
 dmDeliveryBusy=true;dmDeliveryLast=Date.now();const generation=dmLiveGeneration;
 const current=()=>dmDeliveryActive(actor)&&generation===dmLiveGeneration;
 try{
  for(let page=0;page<3&&current();page++){
   const d=await api('/dm/delivery-inbox');if(!current())return;
   const batches=new Map();for(const m of d.messages||[]){if(!m?.id||!m.author||m.author===actor||!Number.isSafeInteger(m.revision)||m.revision<1)continue;const list=batches.get(m.author)||[];list.push({id:m.id,revision:m.revision});batches.set(m.author,list)}
   let failed=false;for(const [peer,messages] of batches){if(!current())return;try{await api('/dm/'+peer+'/delivered','POST',{messages})}catch{failed=true}}
   if(!d.more||failed||!batches.size)break;
  }
 }catch{/* No fabricated receipt: retry on the next live signal or badge refresh. */}
 finally{dmDeliveryBusy=false;if(dmDeliveryQueued){dmDeliveryQueued=false;if(dmDeliveryActive())dmDeliverySchedule()}}
}
function dmStopLive(){
 dmLiveGeneration++;dmLiveActor=null;dmLiveReady=false;dmReceivedSignal=false;dmLivePending=false;dmDeliveryQueued=false;dmDeliveryLast=0;clearTimeout(dmSignalTimer);clearTimeout(dmDeliveryTimer);dmDeliveryTimer=null;if(dmLiveStop){dmLiveStop();dmLiveStop=null}
}
async function dmStartLive(){
 if(!dmDeliveryActive())return;const actor=state.me.id;
 if(dmLiveActor&&dmLiveActor!==actor)dmStopLive();
 if(dmLiveStop||dmLivePending)return;
 const generation=++dmLiveGeneration;dmLiveActor=actor;dmLivePending=true;
 try{
  const stop=await JSAuth.subscribeDmSignal(()=>{
   if(generation!==dmLiveGeneration||!dmDeliveryActive(actor))return;
   dmReceivedSignal=true;dmDeliverySchedule();
   if(state.view==='messages'){clearTimeout(dmSignalTimer);dmSignalTimer=setTimeout(()=>{if(dmRefreshing){dmLastPoll=0;setTimeout(()=>dmPoll(false,true),450)}else dmPoll(false,true)},120)}
  },status=>{
   if(generation!==dmLiveGeneration||!dmDeliveryActive(actor))return;dmLiveReady=status==='SUBSCRIBED';
   const label=main.querySelector('#dm-update-status');if(label)label.textContent=dmLiveReady&&dmReceivedSignal?'Live':'Auto-updating';
   if(dmLiveReady){dmDeliverySchedule();if(state.view==='messages'){dmLastPoll=0;dmPoll(false,true)}}else dmReceivedSignal=false
  });
  if(generation!==dmLiveGeneration||!dmDeliveryActive(actor)){stop();return}
  dmLiveStop=stop;
 }catch{}finally{if(generation===dmLiveGeneration)dmLivePending=false}
}
function dmLeave(){dmChatResizeObserver?.disconnect();dmChatResizeObserver=null;groupReset();dmStopTyping();clearTimeout(dmTypingTimer);dmResetConversation()}
setInterval(()=>{if(!dmDeliveryActive()){if(dmLiveStop||dmLivePending)dmStopLive();return}if(state.view==='messages')dmPoll();},2500);
document.addEventListener('visibilitychange',()=>{if(document.hidden){dmStopTyping();dmStopLive();clearTimeout(dmTypingTimer);dmSearchRowsById.clear();dmSearchStamp='';const results=main.querySelector('#dm-search-results');if(results)results.innerHTML=''}else if(dmDeliveryActive()){void dmStartLive();dmDeliverySchedule(true);if(state.view==='messages'){dmLastPoll=0;dmPoll(false,true)}}});

// Expand media tray when its explicit recording review needs attention.
document.addEventListener('invalid',ev=>{
 const tray=ev.target.closest?.('.dm-compose-media');if(tray)tray.open=true;
},true);
document.addEventListener('toggle',ev=>{
 const menu=ev.target;if(!menu.matches?.('.dm-message-menu[open]'))return;
 for(const other of main.querySelectorAll('.dm-message-menu[open]'))if(other!==menu)other.open=false;
},true);
document.addEventListener('click',ev=>{
 const chat=main.querySelector('.dm-compact-chat');if(!chat)return;
 for(const menu of chat.querySelectorAll('.dm-chat-options[open],.dm-message-menu[open]'))if(!menu.contains(ev.target))menu.open=false;
 for(const picker of chat.querySelectorAll('.dm-react-picker:not([hidden])'))if(!picker.parentElement.contains(ev.target)){picker.hidden=true;picker.parentElement.querySelector('.dm-react-toggle')?.setAttribute('aria-expanded','false')}
});
document.addEventListener('keydown',ev=>{
 if(ev.key!=='Escape')return;
 const control=ev.target.closest?.('.dm-chat-options[open],.dm-message-menu[open]');
 if(control){ev.preventDefault();control.open=false;control.querySelector('summary')?.focus()}
});
let dmChatResizeObserver=null;
function dmKeepLatest(thread){
 dmChatResizeObserver?.disconnect();dmChatResizeObserver=null;
 if(typeof ResizeObserver==='undefined'||!thread?.addEventListener)return;
 let atBottom=true,previousHeight=thread.clientHeight;
 thread.scrollTop=thread.scrollHeight;
 thread.addEventListener('scroll',()=>{if(thread.clientHeight===previousHeight)atBottom=thread.scrollHeight-thread.scrollTop-thread.clientHeight<60},{passive:true});
 const observer=new ResizeObserver(()=>{
  if(!thread.isConnected){observer.disconnect();return}
  if(thread.clientHeight!==previousHeight){
   previousHeight=thread.clientHeight;if(atBottom)thread.scrollTop=thread.scrollHeight;
  }
 });dmChatResizeObserver=observer;observer.observe(thread);
}
function dmResizeInput(input){
 if(!input?.matches?.('.dm-compose-input textarea'))return;
 // Avoid forcing an oversized composer on small or keyboard-reduced screens.
 input.style.height='auto';input.style.height=Math.min(120,Math.max(44,input.scrollHeight+2))+'px';
}
document.addEventListener('input',ev=>dmResizeInput(ev.target));
if(typeof window!=='undefined'&&window.visualViewport?.addEventListener){
 const dmViewportSize=()=>{
  document.documentElement.style.setProperty('--dm-visual-height',Math.round(window.visualViewport.height)+'px');
  document.documentElement.style.setProperty('--dm-visual-top',Math.round(window.visualViewport.offsetTop||0)+'px');
 };
 window.visualViewport.addEventListener('resize',dmViewportSize,{passive:true});window.visualViewport.addEventListener('scroll',dmViewportSize,{passive:true});dmViewportSize();
}
