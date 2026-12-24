/* Opt-in native notifications and unread badges. No permission prompts until
   the member opens settings and explicitly chooses to enable this device. */
const pushPersistentVersion='2026-12-23-device-2',pushDeviceMarkerKey='jourstory-push-device-v2';
const pushChoices=[['messages','Direct messages'],['comments','Comments and replies'],['reactions','Likes and emoji reactions'],['connections','Follow requests and approvals'],['edits','Post edit approval requests'],['subscriptions','Posts and stories from profiles with your bell on']];
let pushLocalEnabled=false,pushBusy=false,pushRefreshPending=false,pushTimer=null,pushLast=0,pushSnapshot=null,pushGeneration=0;
function pushSupported(){return isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window}
function pushKey(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0))}
async function pushHash(s){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('')}
// The marker only exists for explicitly enabled persistent notifications. It
// contains no endpoint, keys, content or session credentials. Its sole purpose
// is to withdraw this device if the browser later removes its subscription.
function pushReadMarker(){try{const m=JSON.parse(localStorage.getItem(pushDeviceMarkerKey)||'null');return m&&/^[a-f0-9-]{36}$/.test(m.owner)&&/^[a-f0-9-]{36}$/.test(m.id)?m:null}catch{return null}}
function pushRememberDevice(owner,id){const old=pushReadMarker();if(old?.owner===owner&&old.id===id)return;try{localStorage.setItem(pushDeviceMarkerKey,JSON.stringify({owner,id}))}catch{}}
function pushForgetDevice(){try{localStorage.removeItem(pushDeviceMarkerKey)}catch{}}
async function pushReconcileDevice(d,sub,owner,marker,current){
 const hash=sub?await pushHash(sub.endpoint):null;
 if(!current())return null;
 const matched=d.devices.find(x=>x.endpoint_hash===hash)||null;
 const local=Notification.permission==='granted'?matched:null;
 const prior=pushReadMarker();
 const obsolete=marker&&prior?.owner===owner&&marker.owner===owner&&prior.id===marker.id&&marker.id!==local?.id&&d.devices.some(x=>x.id===marker.id)?marker.id:null;
 const revoked=matched&&!local?matched.id:null;
 for(const id of new Set([obsolete,revoked].filter(Boolean))){
  if(!current())return null;
  try{await api('/push/withdraw','POST',{id});d.devices=d.devices.filter(x=>x.id!==id)}catch{}
 }
 if(!current())return null;
 if(local?.expires===null)pushRememberDevice(owner,local.id);
 else if(prior?.owner===owner&&!d.devices.some(x=>x.id===prior.id))pushForgetDevice();
 return local;
}
function pushRow(){return '<div class="settings-item"><div><h3>Device notifications</h3><p>Optional alerts on your phone or computer. Choose whether your lock screen shows new message previews, event types only or generic alerts.</p></div><button type="button" class="secondary" data-push-action="manage">Manage</button></div><div class="settings-item"><div><h3>In-app alerts and profile bells</h3><p>Show gentle popups while using JourStory and choose whose new posts and stories you hear about.</p></div><button type="button" class="secondary" data-push-action="in-app">Manage</button></div>'}
function profileBellMarkup(profile,bell){
 if(!bell?.available)return '';
 return '<button class="icon-btn profile-notification-bell'+(bell.enabled?' selected':'')+'" type="button" data-action="profile-bell" data-id="'+e(profile.id)+'" aria-label="'+(bell.enabled?'Turn off post and story alerts':'Turn on post and story alerts')+'" title="'+(bell.enabled?'Notifications on · turn off':'Notify me of new posts and stories')+'" aria-pressed="'+String(!!bell.enabled)+'">'+(typeof ico==='function'?ico('bell'):'🔔')+'</button>';
}
async function profileBellToggle(b){
 const actor=state.me?.id,target=b.dataset.id,enabled=b.getAttribute('aria-pressed')!=='true';
 if(enabled&&!confirm('Get alerts for future posts and stories this person shares with you? Your bell choice is private. Device alerts also require that notification type to be enabled in Settings.'))return;
 b.disabled=true;try{const d=await api('/profile-bell/'+target,'POST',{enabled,reviewed:true});if(actor!==state.me?.id||!pushActive())return;if(b.isConnected){b.setAttribute('aria-pressed',String(!!d.enabled));b.classList.toggle('selected',!!d.enabled);b.setAttribute('aria-label',d.enabled?'Turn off post and story alerts':'Turn on post and story alerts');b.title=d.enabled?'Notifications on · turn off':'Notify me of new posts and stories'}if(!d.enabled)pushHidePopup();toast(d.enabled?'Profile alerts are on.':'Profile alerts are off.');await pushRefresh(true)}finally{b.disabled=false}
}
let pushPopupOwner=null,pushPopupBaseline=false,pushPopupSeen=new Set(),pushPopupCurrent=null,pushPopupTimer=null;
const pushPopupText={message:'sent you a private message', 'group-message':'sent a group message',post:'shared a new post',story:'shared a new story',like:'liked your post','story-like':'liked your story',reaction:'reacted to your comment','dm-reaction':'reacted to your message','group-reaction':'reacted to your group message',comment:'commented on your post',reply:'replied to a comment','follow-request':'sent a follow request','follow-approved':'approved your follow request','edit-review':'edited a post you interacted with'};
function pushPopupDetail(item){
 const emoji=['❤️','👍','🥰','😊','😂','😮','😢'].includes(item.reaction)?item.reaction:null;
 if(emoji&&['reaction','dm-reaction','group-reaction'].includes(item.kind))return pushPopupText[item.kind].replace('reacted','reacted '+emoji);
 const media={gif:'a GIF',sticker:'a sticker','animated-sticker':'an animated sticker',emoji:'a custom emoji'};
 if(['message','group-message'].includes(item.kind)&&Object.hasOwn(media,item.mediaKind))return 'sent '+media[item.mediaKind]+(item.kind==='group-message'?' in a group':'');
 return pushPopupText[item.kind];
}
function pushHidePopup(){if(pushPopupTimer!==null)clearTimeout(pushPopupTimer);pushPopupTimer=null;pushPopupCurrent=null;document.querySelector?.('#push-in-app-popup')?.remove()}
function pushResetPopups(){pushPopupOwner=null;pushPopupBaseline=false;pushPopupSeen.clear();pushHidePopup()}
function pushPopupSnapshotUpdate(d){
 if(!d||!state.me||!pushActive()||document.hidden){pushHidePopup();return}
 const owner=state.me.id;if(pushPopupOwner!==owner){pushResetPopups();pushPopupOwner=owner}
 if(d.enabled===false){pushPopupBaseline=false;pushHidePopup();return}
 const items=Array.isArray(d.items)?d.items.filter(x=>Object.hasOwn(pushPopupText,x.kind)&&typeof x.id==='string'&&typeof x.handle==='string'&&/^[a-z0-9_]{3,24}$/.test(x.handle)):[],fresh=items.filter(x=>!pushPopupSeen.has(x.id));
 // Initial/account-change snapshots seed the baseline; never replay an old unread backlog.
 if(!pushPopupBaseline){pushPopupBaseline=true;for(const x of items)pushPopupSeen.add(x.id);return}
 for(const x of items)pushPopupSeen.add(x.id);
 while(pushPopupSeen.size>250)pushPopupSeen.delete(pushPopupSeen.values().next().value);
 if(pushPopupCurrent&&!items.some(x=>x.id===pushPopupCurrent.id))pushHidePopup();
 if(!fresh.length)return;
 // At most one gentle popup per existing status refresh, including during bursts.
 const item=fresh[0];pushHidePopup();pushPopupCurrent=item;
 const box=document.createElement('aside');box.id='push-in-app-popup';box.className='push-in-app-popup';box.setAttribute('role','status');box.setAttribute('aria-live','polite');
 const strong=document.createElement('strong');strong.textContent='JourStory ♡';
 const text=document.createElement('p');text.textContent='@'+item.handle+' '+pushPopupDetail(item)+'.'+(fresh.length>1?' + '+(fresh.length-1)+' more new update'+(fresh.length===2?'':'s')+'.':'');
 const controls=document.createElement('div');controls.className='push-in-app-actions';
 const open=document.createElement('button');open.className='secondary';open.type='button';open.textContent='Open';open.dataset.pushAction='popup-open';
 const close=document.createElement('button');close.className='text-button';close.type='button';close.textContent='Dismiss';close.dataset.pushAction='popup-close';
 controls.append(open,close);box.append(strong,text,controls);document.body.appendChild(box);pushPopupTimer=setTimeout(pushHidePopup,7000);
}
async function pushPopupOpen(){
 const item=pushPopupCurrent;pushHidePopup();if(!item||!pushActive()||document.hidden)return;
 if(['message','dm-reaction'].includes(item.kind)&&item.actor){go('messages',item.actor);return}
 if(['group-message','group-reaction'].includes(item.kind)&&item.group){go('messages');await groupAction('dm-group-open',{dataset:{id:item.group}});return}
 if(item.story){await storyViewer(item.story);return}
 if(item.kind==='edit-review'){go('edit-reviews');return}
 if(item.post){go('post',item.post);return}
 if(item.kind==='follow-request'||item.kind==='follow-approved'){go('connections');return}
 go('activity');
}
async function pushInAppDialog(){
 const actor=state.me?.id,d=await api('/notification-preferences');if(actor!==state.me?.id||!pushActive())return;
 dialog('In-app alerts and profile bells','<p>New messages and activity can show a brief popup while you are actively using JourStory. Popups show the kind of event, an authorised username, a chosen emoji reaction or a fixed GIF/sticker label, not message text, photos or post bodies. They never replay your old unread backlog.</p><div class="settings-item"><div><strong>In-app popups</strong><p>Turn this off for a quieter experience. Activity and unread badges still work.</p></div><button type="button" class="secondary" data-push-action="popup-preference" data-enabled="'+String(!d.popups)+'" aria-pressed="'+String(!!d.popups)+'">'+(d.popups?'On · turn off':'Off · turn on')+'</button></div><h3>Profiles with your bell on</h3><p>Only future posts and stories this person shares with you. Your list is private and can be changed anytime.</p>'+(d.bells.length?d.bells.map(p=>'<div class="settings-item"><strong>@'+e(p.handle)+'</strong><button type="button" class="secondary" data-push-action="bell-off" data-id="'+e(p.id)+'">Turn off</button></div>').join(''):'<p class="fineprint">No profile bells enabled. Tap the bell on a profile you already follow.</p>')+'<p class="fineprint">For system notifications, also enable the followed-profile notification category in Device notifications.</p><div class="dialog-actions"><button class="secondary" data-action="close">Done</button></div>');
}
let pushPreviewOfferId=null;
function pushHidePreviewOffer(){pushPreviewOfferId=null;document.querySelector?.('#push-preview-offer')?.remove()}
function pushPreviewNeedsChoice(device){return !!device&&Object.hasOwn(device,'preview_choice_at')&&device.preview_choice_at==null&&Array.isArray(device.categories)&&device.categories.includes('messages')}
function pushPreviewOfferMarkup(){return '<h3>Message previews on this device</h3><p>Choose whether new private message notifications show the sender’s username and up to 100 characters of message text, GIF/sticker labels and emoji reactions to your messages or comments on your lock screen. Anyone who can see your screen may read it; the push is encrypted but a delivered alert cannot be recalled. No photos, links or attachments themselves are shown.</p><form id="push-preview-choice-form"><fieldset><legend>What should this device show?</legend><label class="legal-check"><input type="radio" name="messagePreviewChoice" value="show" checked required> Show message previews</label><label class="legal-check"><input type="radio" name="messagePreviewChoice" value="hide" required> Hide message contents</label></fieldset><p class="fineprint">Your prior notification setting stays unchanged until you save. You can change this anytime in Device notifications.</p><p class="error-text" role="alert"></p><button class="primary" type="submit">Save my choice</button></form>'}
function pushOfferPreview(local,member,generation){
 if(document.hidden||!pushActive()||!pushPreviewNeedsChoice(local)){pushHidePreviewOffer();return}
 if(pushPreviewOfferId===local.id&&document.querySelector('#push-preview-offer'))return;
 pushHidePreviewOffer();pushPreviewOfferId=local.id;
 const box=document.createElement('aside');box.id='push-preview-offer';box.className='push-preview-offer';box.setAttribute('role','region');box.setAttribute('aria-label','Message preview privacy choice');
 box.innerHTML=pushPreviewOfferMarkup();document.body.appendChild(box);
 const form=box.querySelector('form');
 form.addEventListener('submit',async ev=>{
  ev.preventDefault();ev.stopPropagation();if(!form.reportValidity())return;
  const current=()=>state.me?.id===member&&pushGeneration===generation&&pushActive()&&pushPreviewOfferId===local.id;
  const button=form.querySelector('button[type=submit]'),err=form.querySelector('.error-text');button.disabled=true;err.textContent='';
  try{
   const reg=await pushExistingReg(),sub=await reg?.pushManager.getSubscription();
   if(!sub||!current())throw Error('This device is no longer registered. Open Device notifications to review.');
   const selected=form.querySelector('[name=messagePreviewChoice]:checked');
   if(!selected)throw Error('Choose to show or hide message contents.');
   // Save only this current authenticated device, without re-registering or changing its original expiry.
   const d=await api('/push/message-preview','POST',{id:local.id,endpoint:sub.endpoint,messagePreviews:selected.value==='show',reviewed:true,interactionReviewed:true});
   if(!current())return;local.message_previews=d.messagePreviews;local.preview_choice_at=d.previewChoiceAt;local.interaction_preview_at=d.interactionPreviewAt;pushHidePreviewOffer();toast(d.messagePreviews?'Message previews enabled on this device.':'Message contents hidden on this device.');await pushRefresh(true);
  }catch(error){if(form.isConnected)err.textContent=error.message||'Could not save your choice.'}
  finally{button.disabled=false}
 });
}
function pushSetBadge(counts){
 const total=Math.max(0,Math.min(999,Number(counts?.total)||0));
 document.title=(total?'('+total+') ':'')+'JourStory · Make every moment matter';
 const next=counts||{activity:0,messages:0,connections:0,total:0};const changed=JSON.stringify(next)!==JSON.stringify(state.pushUnread)||state.unread!==next.activity;state.pushUnread=next;state.unread=next.activity;
 if(changed&&typeof nav==='function')nav();
 if(typeof Notification!=='undefined'&&Notification.permission==='granted'){
  const p=total&&pushLocalEnabled?navigator.setAppBadge?.(total):navigator.clearAppBadge?.();if(p?.catch)p.catch(()=>{});
 }
}
function pushResetUI(){if(pushTestCurrent?.timer)clearTimeout(pushTestCurrent.timer);pushTestCurrent=null;pushRefreshPending=false;pushHidePreviewOffer();pushResetPopups();pushGeneration++;pushLocalEnabled=false;pushSnapshot=null;pushLast=0;pushSetBadge(null);if(typeof dmStopLive==='function')dmStopLive()}
function pushActive(){return state.me&&!state.termsRequired&&!state.privacyPaused&&!state.suspension&&!state.communityPaused}
async function pushRefresh(force=false){
 if(!pushActive()){pushResetUI();return false}
 if(document.hidden&&!force)return false;
 if(pushBusy){if(force)pushRefreshPending=true;return false;}
 if(!force&&Date.now()-pushLast<60000)return false;
 pushBusy=true;pushLast=Date.now();const member=state.me.id,generation=pushGeneration;
 try{const d=await api('/push/status');const current=()=>generation===pushGeneration&&state.me?.id===member&&pushActive();if(!current())return false;pushSnapshot=d;if(typeof dmStartLive==='function')void dmStartLive();if(Number(d.counts?.messages)>0&&typeof dmDeliverySchedule==='function')dmDeliverySchedule();let enabled=false,local=null;
  try{if(pushSupported()){const marker=pushReadMarker(),reg=await pushExistingReg(),sub=await reg?.pushManager.getSubscription();local=await pushReconcileDevice(d,sub,member,marker,current);enabled=!!local}}catch{}
  if(!current())return false;pushLocalEnabled=enabled&&d.available;pushSetBadge(d.counts);pushPopupSnapshotUpdate(d.popups);if(d.ownerRenewal&&typeof protectedRenewalPopup==='function')protectedRenewalPopup(d.ownerRenewal);if(d.available&&enabled)pushOfferPreview(local,member,generation);else pushHidePreviewOffer();return true}
 catch{/* In-app pages continue functioning without push. */return false}
 finally{pushBusy=false;if(pushRefreshPending){pushRefreshPending=false;void pushRefresh(true)}}
}
let pushWorkerUpdateRequested=false;
function startPushRefresh(){
 if(pushTimer)return;
 if(!pushWorkerUpdateRequested){pushWorkerUpdateRequested=true;void pushExistingReg().then(reg=>reg?.update?.()).catch(()=>{})}
 pushTimer=setInterval(()=>pushRefresh(),60000);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){pushHidePopup();pushHidePreviewOffer()}else pushRefresh(true)});
 if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',ev=>{
  if(ev.data?.type==='jourstory-push-refresh')pushRefresh(true);
  if(ev.data?.type==='jourstory-push-test-result'&&typeof ev.data.displayed==='boolean')pushTestWorkerResult(ev.data.displayed);
  if(ev.data?.type==='jourstory-push-open'&&['messages','activity','connections','moderation'].includes(ev.data.route)){if(pushActive()&&(ev.data.route!=='moderation'||state.admin)){go(ev.data.route);if(ev.data.route==='moderation'&&typeof protectedAdultDialog==='function')void protectedAdultDialog('moderation');pushRefresh(true)}}
 });
}
async function pushExistingReg(){return pushSupported()?navigator.serviceWorker.getRegistration('/'):null}
async function pushClearLocal(){
 try{const reg=await pushExistingReg(),sub=await reg?.pushManager.getSubscription();if(sub)await sub.unsubscribe();if(reg)for(const notice of await reg.getNotifications())notice.close()}catch{}
 pushForgetDevice();
 try{await navigator.clearAppBadge?.()}catch{}
}
async function pushBeforeSignOut(){
 // Revoke the server device first when online, then unsubscribe locally even
 // when disconnected. No other user's device is removed.
 try{const reg=await pushExistingReg(),sub=await reg?.pushManager.getSubscription();if(sub&&state.me)await api('/push/withdraw','POST',{endpoint:sub.endpoint})}catch{}
 try{const marker=pushReadMarker();if(marker&&marker.owner===state.me?.id)await api('/push/withdraw','POST',{id:marker.id})}catch{}
 await pushClearLocal();pushResetUI();
}
// Distinguish provider acceptance, service worker receipt and actual visible OS presentation.
let pushTestCurrent=null;
function pushTestPaint(ctx,message){
 if(pushTestCurrent!==ctx||state.me?.id!==ctx.owner||!pushActive()||!ctx.result?.isConnected)return;
 ctx.result.textContent=message;
}
function pushTestWorkerResult(displayed){
 const ctx=pushTestCurrent;if(!ctx||ctx.mode!=='remote'||ctx.owner!==state.me?.id||!ctx.result?.isConnected)return;
 ctx.displayed=displayed;
 clearTimeout(ctx.timer);pushTestDescribe(ctx);
}
function pushTestDescribe(ctx){
 if(ctx.displayed===true)pushTestPaint(ctx,'Test reached this browser and the browser accepted the notification for display. If no popup appeared, check Windows notification permissions for Chrome and Do Not Disturb, then check Notification Center (Win + N). A browser acceptance does not prove a banner or sound was shown.');
 else if(ctx.displayed===false)pushTestPaint(ctx,'Test reached this browser, but its notification display was rejected. Check browser site permissions and system notification settings.');
 else if(ctx.accepted)pushTestPaint(ctx,'Your push provider accepted the test. Waiting for this browser to receive it…');
}
async function pushTestDevice(b,local=false){
 const result=document.querySelector('#push-test-result'),owner=state.me?.id;if(!result||!owner||!pushActive())return;
 if(pushTestCurrent?.pending)return;
 if(pushTestCurrent?.timer)clearTimeout(pushTestCurrent.timer);
 const ctx={result,owner,pending:true,mode:local?'local':'remote',displayed:null,accepted:false,timer:null};pushTestCurrent=ctx;
 pushTestPaint(ctx,local?'Checking local notification display…':'Sending a test through your push provider…');
 try{
  if(!pushSupported()||Notification.permission!=='granted')throw Error('Allow notifications for this site in your browser first.');
  if(local){
   const reg=await pushExistingReg();if(!reg?.active)throw Error('This browser notification worker is not active. Reopen Device notifications.');
   if(pushTestCurrent!==ctx||state.me?.id!==owner||!pushActive())return;
   await reg.showNotification('JourStory',{body:'Local display test. This does not use a push provider.',icon:'/app-icon-192.png',badge:'/app-icon-192.png',tag:'jourstory-local-test',renotify:true,data:{route:'activity'}});
   pushTestPaint(ctx,'Browser accepted the local display test. If you did not see it, check Windows notification permissions for Chrome and Do Not Disturb, and check Notification Center (Win + N). This test does not measure internet push delivery.');
  }else{
   const d=await api('/push/test','POST',{id:b.dataset.id});
   if(!d.providerAccepted){pushTestPaint(ctx,'Test requested, but the provider did not confirm delivery. Try again after a minute.');return}
   ctx.accepted=true;pushTestDescribe(ctx);
   if(ctx.displayed===null)ctx.timer=setTimeout(()=>{if(ctx.displayed===null)pushTestPaint(ctx,'Push provider accepted the test, but this tab has not received confirmation from the notification worker yet. Delivery may be delayed. Try the local display test below and check Notification Center.');},12000);
  }
 }catch(error){pushTestPaint(ctx,error.message||'Notification test failed.');}
 finally{ctx.pending=false}
}
async function pushDialog(){
 const owner=state.me?.id,d=await api('/push/status');const current=()=>state.me?.id===owner&&pushActive();if(!current())return;
 pushSnapshot=d;pushSetBadge(d.counts);
 let reg=null,sub=null,local=null,error='';
 if(pushSupported()){
  try{
   // Register the notification-only worker when the user explicitly opens
   // notification settings. This does not prompt or subscribe.
   const marker=pushReadMarker();reg=await pushExistingReg();
   if(!reg&&d.available)reg=await navigator.serviceWorker.register('/push-worker.js',{scope:'/',updateViaCache:'none'});
   if(reg){reg=await navigator.serviceWorker.ready;sub=await reg.pushManager.getSubscription();}local=await pushReconcileDevice(d,sub,owner,marker,current);if(!current())return;
  }catch{error='Could not prepare notifications in this browser.'}
 }
 const isIOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
 const installed=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const choices=(d.ownerRenewal?[...pushChoices,['renewals','Owner verification renewal reminders']]:pushChoices).map(([key,label])=>'<label class="legal-check"><input type="checkbox" name="category" value="'+key+'" '+((local?local.categories.includes(key):key!=='subscriptions'&&key!=='renewals')?'checked':'')+'> '+label+'</label>').join('');
 const rows=d.devices.map((x,i)=>'<div class="settings-item"><div><strong>'+(local?.id===x.id?'This device':'Other device '+(i+1))+'</strong><p>'+(x.expires===null?'Enabled until disabled':'Previous consent expires '+e(new Date(x.expires).toLocaleDateString()))+'</p></div><button type="button" class="secondary" data-push-action="remove" data-id="'+e(x.id)+'" data-local="'+String(local?.id===x.id)+'">Disable</button></div>').join('');
 pushLocalEnabled=!!local&&d.available;pushSetBadge(d.counts);
 const blocked=!d.available||d.version!==pushPersistentVersion||!pushSupported()||!reg||(isIOS&&!installed)||Notification.permission==='denied';
 const why=!d.available?'Device notifications are not enabled on the server yet.':d.version!==pushPersistentVersion?'Refresh JourStory to use the current notification settings.':isIOS&&!installed?'On iPhone or iPad, add JourStory to your Home Screen, then open it as a web app and return to Settings. iOS 16.4 or newer is required.':!pushSupported()?'This browser does not support Web Push notifications.':Notification.permission==='denied'?'Notifications are blocked in your device or browser settings. Allow them there, then reopen this page.':error;
 dialog('Device notifications','<p>Get a gentle, generic notification even when JourStory is closed on supported devices. Only the types you choose are enabled. Choose message previews below to show the sender’s username and up to 100 characters of new private message text, GIF/sticker labels, and emoji reactions to your messages or comments. This can be visible on a locked or shared device. Choose Hide message contents for generic or event-type-only message alerts. Other alerts stay generic or event-type-only. Notifications are best-effort, may be grouped, and are not an emergency alert.</p><p class="fineprint">We send an encrypted notification through your browser or operating system’s push provider (Apple, Google, Mozilla or Microsoft). Their service handles delivery to your device. Keep notifications enabled on this device until you disable them here, sign out, pause your privacy, delete your account, or your browser or push provider removes permission. Older 30-day permissions stay as they are until you explicitly opt in again. A small device reference is kept in this browser to remove invalid registrations when you return. Your normal in-app activity stays available.</p>'+
 (why?'<p class="notice-box">'+e(why)+'</p>':'')+
 (sub&&!local?'<p class="notice-box">This browser has an old or unregistered subscription. Reset it before enabling.</p><button class="secondary" data-push-action="reset" type="button">Reset this browser’s notification registration</button>':'')+
 (!blocked&&(!sub||local)?'<form id="push-consent"><fieldset><legend>What should this device tell you about?</legend>'+choices+'</fieldset><div class="notice-box"><strong>Lock-screen message previews</strong><p>When message contents are shown, anyone who can see this device may read the sender’s username and a short message preview. GIF and sticker notifications describe the media type, not the attachment itself. Emoji reaction previews show the reacting username and emoji. Save this setting to enable the expanded previews; old choices otherwise stay unchanged.</p><label class="legal-check"><input type="checkbox" name="hideMessageContents" '+(local&&!local.message_previews?'checked':'')+'> Hide message contents (keep text, sender and reaction details off the lock screen)</label></div><label class="legal-check"><input type="checkbox" name="showTypes" '+(local?.show_types?'checked':'')+'> Show event types on other notifications and hidden-message alerts (e.g. New message, New post or New story).</label><label class="legal-check"><input type="checkbox" name="consent" required> I choose to keep these notifications enabled on this device, including my message preview choice above, until I turn them off or the registration is removed. I understand lock-screen previews can be seen by others and allow delivery through its push provider.</label><p class="error-text" role="alert"></p><button type="submit" class="primary">'+(local?(local.expires===null?'Save preferences':'Keep enabled until disabled'):'Enable until disabled')+'</button></form>':'')+
 (local&&d.available?'<button class="secondary" type="button" data-push-action="test" data-id="'+e(local.id)+'">Send a test notification to this device</button><button class="secondary" type="button" data-push-action="local-test">Test local notification display</button><p class="notice-box" id="push-test-result" role="status" aria-live="polite">Use the first test to check internet push delivery; use the local test to check whether the browser can display notifications on this device.</p>':'')+'<h3>Enabled devices</h3>'+(rows||'<p class="fineprint">No devices enabled.</p>')+(rows?'<button type="button" class="danger-button" data-push-action="all">Disable notifications on all devices</button>':''));
 const form=document.querySelector('#push-consent');
 if(form)form.addEventListener('submit',async ev=>{
  ev.preventDefault();if(!form.reportValidity())return;
  const categories=Array.from(form.querySelectorAll('[name=category]:checked'),x=>x.value),button=form.querySelector('button[type=submit]'),err=form.querySelector('.error-text');
  if(!categories.length){err.textContent='Select at least one type, or disable this device.';return}
  const owner=state.me?.id;button.disabled=true;err.textContent='';
  let created=false,newSub=sub;
  try{
   // Call subscribe directly in the submit gesture. Browser/OS shows its
   // native permission prompt. Never try to bypass a denied permission.
   if(!newSub){newSub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKey(d.publicKey)});created=true}
   if(state.me?.id!==owner||!pushActive())throw Error('Your sign-in changed. Please open Settings again.');
   const saved=await api('/push/subscribe','POST',{subscription:newSub.toJSON(),categories,consent:form.querySelector('[name=consent]').checked===true,version:d.version,keepEnabled:true,showTypes:form.querySelector('[name=showTypes]')?.checked===true,messagePreviews:form.querySelector('[name=hideMessageContents]')?.checked===false,previewReviewed:form.querySelector('[name=consent]')?.checked===true,interactionReviewed:form.querySelector('[name=consent]')?.checked===true});
   if(state.me?.id===owner&&saved.expires===null)pushRememberDevice(owner,saved.id);
   pushHidePreviewOffer();toast('Notifications enabled on this device.');await pushDialog();
  }catch(error){if(created)try{await newSub?.unsubscribe()}catch{}err.textContent=error.message||'Could not enable notifications.';button.disabled=false}
 });
}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-push-action]');if(!b)return;ev.preventDefault();ev.stopImmediatePropagation();b.disabled=true;
 try{
  if(b.dataset.pushAction==='manage')await pushDialog();
  else if(b.dataset.pushAction==='in-app')await pushInAppDialog();
  else if(b.dataset.pushAction==='popup-close')pushHidePopup();
  else if(b.dataset.pushAction==='popup-open')await pushPopupOpen();
  else if(b.dataset.pushAction==='popup-preference'){const owner=state.me?.id;await api('/notification-preferences','POST',{popups:b.dataset.enabled==='true'});if(owner===state.me?.id){pushResetPopups();await pushInAppDialog();await pushRefresh(true)}}
  else if(b.dataset.pushAction==='bell-off'){const owner=state.me?.id;await api('/profile-bell/'+b.dataset.id,'POST',{enabled:false});if(owner===state.me?.id){pushHidePopup();await pushInAppDialog();await pushRefresh(true)}}
  else if(b.dataset.pushAction==='test'){await pushTestDevice(b)}
  else if(b.dataset.pushAction==='local-test'){await pushTestDevice(b,true)}
  else if(b.dataset.pushAction==='remove'){await api('/push/withdraw','POST',{id:b.dataset.id});if(b.dataset.local==='true')await pushClearLocal();pushHidePreviewOffer();await pushDialog();toast('Device notifications disabled.')}
  else if(b.dataset.pushAction==='all'){await api('/push/withdraw','POST',{all:true});await pushClearLocal();await pushDialog();toast('All device notifications disabled.')}
  else if(b.dataset.pushAction==='reset'){await pushClearLocal();await pushDialog()}
 }catch(error){toast(error.message||'Notification settings are unavailable.');}
 finally{b.disabled=false}
});
