/* Opt-in native notifications and unread badges. No permission prompts until
   the member opens settings and explicitly chooses to enable this device. */
const pushChoices=[['messages','Direct messages'],['comments','Comments and replies'],['reactions','Likes and emoji reactions'],['connections','Follow requests and approvals'],['edits','Post edit approval requests']];
let pushLocalEnabled=false,pushBusy=false,pushTimer=null,pushLast=0,pushSnapshot=null,pushGeneration=0;
function pushSupported(){return isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window}
function pushKey(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0))}
async function pushHash(s){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('')}
function pushRow(){return '<div class="settings-item"><div><h3>Device notifications</h3><p>Optional alerts on your phone or computer. No names or message text on the lock screen.</p></div><button type="button" class="secondary" data-push-action="manage">Manage</button></div>'}
function pushSetBadge(counts){
 const total=Math.max(0,Math.min(999,Number(counts?.total)||0));
 document.title=(total?'('+total+') ':'')+'JourStory · Make every moment matter';
 const next=counts||{activity:0,messages:0,connections:0,total:0};const changed=JSON.stringify(next)!==JSON.stringify(state.pushUnread)||state.unread!==next.activity;state.pushUnread=next;state.unread=next.activity;
 if(changed&&typeof nav==='function')nav();
 if(typeof Notification!=='undefined'&&Notification.permission==='granted'){
  const p=total&&pushLocalEnabled?navigator.setAppBadge?.(total):navigator.clearAppBadge?.();if(p?.catch)p.catch(()=>{});
 }
}
function pushResetUI(){pushGeneration++;pushLocalEnabled=false;pushSnapshot=null;pushLast=0;pushSetBadge(null)}
function pushActive(){return state.me&&!state.termsRequired&&!state.privacyPaused&&!state.suspension&&!state.communityPaused}
async function pushRefresh(force=false){
 if(!pushActive()){pushResetUI();return}
 if((document.hidden&&!force)||pushBusy||(!force&&Date.now()-pushLast<60000))return;
 pushBusy=true;pushLast=Date.now();const member=state.me.id,generation=pushGeneration;
 try{const d=await api('/push/status');if(generation!==pushGeneration||state.me?.id!==member||!pushActive())return;pushSnapshot=d;let enabled=false;try{const reg=await pushExistingReg(),sub=await reg?.pushManager.getSubscription();if(sub){const hash=await pushHash(sub.endpoint);enabled=d.devices.some(x=>x.endpoint_hash===hash)}}catch{}if(generation!==pushGeneration||state.me?.id!==member||!pushActive())return;pushLocalEnabled=enabled&&d.available;pushSetBadge(d.counts)}
 catch{/* In-app pages continue functioning without push. */}
 finally{pushBusy=false}
}
function startPushRefresh(){
 if(pushTimer)return;
 pushTimer=setInterval(()=>pushRefresh(),60000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)pushRefresh(true)});
 if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',ev=>{
  if(ev.data?.type==='jourstory-push-refresh')pushRefresh(true);
  if(ev.data?.type==='jourstory-push-open'&&['messages','activity','connections'].includes(ev.data.route)){if(pushActive()){go(ev.data.route);pushRefresh(true)}}
 });
}
async function pushExistingReg(){return pushSupported()?navigator.serviceWorker.getRegistration('/'):null}
async function pushClearLocal(){
 try{const reg=await pushExistingReg(),sub=await reg?.pushManager.getSubscription();if(sub)await sub.unsubscribe();if(reg)for(const notice of await reg.getNotifications())notice.close()}catch{}
 try{await navigator.clearAppBadge?.()}catch{}
}
async function pushBeforeSignOut(){
 // Revoke the server device first when online, then unsubscribe locally even
 // when disconnected. No other user's device is removed.
 try{const reg=await pushExistingReg(),sub=await reg?.pushManager.getSubscription();if(sub&&state.me)await api('/push/withdraw','POST',{endpoint:sub.endpoint})}catch{}
 await pushClearLocal();pushResetUI();
}
async function pushDialog(){
 const d=await api('/push/status');if(!pushActive())return;
 pushSnapshot=d;pushSetBadge(d.counts);
 let reg=null,sub=null,local=null,error='';
 if(pushSupported()){
  try{
   // Register the notification-only worker when the user explicitly opens
   // notification settings. This does not prompt or subscribe.
   reg=await pushExistingReg();
   if(!reg&&d.available)reg=await navigator.serviceWorker.register('/push-worker.js',{scope:'/',updateViaCache:'none'});
   if(reg){reg=await navigator.serviceWorker.ready;sub=await reg.pushManager.getSubscription();if(sub){const hash=await pushHash(sub.endpoint);local=d.devices.find(x=>x.endpoint_hash===hash)||null;}}
  }catch{error='Could not prepare notifications in this browser.'}
 }
 const isIOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
 const installed=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const choices=pushChoices.map(([key,label])=>'<label class="legal-check"><input type="checkbox" name="category" value="'+key+'" '+((local?local.categories.includes(key):true)?'checked':'')+'> '+label+'</label>').join('');
 const rows=d.devices.map((x,i)=>'<div class="settings-item"><div><strong>'+(local?.id===x.id?'This device':'Other device '+(i+1))+'</strong><p>Expires '+e(new Date(x.expires).toLocaleDateString())+'</p></div><button type="button" class="secondary" data-push-action="remove" data-id="'+e(x.id)+'" data-local="'+String(local?.id===x.id)+'">Disable</button></div>').join('');
 pushLocalEnabled=!!local&&d.available;pushSetBadge(d.counts);
 const blocked=!d.available||!pushSupported()||!reg||(isIOS&&!installed)||Notification.permission==='denied';
 const why=!d.available?'Device notifications are not enabled on the server yet.':isIOS&&!installed?'On iPhone or iPad, add JourStory to your Home Screen, then open it as a web app and return to Settings. iOS 16.4 or newer is required.':!pushSupported()?'This browser does not support Web Push notifications.':Notification.permission==='denied'?'Notifications are blocked in your device or browser settings. Allow them there, then reopen this page.':error;
 dialog('Device notifications','<p>Get a gentle, generic notification even when JourStory is closed on supported devices. Only the types you choose are enabled; no sender names or conversation contents are sent to the system notification. Notifications are best-effort, may be grouped, and are not an emergency alert.</p><p class="fineprint">We send an encrypted notification through your browser or operating system’s push provider (Apple, Google, Mozilla or Microsoft). Their service handles delivery to your device. Your subscription expires after 30 days, and you can disable this or any connected device here at any time. Signing out disables this device. Your normal in-app activity stays available.</p>'+
 (why?'<p class="notice-box">'+e(why)+'</p>':'')+
 (sub&&!local?'<p class="notice-box">This browser has an old or unregistered subscription. Reset it before enabling.</p><button class="secondary" data-push-action="reset" type="button">Reset this browser’s notification registration</button>':'')+
 (!blocked&&(!sub||local)?'<form id="push-consent"><fieldset><legend>What should this device tell you about?</legend>'+choices+'</fieldset><label class="legal-check"><input type="checkbox" name="consent" required> I choose to enable these notifications on this device and allow delivery through its push provider.</label><p class="error-text" role="alert"></p><button type="submit" class="primary">'+(local?'Save preferences / renew':'Enable notifications')+'</button></form>':'')+
 (local&&d.available?'<button class="secondary" type="button" data-push-action="test" data-id="'+e(local.id)+'">Send a test notification to this device</button>':'')+'<h3>Enabled devices</h3>'+(rows||'<p class="fineprint">No devices enabled.</p>')+(rows?'<button type="button" class="danger-button" data-push-action="all">Disable notifications on all devices</button>':''));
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
   await api('/push/subscribe','POST',{subscription:newSub.toJSON(),categories,consent:true,version:d.version});
   toast('Notifications enabled on this device.');await pushDialog();
  }catch(error){if(created)try{await newSub?.unsubscribe()}catch{}err.textContent=error.message||'Could not enable notifications.';button.disabled=false}
 });
}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-push-action]');if(!b)return;ev.preventDefault();ev.stopImmediatePropagation();b.disabled=true;
 try{
  if(b.dataset.pushAction==='manage')await pushDialog();
  else if(b.dataset.pushAction==='test'){await api('/push/test','POST',{id:b.dataset.id});toast('Test queued. Check your device notifications.');}
  else if(b.dataset.pushAction==='remove'){await api('/push/withdraw','POST',{id:b.dataset.id});if(b.dataset.local==='true')await pushClearLocal();await pushDialog();toast('Device notifications disabled.')}
  else if(b.dataset.pushAction==='all'){await api('/push/withdraw','POST',{all:true});await pushClearLocal();await pushDialog();toast('All device notifications disabled.')}
  else if(b.dataset.pushAction==='reset'){await pushClearLocal();await pushDialog()}
 }catch(error){toast(error.message||'Notification settings are unavailable.');}
 finally{b.disabled=false}
});
