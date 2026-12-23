/* Private uploaded art. Only visible/static artwork fetches automatically; animated art is opt-in. */
const artMarkerUI=id=>typeof id==='string'?id.match(/^art:([es]):([pg]):([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/):null;
const artJobs=new Map();let artLibraryState=null,artObserve=null,artReturnToPost=false;
function artMarkup(id,override='',label=''){
 const m=artMarkerUI(id);if(!m)return '';
 const kind=m[1]==='e'?'emoji':'sticker',motion=m[2]==='g',path=override||'/media/art/'+m[3],report=path.startsWith('/media/art-report/');
 return '<span class="custom-art custom-art-'+kind+'" data-art-card data-art-path="'+e(path)+'" data-art-format="'+e(m[2])+'" data-art-label="'+e(label||'Custom '+kind)+'" '+(!motion&&!report?'data-art-static':'')+'><span data-art-placeholder>'+e(label||'Custom '+kind)+'</span><button type="button" class="text-button" data-art-play '+(!motion&&!report?'hidden':'')+' aria-label="'+e(motion?'Play animated '+kind:'Load '+kind)+'">'+(motion?'▶ Play':'Load')+'</button><span data-art-error class="fineprint" aria-live="polite"></span></span>';
}
function artStop(card,offscreen=false){
 const job=artJobs.get(card);if(job){artJobs.delete(card);job.abort.abort();clearTimeout(job.timer);if(job.url)URL.revokeObjectURL(job.url);job.img?.remove()}
 const ph=card.querySelector('[data-art-placeholder]'),b=card.querySelector('[data-art-play]');if(ph)ph.hidden=false;
 if(b){b.disabled=false;b.hidden=card.hasAttribute('data-art-static')&&offscreen;b.textContent=card.dataset.artFormat==='g'?'▶ Play':'Load';b.setAttribute('aria-pressed','false')}
}
async function artPlay(card){
 if(!card?.isConnected||document.hidden||artJobs.has(card))return;
 const ph=card.querySelector('[data-art-placeholder]'),b=card.querySelector('[data-art-play]'),err=card.querySelector('[data-art-error]');
 const motion=card.dataset.artFormat==='g',job={abort:new AbortController(),img:null,url:null,timer:null};artJobs.set(card,job);
 if(b){b.disabled=true;b.textContent='Loading…'}if(err)err.textContent='';
 try{
  const blob=await JSAuth.media(card.dataset.artPath,job.abort.signal);if(artJobs.get(card)!==job||!card.isConnected||document.hidden)return;
  if(blob.type!==(motion?'image/gif':'image/png')||blob.size>524288)throw Error('Artwork unavailable.');
  job.url=URL.createObjectURL(blob);job.img=document.createElement('img');job.img.alt=card.dataset.artLabel||'Custom artwork';job.img.decoding='async';
  job.img.addEventListener('error',()=>{if(artJobs.get(card)===job){artStop(card);if(err)err.textContent='Artwork unavailable.'}},{once:true});
  job.img.src=job.url;card.prepend(job.img);if(ph)ph.hidden=true;if(b){b.disabled=false;b.hidden=!motion;b.textContent='■ Stop';b.setAttribute('aria-pressed','true')}
  if(motion)job.timer=setTimeout(()=>artStop(card),12000);
 }catch(error){if(artJobs.get(card)===job){artStop(card);if(err)err.textContent='Artwork removed, unavailable or viewing limit reached.'}}
}
function artRefreshCards(){
 for(const card of artJobs.keys())if(!card.isConnected)artStop(card);
 for(const card of document.querySelectorAll('[data-art-card]')){
  if(card.dataset.artObserved)return;card.dataset.artObserved='1';
  if(typeof IntersectionObserver==='function'){
   if(!artObserve)artObserve=new IntersectionObserver(entries=>{for(const entry of entries){const card=entry.target;if(!card.isConnected){artObserve.unobserve(card);continue}if(entry.isIntersecting&&card.hasAttribute('data-art-static')&&!card.dataset.artAttempted){card.dataset.artAttempted='1';artPlay(card)}else if(!entry.isIntersecting&&card.dataset.artFormat==='g')artStop(card,true);else if(!entry.isIntersecting&&card.hasAttribute('data-art-static')&&artJobs.size>24){artStop(card,true);delete card.dataset.artAttempted;}}}, {threshold:0});
   artObserve.observe(card);
  }else if(card.hasAttribute('data-art-static'))card.querySelector('[data-art-play]').hidden=false;
 }
}
function artClearMedia(){for(const card of [...artJobs.keys()])artStop(card,true);artObserve?.disconnect();artObserve=null;for(const card of document.querySelectorAll('[data-art-card]')){delete card.dataset.artObserved;delete card.dataset.artAttempted}}
if(typeof MutationObserver==='function')new MutationObserver(artRefreshCards).observe(document.body,{childList:true,subtree:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden)artClearMedia();else artRefreshCards()});
async function artPicker(control){
 if(!control||control.dataset.gifKey==='banner')return;const panel=control.querySelector('[data-art-choices]');if(!panel)return;const serial=String(Number(panel.dataset.artSerial||0)+1);panel.dataset.artSerial=serial;
 panel.innerHTML='<p class="fineprint">Loading your custom library…</p>';
 try{const d=await api('/art');if(serial!==panel.dataset.artSerial||!panel.isConnected)return;artLibraryState=d;
  panel.innerHTML='<div class="art-picker-head"><strong>My custom emoji &amp; stickers</strong><button type="button" class="secondary" data-art-action="library">Manage / upload</button></div>'+
  (d.available?(d.assets.length?'<div class="art-picker-grid">'+d.assets.map(a=>'<button type="button" class="gif-option" data-gif-pick="'+e(a.marker)+'"><span aria-hidden="true">'+(a.kind==='e'?'☺':'✦')+(a.format==='g'?' ▷':'')+'</span><span>'+e(a.label)+'</span></button>').join('')+'</div>':'<p class="fineprint">Your personal artwork library is empty.</p>'):'<p class="fineprint">Custom artwork is not enabled right now. Original JourStory stickers still work.</p>');
 }catch{if(panel.isConnected)panel.innerHTML='<p class="fineprint">Custom artwork library unavailable.</p>'}
}
async function artLibrary(){
 const d=await api('/art');artLibraryState=d;
 dialog('My emoji & stickers',(artReturnToPost?'<div class="dialog-actions"><button type="button" class="secondary" data-action="compose">← Back to post draft</button></div>':'')+'<p>Personal artwork can be reused in posts, comments, direct messages and group messages. It is not a public emoji pack. Others can see an item only through shared content they can access.</p><div class="notice-box">PNG or WebP (converted to still PNG) and moving GIF. Up to 256 × 256, 512 KiB, 40 frames, 12 seconds. 20 items per member, 20 MiB beta-wide. Animated uploads never autoplay.</div>'+
 (state.admin?'<div class="dialog-actions"><button type="button" class="secondary" data-art-action="owner">Owner settings</button></div>':'')+
 (!d.available?'<p class="notice-box">Custom artwork is paused. Existing library items can still be removed or exported. The owner must enable this feature in the reviewed invite-only beta.</p>':'<form id="art-upload-form"><div class="field"><label>Artwork name<input name="label" required maxlength="48" placeholder="Little heart"></label></div><div class="field"><label>Display type<select name="kind"><option value="e">Small emoji</option><option value="s">Large sticker</option></select></label></div><div class="field"><label>Image file<input name="image" type="file" accept="image/png,image/webp,image/gif" required></label></div><label class="legal-check"><input name="artReviewed" type="checkbox" required> I have the rights to share all parts of this file; it contains no illegal, sexual, exploitative or unsafe material.</label>'+privacySharingCheck()+'<p class="error-text" role="alert"></p><button class="primary" type="submit">Add to my library</button></form>')+
 '<h3>My artwork · '+d.assets.length+'/20</h3>'+(d.assets.length?'<div class="art-library-grid">'+d.assets.map(a=>'<article class="art-library-card">'+artMarkup(a.marker,a.media,a.label)+'<strong>'+e(a.label)+'</strong><small>'+e(a.kind==='e'?'Emoji':'Sticker')+(a.format==='g'?' · animated':' · still')+'</small><button type="button" class="danger-button" data-art-action="delete" data-id="'+e(a.id)+'">Remove</button></article>').join('')+'</div>':'<p class="fineprint">No custom artwork yet.</p>'));
}
function artOwner(){
 dialog('Custom artwork · owner controls','<form id="art-owner-form"><p>Uploaded files can carry copyright or harmful content. Enable only in the reviewed invitation-only adult beta and monitor reports, provider usage and the daily safety check. Feature uploads and ordinary display pause when the safety check expires.</p><div class="notice-box">20 items per member, 512 KiB each, 20 MiB global physical storage, 512 MiB shared UTC-month ordinary artwork download allowance. These limits do not guarantee free hosting usage.</div><label class="legal-check"><input name="reviewed" type="checkbox" required> I reviewed risks of uploaded media, unsafe material and copyright.</label><label class="legal-check"><input name="monitor" type="checkbox" required> I will respond to reports and pause the feature if I cannot monitor it.</label><label class="legal-check"><input name="bounds" type="checkbox" required> I understand the storage and delivery caps and will monitor provider usage.</label><p class="error-text" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" data-legal-action="daily-safety">Daily safety check</button><button type="submit" class="primary">Enable custom artwork</button></div></form>'+(artLibraryState?.enabled?'<div class="dialog-actions"><button type="button" class="danger-button" data-art-action="disable">Pause custom artwork</button></div>':''));
}
async function artReadFile(file){
 if(!file||file.size<1||file.size>5242880||!['image/png','image/webp','image/gif'].includes(file.type))throw Error('Choose a PNG, WebP or GIF under 5 MiB. The stored artwork must be at most 512 KiB.');
 if(file.type==='image/gif'){
  if(file.size>524288)throw Error('Animated GIF must be at most 512 KiB. Export a smaller GIF.');
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Could not read GIF.'));reader.readAsDataURL(file)});
 }
 let bitmap;
 try{bitmap=await createImageBitmap(file);if(bitmap.width>4096||bitmap.height>4096)throw Error('Export a smaller source image.');const canvas=document.createElement('canvas'),scale=Math.min(1,256/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image processing unavailable.');ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);const data=canvas.toDataURL('image/png');if(data.length>699074)throw Error('Artwork is too large after resizing.');return data}finally{bitmap?.close()}
}
function artRefreshPickers(){for(const control of document.querySelectorAll('.gif-control'))if(control.querySelector('[data-art-choices]')&&!control.querySelector('.gif-picker')?.hidden)artPicker(control);}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-art-action],[data-art-play]');if(!b)return;ev.preventDefault();
 try{if(b.hasAttribute('data-art-play')){const card=b.closest('[data-art-card]');if(!card)return;if(artJobs.has(card)){artStop(card);return}await artPlay(card);return}
  switch(b.dataset.artAction){
   case 'library':artReturnToPost=!!document.querySelector('#dialog[open] #post-form');return await artLibrary();
   case 'owner':return artOwner();
   case 'delete':if(confirm('Remove this artwork from your library and every place it was shared? Previous content stays, with the artwork marked unavailable. Copies others saved and specific safety-report evidence cannot be recalled.')){await api('/art/'+encodeURIComponent(b.dataset.id),'DELETE');artClearMedia();toast('Artwork removed.');await artLibrary();artRefreshPickers();}return;
   case 'disable':if(confirm('Pause custom artwork sharing and display? Existing library files remain private.')){await api('/art/owner','POST',{enabled:false});artClearMedia();await artLibrary();artRefreshPickers();}return;
  }
 }catch(error){toast(error.message)}
});
document.addEventListener('submit',async ev=>{
 const f=ev.target;if(!['art-upload-form','art-owner-form'].includes(f.id))return;ev.preventDefault();ev.stopImmediatePropagation();
 const b=f.querySelector('button[type=submit]'),err=f.querySelector('.error-text');if(b)b.disabled=true;if(err)err.textContent='';
 try{const d=new FormData(f);if(f.id==='art-owner-form'){await api('/art/owner','POST',{enabled:true,reviewed:d.has('reviewed'),monitor:d.has('monitor'),bounds:d.has('bounds')});toast('Custom artwork enabled.');}
 else {if(!d.has('artReviewed')||!reviewedSharing(f))throw Error('Review rights and the privacy reminder.');const image=await artReadFile(d.get('image'));await api('/art','POST',{image,label:d.get('label'),kind:d.get('kind'),artReviewed:true,privacyReviewed:true});toast('Added to your custom artwork.');}await artLibrary();artRefreshPickers();
 }catch(error){if(err)err.textContent=error.message;else toast(error.message)}finally{if(b)b.disabled=false}
});
