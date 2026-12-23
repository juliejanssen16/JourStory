/* One clip at a time; authenticated blob playback, no external embeds or preloads. */
let reelPlayback=null,reelWatchSerial=0,reelSnapshot=null;
const reelRepostControls=p=>{
 const mine=p.author===state.me?.id,enabled=!!p.reel_repost_allowed,shared=!!p.reposted;
 return '<div class="reel-repost-row">'+(p.repostedBy?'<button class="text-button reel-repost-attribution" type="button" data-person="'+e(p.repostedBy.id)+'">↻ Reposted by @'+e(p.repostedBy.handle)+'</button>':'')+(mine?'<button class="secondary" type="button" data-action="reel-repost-permission" data-id="'+e(p.id)+'" data-active="'+String(!enabled)+'" aria-pressed="'+String(enabled)+'">'+(enabled?'↻ Reposts allowed':'↻ Allow reposts')+'</button>':enabled||shared?'<button type="button" class="secondary '+(shared?'selected':'')+'" data-action="reel-repost" data-id="'+e(p.id)+'" data-revision="'+Number(p.revision||1)+'" data-active="'+String(!shared)+'" aria-pressed="'+String(shared)+'">'+(shared?'↻ Reposted · undo':'↻ Repost')+'</button>':'')+'</div>';
};
const reelMarkup=p=>p.reel_seconds?reelRepostControls(p)+(typeof reelCollectionButton==='function'?reelCollectionButton(p):'')+'<div class="reel-media" data-reel-media data-reel-path="/media/reel/'+e(p.id)+'"><div class="reel-placeholder"><span aria-hidden="true">▷</span><strong>Short clip · '+Math.ceil(Number(p.reel_seconds))+'s</strong><small>MP4 · approved followers</small><button type="button" class="primary" data-action="reel-play" aria-label="Play short clip">▷ Play clip</button></div><p class="fineprint reel-description">'+e(p.alt||'Short video')+'</p><p class="error-text" aria-live="polite"></p></div>':'';
function reelStop(){
 const job=reelPlayback;if(!job)return;reelPlayback=null;reelWatchSerial++;
 job.controller.abort();job.observer?.disconnect();
 if(job.video){job.video.pause();job.video.removeAttribute('src');job.video.load();job.video.remove()}
 if(job.url)URL.revokeObjectURL(job.url);
 if(job.button?.isConnected){job.button.disabled=false;job.button.textContent='▷ Play clip'}
 if(job.box?.isConnected){job.box.classList.remove('reel-playing');job.box.querySelector('.reel-placeholder')?.removeAttribute('hidden')}
}
function reelOpenUpload(){
 reelStop();
 dialog('Share a short clip','<form id="reel-upload-form"><p>Share one little moment with your current and future approved followers. Original clips appear in Reels and your profile. Reposts can appear on the Home timeline of already-authorized followers. No public links or automatic audio.</p><div class="notice-box">MP4 (H.264, optional AAC), up to 60 seconds, 1080 × 1920 portrait (9:16) recommended, 12 MiB max. Maximum 5 clips per person, 30 clips across the beta. Choose a smaller exported clip if needed. Landscape and square are shown without cropping.</div><div class="field"><label for="reel-file">Video file</label><input id="reel-file" name="video" type="file" accept="video/mp4,.mp4" required><small>Files remain private; metadata cleanup is not a guarantee of anonymity. Avoid faces, location and other private details.</small></div><div class="field"><label for="reel-caption">Caption (optional)</label><textarea id="reel-caption" name="text" maxlength="800" rows="3" placeholder="A tiny piece of my day…"></textarea></div><div class="field"><label for="reel-alt">Describe the clip, including meaningful sound/dialogue</label><textarea id="reel-alt" name="alt" required maxlength="220" rows="3"></textarea></div><label class="legal-check"><input name="audienceConfirmed" type="checkbox" required> I understand approved followers now and in the future can watch this clip.</label><label class="legal-check"><input name="repostAllowed" type="checkbox"> Allow approved followers to repost this clip to their timelines for people who can already view it. You can turn this off at any time.</label><label class="legal-check"><input name="videoReviewed" type="checkbox" required> I own or have permission to share the entire video and its sound, and it contains no sexual, exploitative, unsafe or illegal content.</label>'+privacySharingCheck()+'<p class="error-text" role="alert"></p><button class="primary" type="submit">Share privately</button></form>');
}
function reelOwnerSettings(){
 reelStop();
 dialog('Short clips · owner controls','<form id="reel-owner-form"><p>Only open clips inside the adult invitation-only beta. A current daily safety review is required; if it expires, new sharing and playback pause.</p><div class="notice-box">12 MiB per clip, up to 60 seconds, 5 clips each, 30 total, 240 MiB physical storage allowance and 1 GiB shared UTC-month playback download limit. Photos and other traffic still consume separate provider capacity. Limits are not a guarantee of free infrastructure; review actual Supabase usage.</div><label class="legal-check"><input name="reviewed" type="checkbox" required> I reviewed the extra privacy and safety risks of uploaded videos, identifiable people, children, harmful material and copyright.</label><label class="legal-check"><input name="monitor" type="checkbox" required> I can monitor and promptly respond to this feature’s report queue and illegal-content notices; I will pause clips if I cannot keep up.</label><label class="legal-check"><input name="bounds" type="checkbox" required> I understand the storage and delivery limits and will monitor provider usage.</label><p class="error-text" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" data-legal-action="daily-safety">Daily safety check</button><button type="submit" class="primary">Enable clips</button></div></form>'+(reelSnapshot?.enabled?'<div class="dialog-actions"><button type="button" class="danger-button" data-action="reel-disable">Pause video feature</button></div>':''));
}
function reelsView(data){
 reelStop();reelSnapshot=data;state.posts=data.posts||[];state.more=data.more??state.posts.length===25;
 const action=(typeof reelCollectionsEntry==='function'?reelCollectionsEntry():'')+(state.admin?'<button class="secondary" data-action="reel-owner">Owner settings</button>':'')+(data.available?'<button class="primary" data-action="reel-upload">＋ Upload</button>':'');
 const managed=(data.own||[]).length?'<details class="panel reel-own"><summary>Manage my clips · '+data.own.length+'/5</summary>'+data.own.map(p=>'<div class="settings-item"><span>'+e(p.body||'Short clip')+'<small> · '+e(new Date(p.created).toLocaleDateString())+(p.hidden?' · hidden':'')+'</small></span><button type="button" class="danger-button" data-action="reel-delete-own" data-id="'+e(p.id)+'">Delete</button></div>').join('')+'</details>':'';
 main.innerHTML=head('Reels','Little moments in motion.','<div class="reel-head-actions">'+action+'</div>')+
 '<section class="panel reel-intro"><p>Scroll through the approved followers’ clips. Tap play when you want to watch. Sound starts muted; you choose when to unmute. Offscreen clips stop and unload.</p><p class="fineprint">Private clips · up to 60 seconds · 1 GiB shared monthly playback allowance.</p></section>'+managed+
 (!data.available?'<section class="panel"><h2>Short clips aren’t active right now</h2><p>The owner must enable this feature in the reviewed adult beta and keep the daily safety check current. Previously uploaded clips remain private and authors can delete or export them.</p></section>':state.posts.length?'<section class="reel-scroll" tabindex="0" aria-label="Short video feed">'+state.posts.map(p=>postCard(p)).join('')+'</section><div class="reel-paging"><button class="secondary" data-action="reel-prev">↑ Previous</button><button class="secondary" data-action="reel-next">↓ Next</button>'+(state.more?'<button class="secondary" data-action="reel-more">Load more</button>':'')+'</div>':empty('▷','No little clips yet','Share a short video or approve more connections to see their clips.') );
 restoreComments();
}
async function reelsLoad(seq){const d=await api('/reels');if(seq===state.seq&&state.view==='reels')reelsView(d)}
async function reelPlay(b){
 const box=b.closest('[data-reel-media]');if(!box)return;
 if(reelPlayback?.box===box){reelStop();return}
 reelStop();const serial=++reelWatchSerial,controller=new AbortController(),owner=state.me?.id;
 const job={box,button:b,controller,url:null,video:null,observer:null};reelPlayback=job;
 const message=box.querySelector('.error-text');message.textContent='';b.disabled=true;b.textContent='Loading private clip…';
 if(typeof IntersectionObserver==='function'){
  job.observer=new IntersectionObserver(entries=>{if(reelPlayback===job&&entries.some(x=>x.target===box&&!x.isIntersecting))reelStop()},{threshold:0});
  job.observer.observe(box);
 }
 try{
  const blob=await JSAuth.media(box.dataset.reelPath,controller.signal);
  if(reelPlayback!==job||serial!==reelWatchSerial||!box.isConnected||owner!==state.me?.id||document.hidden)return;
  if(blob.type!=='video/mp4'||blob.size>12*1024*1024)throw Error('Clip format unavailable.');
  job.url=URL.createObjectURL(blob);
  const video=document.createElement('video');job.video=video;
  video.controls=true;video.preload='none';video.muted=true;video.playsInline=true;video.disablePictureInPicture=true;video.setAttribute('controlslist','nodownload noplaybackrate noremoteplayback');video.setAttribute('aria-label','Short clip. '+(box.querySelector('.reel-description')?.textContent||''));
  video.addEventListener('ended',()=>{if(reelPlayback===job)reelStop()},{once:true});
  video.addEventListener('error',()=>{if(reelPlayback===job){reelStop();message.textContent='This MP4 cannot be played in your browser.'}},{once:true});
  video.src=job.url;box.querySelector('.reel-placeholder').hidden=true;box.prepend(video);box.classList.add('reel-playing');
  // Mobile Safari may require a second tap after the private asynchronous download.
  await video.play().catch(()=>{});
 }catch(error){if(reelPlayback===job){reelStop();message.textContent=error.message||'Clip no longer available.'}}
}
function reelFileData(file){
 if(!file||file.size<1||file.size>12582912||!(file.type==='video/mp4'||(!file.type&&/\.mp4$/i.test(file.name))))throw Error('Choose an MP4 file of at most 12 MiB.');
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('Could not read the file.'));reader.onload=()=>resolve('data:video/mp4;base64,'+String(reader.result).split(',')[1]);reader.readAsDataURL(file)});
}
async function reelSubmit(f){
 const d=new FormData(f);
 if(f.id==='reel-owner-form'){await api('/reels/owner','POST',{enabled:true,reviewed:d.has('reviewed'),monitor:d.has('monitor'),bounds:d.has('bounds')});dismiss();toast('Short clips enabled.');return loadView({quiet:true})}
 if(f.id==='reel-upload-form'){
  if(!d.has('audienceConfirmed')||!d.has('videoReviewed')||!reviewedSharing(f))throw Error('Review the audience, rights and privacy reminders.');
  const video=await reelFileData(d.get('video'));await api('/reels','POST',{video,text:d.get('text')||'',alt:d.get('alt'),audienceConfirmed:true,videoReviewed:true,privacyReviewed:true,repostAllowed:d.has('repostAllowed')});dismiss();toast('Your short clip was shared.');await loadView({quiet:true});
 }
}
async function reelAction(a,b){
 if(a==='reel-repost'||a==='reel-repost-permission'){
  const active=b.dataset.active==='true',permission=a==='reel-repost-permission';
  if(active&&!confirm(permission?'Allow your approved followers to repost this original clip? Only people who can already see your reel will be able to view shared copies. You can turn this off at any time.':'Repost this clip to your profile and the Home timeline of followers who can already see the original? Your username will be shown with it.'))return;
  if(permission&&!active&&!confirm('Turn off reposts? Existing reposts of this clip will be removed.'))return;
  reelStop();b.disabled=true;try{await api('/reels/'+b.dataset.id+'/'+(permission?'repost-permission':'repost'),'POST',{active,reviewed:true,revision:Number(b.dataset.revision||1)});toast(permission?(active?'Reposts allowed.':'Reposts disabled and removed.'):(active?'Reposted!':'Repost removed.'));await loadView({quiet:true})}finally{if(b.isConnected)b.disabled=false}return;
 }
 if(a==='reel-play')return reelPlay(b);
 if(a==='reel-upload')return reelOpenUpload();
 if(a==='reel-owner')return reelOwnerSettings();
 if(a==='reel-disable'){if(!confirm('Pause sharing and viewing of all clips? Stored clips remain private and owners can still delete or export them.'))return;await api('/reels/owner','POST',{enabled:false});dismiss();toast('Short clips paused.');return loadView({quiet:true})}
 if(a==='reel-delete-own'){if(!confirm('Permanently delete this clip and its interactions? Copies already seen or saved cannot be recalled.'))return;await api('/post/'+encodeURIComponent(b.dataset.id),'DELETE');toast('Clip deleted.');return loadView({quiet:true})}
 if(a==='reel-more'){const d=await api('/reels?offset='+state.posts.length);if(!d.available)return loadView({quiet:true});const old=new Set(state.posts.map(x=>x.id));const fresh=d.posts.filter(x=>!old.has(x.id));state.posts.push(...fresh);reelSnapshot.posts=state.posts;reelsView({...reelSnapshot,posts:state.posts,more:d.posts.length===25&&fresh.length>0});return}
 if(a==='reel-prev'||a==='reel-next'){const slot=main.querySelector('.reel-scroll');if(slot)slot.scrollBy({top:(a==='reel-prev'?-1:1)*slot.clientHeight,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});return}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)reelStop()});
document.addEventListener('click',ev=>{if(reelPlayback&&ev.target.closest('[data-action="post-menu"],[data-action="report-post"],[data-action="close"],[data-auth-action="signout"]'))reelStop()});
new MutationObserver(()=>{if(reelPlayback&&!reelPlayback.box.isConnected)reelStop()}).observe(document.body,{childList:true,subtree:true});
