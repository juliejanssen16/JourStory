/* The current manually selected public video, never actual YouTube history or
   inferred playback. Desktop helper forwards a selected tab URL only after a
   user click; mobile users paste a link. No third-party embeds or API requests. */
let youtubeItems=[],youtubeLast=0,youtubeBusy=false,youtubeTimer=null,youtubeGeneration=0,youtubePending=null,youtubeQuickBusy=false;
const youtubeIdValid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id);
function youtubeVideoId(raw){
 try{const u=new URL(String(raw).trim());if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
  let id=null;const host=u.hostname.toLowerCase();
  if(host==='youtu.be')id=u.pathname.slice(1);
  else if(['youtube.com','www.youtube.com','m.youtube.com'].includes(host)){
   if(u.pathname==='/watch')id=u.searchParams.get('v');
   else id=u.pathname.match(/^\/(?:shorts|live)\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
  }
  return youtubeIdValid(id)?id:null;
 }catch{return null}
}
const youtubeUrl=id=>'https://www.youtube.com/watch?v='+encodeURIComponent(id);
const youtubeEnabled=()=>!!state.me?.youtube_share_enabled&&!state.protectedEnrollment;
function youtubeEligible(){return youtubeEnabled()&&!state.termsRequired&&!state.privacyPaused&&!state.suspension&&!state.communityPaused&&!document.hidden}
function youtubeSection(where){
 if(!youtubeEnabled())return '';
 return '<section class="panel youtube-panel youtube-'+where+'"><div class="youtube-heading"><span><span class="youtube-symbol" aria-hidden="true">▶</span> <strong>Now Watching</strong></span><button type="button" class="text-button" data-youtube-action="manage">Manage</button></div><p class="fineprint">Shared by mutuals who both enable this feature. Activity is chosen manually.</p><div data-youtube-items></div></section>';
}
function youtubeProfile(u,own){
 if(state.protectedEnrollment||(!own&&(!youtubeEnabled()||u.sensitive_profile)))return '';
 return '<div class="youtube-profile" data-youtube-profile="'+e(u.id)+'" '+(own?'':'hidden')+'></div>';
}
function youtubeSettingRow(){return '<div class="settings-item"><div><h3>Now Watching · YouTube</h3><p>Share one public video with opted-in mutual adult followers. '+(youtubeEnabled()?'On':'Off')+' · no watch history or automatic tracking.</p></div><button type="button" class="secondary" data-youtube-action="manage">Manage</button></div>'}
function youtubeRow(item,profile=false){
 if(!youtubeIdValid(item.video_id))return '';
 const name=item.id===state.me?.id?'You':'@'+item.handle;
 return '<div class="youtube-row">'+(!profile?'<button class="text-button" data-person="'+e(item.id)+'"><strong>'+e(name)+'</strong></button>':'')+'<span class="youtube-symbol" aria-hidden="true">▶</span><div class="youtube-track"><strong>'+e(item.title||'YouTube video')+'</strong><small>Manually shared · expires '+e(new Date(item.expires).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}))+'</small></div><a class="text-button" href="'+e(youtubeUrl(item.video_id))+'" target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a></div>';
}
function youtubePaint(){
 const items=youtubeEligible()?youtubeItems.filter(i=>Number(i.expires)>Date.now()):[];
 for(const n of document.querySelectorAll('[data-youtube-items]')){
  const list=items.filter(i=>i.id!==state.me?.id),markup=list.length?list.map(i=>youtubeRow(i)).join(''):'<p class="fineprint">No current shared videos.</p>';
  if(n.dataset.youtubeMarkup!==markup){n.dataset.youtubeMarkup=markup;n.innerHTML=markup}
 }
 for(const n of document.querySelectorAll('[data-youtube-profile]')){
  const own=n.dataset.youtubeProfile===state.me?.id,item=items.find(i=>i.id===n.dataset.youtubeProfile);n.hidden=!own&&!item;
  const markup=(own||item)?'<div class="youtube-heading"><span><span class="youtube-symbol" aria-hidden="true">▶</span> <strong>Now Watching</strong></span>'+(own?'<button type="button" class="text-button" data-youtube-action="manage">Manage</button>':'')+'</div>'+(item?youtubeRow(item,true):'<p class="fineprint">'+(youtubeEnabled()?'No video currently shared.':'Optional · mutual followers only')+'</p>'):'';
  if(n.dataset.youtubeMarkup!==markup){n.dataset.youtubeMarkup=markup;n.innerHTML=markup}
 }
}
function youtubeInvalidate(){youtubeGeneration++;youtubeItems=[];youtubeLast=0;youtubePaint()}
async function refreshYoutube(force=false){
 if(!youtubeEligible()){youtubeInvalidate();return}
 youtubePaint();
 if(youtubeBusy||(!force&&Date.now()-youtubeLast<60000)||!Array.from(document.querySelectorAll('[data-youtube-items],[data-youtube-profile]')).some(n=>n.getClientRects?.().length||n.hasAttribute?.('data-youtube-profile')))return;
 youtubeBusy=true;youtubeLast=Date.now();const member=state.me.id,generation=youtubeGeneration;
 try{const d=await api('/youtube/live');if(member===state.me?.id&&generation===youtubeGeneration&&youtubeEligible())youtubeItems=Array.isArray(d.items)?d.items:[]}
 catch{if(generation===youtubeGeneration&&member===state.me?.id)youtubeItems=[]}
 finally{youtubeBusy=false;youtubePaint()}
}
function startYoutubeRefresh(){
 if(youtubeTimer||typeof setInterval!=='function')return;
 youtubeTimer=setInterval(()=>{if(!document.hidden){youtubePaint();if(youtubeEnabled())void refreshYoutube()}},15000);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)youtubeInvalidate();else if(youtubeEnabled())void refreshYoutube(true)});
}
function youtubeDialog(prefill=null){
 if(!state.me||state.protectedEnrollment||state.termsRequired||state.suspension||state.privacyPaused||state.communityPaused)return;
 if(youtubeIdValid(prefill))youtubePending=prefill;
 const enabled=youtubeEnabled(),own=youtubeItems.find(i=>i.id===state.me?.id&&Number(i.expires)>Date.now()),id=youtubePending||null;
 dialog('Now Watching · YouTube','<p>Share a public video you choose with adults who mutually follow you and also enable this feature. This is a manually shared status, not a reading of your YouTube account or actual playback. No third-party player, browsing history, automatic tracking, or external requests by JourStory.</p>'+
 (enabled?'<div class="notice-box">YouTube sharing is on. Only your chosen current link is visible, and it expires automatically. Friends’ panels refresh about every minute while viewing.</div>'+
 (state.me.sensitive_profile?'<p class="notice-box">Your sensitive-profile warning is enabled, so sharing videos is unavailable until you turn it off.</p>':
 '<form id="youtube-share-form"><label class="field">Public YouTube video link<input name="url" type="url" required placeholder="https://www.youtube.com/watch?v=…" value="'+e(id?youtubeUrl(id):'')+'"></label><label class="field">Video title (optional, enter yourself)<input name="title" maxlength="100" placeholder="What are you watching?"></label><label class="field">Share for<select name="minutes"><option value="15">15 minutes</option><option value="30" selected>30 minutes</option><option value="60">1 hour</option></select></label><label class="legal-check"><input type="checkbox" name="reviewed" required> I choose this public video, have permission to share it, and confirm it is not private, unlisted, prohibited or revealing sensitive personal information.</label><p class="error-text" role="alert"></p><button class="primary" type="submit">Share my current video</button></form>')+
 '<div class="dialog-actions">'+'<button class="secondary" type="button" data-youtube-action="stop">Stop current video sharing</button>'+'<button class="danger-button" type="button" data-youtube-action="disconnect">Turn off watching activity</button></div>':
 '<form id="youtube-enable-form"><label class="legal-check"><input type="checkbox" name="consent" required> I explicitly choose mutual-only adult video sharing. I understand the video title/link may reveal my interests and can be copied by the recipients. I will not share sensitive information. I can stop or disable sharing at any time.</label><p class="error-text" role="alert"></p><button type="submit" class="primary">Enable Now Watching</button></form>')+
 '<hr><h3>Desktop browser helper</h3><p>Optional: while on a YouTube video, click the helper and Share public video now. If sharing is already enabled, it shares the link for 30 minutes without this form. No YouTube or JourStory account credentials are passed to it.</p><a class="secondary" href="./jourstory-youtube-helper.zip" download>Download free Chrome helper</a><details><summary>Install on Chrome or Edge</summary><ol><li>Download and extract the ZIP.</li><li>Open your browser’s extensions page.</li><li>Enable Developer mode and choose Load unpacked.</li><li>Select the extracted folder containing manifest.json.</li><li>Open a public YouTube video, click JourStory YouTube Share, then Share public video now. Existing sharing consent is required; the link expires after 30 minutes.</li></ol><p>The helper reads only the selected tab address and browser title when clicked. It does not monitor videos in the background. Existing installations must replace their extracted extension files with the new ZIP and reload in the extensions page.</p></details><div class="dialog-actions"><button class="secondary" type="button" data-action="close">Done</button></div>');
}
async function youtubeOpenPending(){
 const id=typeof JSAuth.consumeYoutubeShare==='function'?JSAuth.consumeYoutubeShare():null;
 if(youtubeIdValid(id)&&state.me&&!state.protectedEnrollment){youtubeDialog(id);return}
 youtubeRequestQuick();
}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-youtube-action]');if(!b)return;ev.preventDefault();ev.stopImmediatePropagation();
 if(!state.me||state.protectedEnrollment)return;
 const actor=state.me.id;
 try{if(b.dataset.youtubeAction==='manage'){youtubeDialog();return}
  if(b.dataset.youtubeAction==='disconnect'||b.dataset.youtubeAction==='stop'){
   b.disabled=true;const off=b.dataset.youtubeAction==='disconnect',r=await api('/youtube/'+(off?'disconnect':'stop'),'POST',{});if(state.me?.id!==actor)return;
   state.me.youtube_share_enabled=r.enabled;youtubePending=null;youtubeInvalidate();dismiss();toast(off?'Watching activity turned off.':'Video sharing stopped.');await loadView({quiet:true});void refreshRight();
  }
 }catch(err){toast(err.message)}finally{b.disabled=false}
},true);
document.addEventListener('submit',async ev=>{
 const f=ev.target;if(!['youtube-share-form','youtube-enable-form'].includes(f.id))return;ev.preventDefault();ev.stopImmediatePropagation();
 if(!state.me||state.protectedEnrollment||!f.reportValidity())return;
 const actor=state.me.id,b=f.querySelector('[type=submit]');if(b.disabled)return;b.disabled=true;
 try{
  const d=new FormData(f);
  if(f.id==='youtube-enable-form'){await api('/youtube/preference','POST',{enabled:true,consent:d.has('consent')});if(state.me?.id!==actor)return;state.me.youtube_share_enabled=true;youtubeInvalidate();await loadView({quiet:true});void refreshRight();youtubeDialog(youtubePending);void refreshYoutube(true);return}
  const videoId=youtubeVideoId(d.get('url'));if(!videoId)throw Error('Use a valid HTTPS YouTube watch, Shorts or live video link.');
  await api('/youtube/activity','POST',{videoId,title:String(d.get('title')||'').trim(),minutes:Number(d.get('minutes')),publicReviewed:d.has('reviewed')});if(state.me?.id!==actor)return;
  youtubePending=null;youtubeInvalidate();dismiss();toast('Your chosen video is now shared with opted-in mutuals.');await loadView({quiet:true});void refreshRight();void refreshYoutube(true);
 }catch(err){f.querySelector('.error-text').textContent=err.message}finally{b.disabled=false}
},true);
window.addEventListener?.('jourstory-youtube-share',()=>{if(state.me&&!state.protectedEnrollment)void youtubeOpenPending()});

