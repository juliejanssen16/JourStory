/* One batch every two minutes while the page is visible. No notifications,
   browser storage, last seen or background polling. */
const presenceInterval=120000,presenceCacheLifetime=150000;
let presenceTimer=null,presenceBusy=false,presencePeerMap=new Map(),presenceFreshAt=0,presenceActor=null,presenceEpoch=0,presenceNextAt=0,presenceAvailableUI=true,presenceStopping=false;
function presenceEligible(){return !presenceStopping&&!!state.me&&!document.hidden&&!state.termsRequired&&!state.privacyPaused&&!state.communityPaused&&!state.suspension}
function presencePref(){return state.me?.onlinePresence||{enabled:true,noticed:false}}
function presenceClear(){clearTimeout(presenceTimer);presenceTimer=null;presenceEpoch++;presencePeerMap.clear();presenceFreshAt=0;presenceNextAt=0;presenceActor=null;presenceAvailableUI=true;presencePaint()}
function presenceAvatarId(u){const id=u?.author||u?.actor||u?.user_id||u?.id;return typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)&&id!==state.me?.id?id:null}
function presenceInvalidatePeer(id){presenceEpoch++;presencePeerMap.delete(id);presencePaint()}
function presenceStatus(id){if(!presenceEligible()||state.view==='explore'||Date.now()-presenceFreshAt>presenceCacheLifetime)return null;return presencePeerMap.get(id)||null}
function presenceAvatarAttrs(u){
 const id=presenceAvatarId(u);if(!id)return ' aria-hidden="true"';
 const p=presenceStatus(id);return ' data-presence-id="'+e(id)+'"'+(p?' data-online-presence="'+(p.online?'online':'offline')+'" role="img" aria-label="'+(p.online?'Online now':'Offline')+'" title="'+(p.online?'Online now':'Offline')+'"':' aria-hidden="true"');
}
function presenceSettingRow(){
 const pref=presencePref();
 return '<div class="settings-item"><div><h3>Online status</h3><p>Show a bright green dot (online) or a neutral grey dot with a dash (offline) to mutual approved followers only. Green means JourStory was active in the foreground recently. No last-seen time or history. Turn it off to hide your status.</p></div><button type="button" class="secondary" data-presence-action="'+(pref.enabled?'off':'on')+'" aria-pressed="'+String(!!pref.enabled)+'">'+(pref.enabled?'On · turn off':'Off · turn on')+'</button></div>';
}
function presenceNotice(){
 if(!presenceEligible()||presencePref().noticed||!presenceAvailableUI||document.querySelector('#presence-notice'))return;
 main.insertAdjacentHTML('afterbegin','<section class="panel presence-notice" id="presence-notice" aria-label="Online status notice"><h2>New: online status</h2><p>Your green/grey online dot is on by default for mutual approved followers, never for strangers. It reflects recent foreground use only and does not show a last-seen time. Turn it off here or anytime in Settings → Online status.</p><div class="dialog-actions"><button type="button" class="secondary" data-presence-action="off">Turn off</button><button type="button" class="secondary" data-presence-action="on">Continue with online status on</button></div></section>');
}
function presenceRightMarkup(){return '<section id="presence-side" class="panel presence-side" hidden></section>'}
function presencePaint(){
 // Never add the dot to Discover results or suggestion cards.
 document.querySelectorAll('[data-presence-id]').forEach(n=>{
  const p=n.closest('.presence-side')?(presenceEligible()&&Date.now()-presenceFreshAt<=presenceCacheLifetime?presencePeerMap.get(n.dataset.presenceId):null):presenceStatus(n.dataset.presenceId);
  if(p){const label=p.online?'Online now':'Offline';n.dataset.onlinePresence=p.online?'online':'offline';n.removeAttribute('aria-hidden');n.setAttribute('role','img');n.setAttribute('aria-label',label);n.title=label}
  else {delete n.dataset.onlinePresence;n.setAttribute('aria-hidden','true');n.removeAttribute('role');n.removeAttribute('aria-label');n.removeAttribute('title')}
 });
 const side=document.querySelector('#presence-side');if(!side)return;
 const people=presenceEligible()&&Date.now()-presenceFreshAt<=presenceCacheLifetime?[...presencePeerMap.values()]:[];
 const active=people.sort((a,b)=>Number(b.online)-Number(a.online)||a.handle.localeCompare(b.handle)).slice(0,5);
 side.hidden=!active.length;
 const fingerprint=JSON.stringify(active.map(p=>[p.id,p.handle,p.display_name,p.color,!!p.has_avatar,!!p.online,!!p.verified]));
 if(side.dataset.presenceFingerprint===fingerprint)return;
 side.dataset.presenceFingerprint=fingerprint;
 if(active.length)side.innerHTML='<h2 class="side-title">Mutual connections</h2><p class="fineprint">Online status · shared by each member</p>'+active.map(p=>'<div class="side-person"><button data-person="'+e(p.id)+'">'+avatar(p)+'<span class="truncate"><strong>'+e(p.display_name)+(typeof verifiedBadge==='function'?verifiedBadge(p):'')+'</strong><small>@'+e(p.handle)+' · '+(p.online?'Online':'Offline')+'</small></span></button></div>').join('');
 else side.innerHTML='';
 side.querySelectorAll('[data-presence-id]').forEach(n=>{const p=presencePeerMap.get(n.dataset.presenceId);if(!p)return;const label=p.online?'Online now':'Offline';n.dataset.onlinePresence=p.online?'online':'offline';n.removeAttribute('aria-hidden');n.setAttribute('role','img');n.setAttribute('aria-label',label);n.title=label});
}
async function presenceTick(){
 clearTimeout(presenceTimer);presenceTimer=null;
 if(!presenceEligible()){presenceClear();return}
 if(presenceBusy)return;
 const id=state.me.id,epoch=presenceEpoch;presenceBusy=true;presenceNextAt=Date.now()+presenceInterval;
 try{
  const d=await api('/presence/sync','POST',{active:true});
  if(epoch!==presenceEpoch||id!==state.me?.id||!presenceEligible())return;
  presenceAvailableUI=!!d.available;if(!presenceAvailableUI)document.querySelector('#presence-notice')?.remove();
  if(d.preference)state.me.onlinePresence=d.preference;
  presencePeerMap=new Map((d.peers||[]).map(p=>[p.id,p]));presenceFreshAt=Date.now();presencePaint();presenceNotice();
 }catch{
  if(epoch===presenceEpoch){presencePeerMap.clear();presenceFreshAt=0;presencePaint()}
 }finally{
  presenceBusy=false;
  if(presenceEligible())presenceStart();
 }
}
function presenceStart(){
 if(!presenceEligible()){presenceClear();return}
 if(presenceActor!==state.me.id){presenceClear();presenceActor=state.me.id}
 presencePaint();presenceNotice();
 if(!presenceAvailableUI||presenceTimer||presenceBusy)return;
 const wait=Math.max(0,presenceNextAt-Date.now());presenceTimer=setTimeout(presenceTick,wait);
}
async function presenceBeforeSignOut(){
 const sharing=presencePref().enabled&&presencePref().noticed;
 presenceStopping=true;presenceClear();
 if(sharing)await Promise.race([api('/presence/stop','POST').catch(()=>{}),new Promise(resolve=>setTimeout(resolve,900))]);
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){clearTimeout(presenceTimer);presenceTimer=null;presenceEpoch++;presencePeerMap.clear();presenceFreshAt=0;presencePaint()}
 else if(presenceEligible())presenceStart();
});
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-presence-action]');if(!b)return;
 ev.preventDefault();ev.stopImmediatePropagation();
 const enabled=b.dataset.presenceAction==='on';b.disabled=true;const actor=state.me?.id;
 try{
  const d=await api(enabled?'/presence/preference':'/presence/withdraw','POST',enabled?{enabled:true,noticeReviewed:true}:{});
  if(actor!==state.me?.id)return;
  presenceEpoch++;state.me.onlinePresence={enabled:!!d.enabled,noticed:true};document.querySelector('#presence-notice')?.remove();
  if(state.view==='settings')loadView({quiet:true});
  presenceAvailableUI=true;clearTimeout(presenceTimer);presenceTimer=null;presenceNextAt=0;presenceStart();
  toast(enabled?'Online status enabled.':'Online status hidden.');
 }catch(error){toast(error.message||'Could not change your online status.')}finally{b.disabled=false}
});
