/* Private fixed-roster groups. Reuse existing private DM invalidations. */
const groupIcons={heart:'♡',flower:'✿',star:'★',moon:'☾',sparkle:'✦',coffee:'☕',rainbow:'🌈',friends:'🫶'};
let dmGroupId=null,groupFingerprint='',groupInboxFingerprint='',groupBusy=false,groupLastRead=0,groupReadKey='',groupDrafts=new Map();
const groupRules='Only invited adults with messaging enabled can join. The creator must be an approved mutual follower of each member; other members do not need to follow one another. Everyone can see the exact roster before accepting. Everyone must accept this exact roster before chatting. The roster is fixed. Leaving, declining, ending mutual following with the creator, blocking any participant, disabling messaging, pausing membership or deleting an account closes the group for everyone and deletes its ordinary messages immediately, even before the normal 30-day expiry. Reported evidence remains for up to 30 days. Mini emoji reactions show totals and your own choice, not a list of who reacted. Reactions are deleted with the message. Messages are not end-to-end encrypted. Each recipient may choose to show your username and a short message preview on their device lock screen. Others near that device may see it. Do not send sensitive information, external links, personal contact details or explicit/illegal material.';
const legacyGroupRules=groupRules.replace('The creator must be an approved mutual follower of each member; other members do not need to follow one another.','All members of this earlier group agreed to mutually follow each other.').replace('ending mutual following with the creator','unfollowing any participant');
function rulesForGroup(g){return g.creatorOnly?groupRules:legacyGroupRules}
function groupIcon(name){return groupIcons[name]||'♡'}
function groupInboxMarkup(items=[]){
 return items.length?items.map(g=>'<button type="button" class="dm-peer group-peer" data-action="dm-group-open" data-id="'+e(g.id)+'"><span class="group-avatar" aria-hidden="true">'+(g.state==='closed'?'×':groupIcon(g.icon))+'</span><span><strong>'+e(g.state==='closed'?'Closed group':g.name)+'</strong><small>'+e(g.state==='closed'?'Access ended · history deleted':g.state==='pending'?(g.accepted?'Waiting for everyone':'Invitation · review members'):'Private group · '+g.rosterSize+' members')+'</small></span>'+(g.state==='active'&&g.unread?'<span class="dm-unread">'+e(g.unread)+' unread</span>':'')+'</button>').join(''):'<p class="fineprint">Create a private group with two or more mutual connections.</p>';
}
function groupInboxPanel(d){groupInboxFingerprint=JSON.stringify(d.groups||[]);return '<section class="panel dm-inbox group-inbox"><div class="group-heading"><div><h2>Private groups</h2><p>All members approve a fixed roster before messaging.</p></div><button class="primary" data-action="dm-group-create" type="button">＋ New group</button></div><div id="dm-group-list">'+groupInboxMarkup(d.groups||[])+'</div></section>'}
function groupUpdateInbox(d){const slot=main.querySelector('#dm-group-list'),stamp=JSON.stringify(d.groups||[]);if(slot&&stamp!==groupInboxFingerprint){slot.innerHTML=groupInboxMarkup(d.groups||[]);groupInboxFingerprint=stamp}}
function groupReset(){dmGroupId=null;groupFingerprint='';groupReadKey='';groupLastRead=0;groupDrafts.clear();if(typeof gifDrafts!=='undefined')for(const key of gifDrafts.keys())if(key.startsWith('group:'))gifDrafts.delete(key);}
async function groupCreateDialog(){
 const data=await api('/dm');if(!data.available||!data.enabled)return toast('Enable private messaging first.');
 const peers=data.peers||[];if(peers.length<2)return toast('You need two or more mutual followers with messaging enabled.');
 dialog('New private group','<form id="dm-group-create-form"><p>'+e(groupRules)+'</p><label class="field">Group name<input name="name" maxlength="48" required placeholder="Friends ✿"></label><label class="field">Group icon<select name="icon">'+Object.entries(groupIcons).map(([v,icon])=>'<option value="'+e(v)+'">'+e(icon+' '+v)+'</option>').join('')+'</select></label><fieldset class="group-picker"><legend>Choose 2–7 mutual followers</legend>'+peers.map(p=>'<label class="legal-check"><input type="checkbox" name="member" value="'+e(p.id)+'"> '+e(p.display_name)+' (@'+e(p.handle)+')</label>').join('')+'</fieldset><p class="fineprint">Only you, as the creator, need to mutually follow each selected member. No blocked pair may share a group.</p><label class="legal-check"><input type="checkbox" name="reviewed" required> I reviewed this fixed roster and understand that ending access closes the group and deletes the ordinary messages for all participants.</label>'+privacySharingCheck()+'<p class="error-text" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" data-action="close">Cancel</button><button type="submit" class="primary">Send private invitations</button></div></form>');
}
function groupRosterMarkup(roster){return '<ul class="group-roster">'+roster.map(p=>'<li><span><strong>'+e(p.display_name)+(typeof verifiedBadge==='function'?verifiedBadge(p):'')+'</strong> <small>@'+e(p.handle)+'</small></span><small class="fineprint">'+(p.accepted_at?'✓ Accepted':'Awaiting consent')+'</small></li>').join('')+'</ul>'}
const groupEmojiNames=[['❤️','Love'],['👍','Like'],['🥰','Care'],['😊','Smile'],['😂','Laugh'],['😮','Wow'],['😢','Sad']];
let groupReactionVersion=0;
function groupReactionButtons(mid,reactions=[],all=false){
 return groupEmojiNames.map(([emoji,title])=>{
  const r=reactions.find(x=>x.emoji===emoji),selected=!!r?.selected,count=Number(r?.count)||0;
  if(!all&&!count)return '';
  return '<button type="button" class="comment-react dm-react-chip'+(selected?' selected':'')+'" data-action="dm-group-react" data-id="'+e(mid)+'" data-emoji="'+e(emoji)+'" aria-label="'+e(title+' reaction'+(count?', '+count:'')+(selected?', selected':''))+'" title="'+e(title)+'" aria-pressed="'+selected+'"><span aria-hidden="true">'+emoji+'</span>'+(count?'<span class="reaction-count" aria-hidden="true">'+count+'</span>':'')+'</button>';
 }).join('');
}
function groupReactionMarkup(mid,reactions=[]){
 return '<div class="dm-reaction-wrap" data-mid="'+e(mid)+'"><div class="dm-react-counts">'+groupReactionButtons(mid,reactions)+'</div><button type="button" class="text-button dm-react-toggle" data-action="dm-group-react-toggle" data-id="'+e(mid)+'" aria-expanded="false" aria-label="React to message" title="React">☺</button><div class="dm-react-picker" role="group" aria-label="Choose emoji reaction" hidden>'+groupReactionButtons(mid,reactions,true)+'</div></div>';
}
function groupThreadMarkup(chat){
 return chat.messages.length?dmTimelineMarkup(chat.messages,m=>{
  const p=chat.roster.find(x=>x.id===m.author),mine=m.author===state.me.id;
  return '<article class="dm-message '+(mine?'mine':'theirs')+'" id="group-message-'+e(m.id)+'" tabindex="-1"><div class="dm-bubble"><strong class="group-author">'+e(mine?'You':p?.display_name||'Member')+(typeof verifiedBadge==='function'?verifiedBadge(p):'')+'</strong>'+(m.body?'<p>'+(typeof mentionMarkup==='function'?mentionMarkup(m.body,m.mentions):e(m.body))+'</p>':'')+(m.gif_id?gifMarkup(m.gif_id):'')+'<div class="dm-bubble-footer"><small>'+e(dmMessageTime(m.created))+'</small><div class="dm-message-controls">'+groupReactionMarkup(m.id,m.reactions||[])+dmMessageMenu(mine?'<button class="text-button" type="button" data-action="dm-group-delete-message" data-id="'+e(m.id)+'">Delete for group</button>':'<button class="text-button" type="button" data-action="dm-group-report" data-id="'+e(m.id)+'">Report</button>')+'</div></div></div></article>';
 }):'<div class="dm-empty"><h3>Say hello ♡</h3><p>Your private group is ready.</p></div>';
}
function groupRender(chat){
 const g=chat.group,id=g.id;groupFingerprint=JSON.stringify(chat);dmLastPoll=Date.now();
 if(g.state==='closed'){groupDrafts.delete(id);gifDrafts.delete('group:'+id);main.innerHTML=head('Closed group','Access has ended.','<button class="secondary" data-action="dm-group-back">All messages</button>')+'<section class="panel"><h2>This group is closed</h2><p>The fixed roster is no longer available, an invitation expired, or someone declined or left. Its ordinary message history has been deleted or is unavailable; the group cannot reopen. Create a new group with a new set of approvals.</p></section>';return}
 const title=groupIcon(g.icon)+' '+g.name,close='<button type="button" class="danger-button" data-action="dm-group-leave" data-id="'+e(id)+'">'+(g.state==='pending'?'Decline / close group':'Leave & close group')+'</button>';
 if(g.state==='pending'){
  main.innerHTML=head(title,'Private group invitation · expires after 7 days','<button class="secondary" data-action="dm-group-back">All messages</button>')+'<section class="panel"><h2>Review the exact roster</h2>'+groupRosterMarkup(chat.roster)+'<p>'+e(rulesForGroup(g))+'</p>'+(g.accepted?'<p class="notice-box">You accepted. Waiting for the other invited members. No messages can be sent yet.</p>':'<form id="dm-group-accept-form" data-id="'+e(id)+'" data-roster="'+e(chat.rosterKey)+'"><label class="legal-check"><input name="reviewed" type="checkbox" required> I approve this exact group, understand the privacy rules and agree to the permanent closure and deletion rules above.</label><p class="error-text" role="alert"></p><button class="primary" type="submit">Accept invitation</button></form>')+'<div class="dialog-actions">'+close+'</div></section>';return;
 }
 main.innerHTML='<section class="panel dm-chat group-chat dm-compact-chat"><div class="dm-chat-head">'+dmChatBack('dm-group-back')+'<span class="group-avatar" aria-hidden="true">'+groupIcon(g.icon)+'</span><div class="dm-chat-identity"><h1>'+e(g.name)+'</h1><small>'+g.rosterSize+' participants · 30-day expiry</small></div><details class="dm-chat-options"><summary aria-label="Conversation options" title="Conversation options">⋯</summary><div class="dm-chat-options-body"><div class="dm-tools"><button class="secondary" data-action="dm-group-refresh">Refresh</button>'+close+'</div><details class="dm-chat-rules"><summary>Group members and privacy rules</summary>'+groupRosterMarkup(chat.roster)+'<p class="fineprint">'+e(rulesForGroup(g))+'</p></details></div></details></div><div class="dm-thread group-thread" aria-label="Group conversation">'+groupThreadMarkup(chat)+'</div><form id="dm-group-send-form" data-id="'+e(id)+'">'+dmChatComposer('group:'+id,groupDrafts.get(id))+'</form></section>';
 const thread=main.querySelector('.group-thread');thread.scrollTop=thread.scrollHeight;dmResizeInput(main.querySelector('#dm-group-send-form textarea'));dmKeepLatest(thread);
}
async function groupRead(chat){
 if(document.hidden||state.view!=='messages'||dmGroupId!==chat.group.id||chat.group.state!=='active')return;
 const max=Math.max(0,...chat.messages.map(m=>Number(m.created)||0));
 if(!max||groupReadKey===chat.group.id&&groupLastRead>=max)return;
 try{await api('/groups/'+chat.group.id+'/read','POST',{through:max});if(dmGroupId===chat.group.id){groupReadKey=chat.group.id;groupLastRead=max;if(typeof pushRefresh==='function')pushRefresh(true)}}catch{}
}
async function groupLoad(seq){
 const id=dmGroupId,actor=state.me?.id;try{const chat=await api('/groups/'+id);if(seq!==state.seq||dmGroupId!==id||actor!==state.me?.id)return;groupRender(chat);await groupRead(chat)}
 catch(error){if(seq===state.seq&&dmGroupId===id){groupReset();await loadView({quiet:true});toast(error.message)}}
}
async function groupPoll(force=false,signal=false){
 if(groupBusy||document.hidden||state.view!=='messages'||!dmGroupId||!state.me||state.termsRequired||state.privacyPaused||state.suspension||state.communityPaused||document.querySelector('#dialog[open],#cookie-dialog[open]'))return;
 if(!force&&!signal&&Date.now()-dmLastPoll<10000)return;if(!force&&(main.querySelector('button:disabled')||main.querySelector('.dm-react-picker:not([hidden]),.dm-message-menu[open]')))return;
 groupBusy=true;dmLastPoll=Date.now();const id=dmGroupId,seq=state.seq,actor=state.me.id,reactionVersion=groupReactionVersion;
 const current=()=>!document.hidden&&state.view==='messages'&&state.seq===seq&&dmGroupId===id&&state.me?.id===actor&&groupReactionVersion===reactionVersion;
 try{const chat=await api('/groups/'+id);if(!current())return;const stamp=JSON.stringify(chat);
  if(!force&&main.querySelector('.dm-message-menu[open],.dm-react-picker:not([hidden])'))return;
  if(stamp!==groupFingerprint){const thread=main.querySelector('.group-thread');if(thread&&chat.group.state==='active'){const top=thread.scrollTop,bottom=thread.scrollHeight-top-thread.clientHeight<60;thread.innerHTML=groupThreadMarkup(chat);thread.scrollTop=bottom?thread.scrollHeight:top;groupFingerprint=stamp}else groupRender(chat)}
  await groupRead(chat);
 }catch(error){if(current()&&/unavailable|not enabled|paused|sign in/i.test(error.message)){groupReset();await loadView({quiet:true});toast(error.message)}else if(current()&&force)toast(error.message)}finally{groupBusy=false}
}
document.addEventListener('input',ev=>{if(ev.target.matches('#dm-group-send-form textarea'))groupDrafts.set(ev.target.closest('form').dataset.id,ev.target.value)});
async function groupAction(a,b){
 if(a==='dm-group-create')return groupCreateDialog();
 if(a==='dm-group-open'){dmStopTyping();dmResetConversation();dmPeerId=null;dmGroupId=b.dataset.id;groupFingerprint='';groupReadKey='';await loadView({quiet:true});return}
 if(a==='dm-group-back'){groupReset();go('messages');return}
 if(a==='dm-group-refresh')return groupPoll(true);
 if(a==='dm-group-leave'){if(!confirm('Close this group for everyone? All ordinary group messages are deleted immediately. Report concerning messages first. This cannot be undone.'))return;await api('/groups/'+b.dataset.id+'/leave','POST',{confirm:true});await groupPoll(true);return}
 if(a==='dm-group-react-toggle'){
  const wrap=b.closest('.dm-reaction-wrap'),picker=wrap.querySelector('.dm-react-picker'),open=picker.hidden;
  main.querySelectorAll('.dm-react-picker').forEach(x=>{x.hidden=true;x.parentElement.querySelector('.dm-react-toggle').setAttribute('aria-expanded','false')});
  picker.hidden=!open;b.setAttribute('aria-expanded',String(open));if(open)picker.querySelector('button')?.focus();return;
 }
 if(a==='dm-group-react'){
  const gid=dmGroupId,actor=state.me?.id,seq=state.seq,wrap=b.closest('.dm-reaction-wrap'),mid=b.dataset.id;
  groupReactionVersion++;
  const response=await api('/groups/'+gid+'/reaction','POST',{message:mid,emoji:b.getAttribute('aria-pressed')==='true'?null:b.dataset.emoji});
  if(dmGroupId!==gid||state.me?.id!==actor||state.seq!==seq||!wrap.isConnected)return;
  wrap.outerHTML=groupReactionMarkup(mid,response.reactions);dmLastPoll=0;
  main.querySelector('[data-mid="'+mid+'"]')?.querySelector('.dm-react-toggle')?.focus({preventScroll:true});return;
 }
 if(a==='dm-group-report'){report('group-message',b.dataset.id);return}
 if(a==='dm-group-delete-message'){if(!confirm('Delete your message for the entire group? Reported copies may remain for safety review.'))return;await api('/groups/'+dmGroupId+'/delete-message','POST',{id:b.dataset.id,confirm:true});await groupPoll(true)}
}
async function groupSubmit(f){
 const d=new FormData(f);
 if(f.id==='dm-group-create-form'){
  const r=await api('/groups','POST',{name:d.get('name'),icon:d.get('icon'),members:d.getAll('member'),reviewed:d.has('reviewed'),privacyReviewed:reviewedSharing(f)});
  dismiss();dmGroupId=r.id;dmPeerId=null;await loadView({quiet:true});toast('Private group invitations created.');
 }else if(f.id==='dm-group-accept-form'){
  await api('/groups/'+f.dataset.id+'/accept','POST',{reviewed:d.has('reviewed'),rosterKey:f.dataset.roster});await groupPoll(true);toast('Group invitation accepted.');
 }else if(f.id==='dm-group-send-form'){
  const id=f.dataset.id;await api('/groups/'+id+'/send','POST',{text:d.get('text'),gifId:gifValue(f),privacyReviewed:reviewedSharing(f)});
  groupDrafts.delete(id);gifDrafts.delete('group:'+id);if(dmGroupId===id&&f.isConnected){f.reset();f.querySelector('textarea').value='';await loadView({quiet:true})}
 }
}