// The old #youtube-share link always opens the form. Quick shares can only come
// from this browser's explicitly clicked extension, via its isolated same-origin
// bridge, not from a crafted URL or cross-origin message.
function youtubeRequestQuick(){
 if(!state.me||state.protectedEnrollment||state.termsRequired||state.suspension||state.privacyPaused||state.communityPaused||document.hidden)return;
 window.postMessage({type:'jourstory-quick-request'},location.origin);
}
function youtubeDiscardQuick(){window.postMessage({type:'jourstory-quick-discard'},location.origin)}
async function youtubeQuickShare(videoId,title=''){
 if(!youtubeIdValid(videoId)||youtubeQuickBusy||!state.me||state.protectedEnrollment||state.termsRequired||state.suspension||state.privacyPaused||state.communityPaused||document.hidden)return;
 if(!youtubeEnabled()||state.me.sensitive_profile){youtubeDialog(videoId);return}
 const actor=state.me.id;youtubeQuickBusy=true;
 try{
  await api('/youtube/activity','POST',{videoId,title:typeof title==='string'?title.slice(0,100):'',minutes:30,publicReviewed:true});
  if(state.me?.id!==actor)return;
  youtubePending=null;youtubeInvalidate();toast('Video shared for 30 minutes with opted-in mutuals.');await loadView({quiet:true});void refreshRight();void refreshYoutube(true);
 }catch(err){if(state.me?.id===actor){toast(err.message);youtubeDialog(videoId)}}
 finally{youtubeQuickBusy=false}
}
window.addEventListener?.('message',event=>{
 if(event.source!==window||event.origin!==location.origin||event.data?.type!=='jourstory-quick-result')return;
 void youtubeQuickShare(event.data.videoId,event.data.title);
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(state.me&&!state.protectedEnrollment&&!state.termsRequired&&!state.suspension&&!state.privacyPaused&&!state.communityPaused)youtubeRequestQuick();else youtubeDiscardQuick()}});
