/* Private, fixed-roster photo albums. All data is server-authorised on every read. */
const sbRules='Private scrapbook for 2–6 adults. Only the creator must mutually follow every participant; no blocked pair may share an album. Everyone must read and accept the exact roster within seven days before memories can be added. No new people can join. If anyone leaves, declines, pauses membership, is suspended, deletes their account, blocks another participant or ends a required connection with the creator, the entire scrapbook closes permanently and its ordinary photos and captions are removed for everyone. Reported evidence may be kept privately for up to 30 days. Other participants can screenshot or save visible photos; copies cannot be recalled. Do not share links, sensitive details, explicit content or identifiable children.';
let sbCurrent=null,sbLastStamp='',sbPolling=false,sbDrafts=new WeakMap();
function sbHeading(){return head('Shared scrapbooks','Little memories, shared with the people you choose.','<button class="secondary" data-view="world">← Our little world</button>')}
function sbListMarkup(data){
 if(!data.available)return sbHeading()+'<section class="panel"><h2>Scrapbooks are paused</h2><p>The invited adult beta needs its current daily safety review. No photo or album is accessible while paused.</p></section>';
 const cards=data.albums.map(a=>'<button type="button" class="sb-album-card" data-action="sb-open" data-id="'+e(a.id)+'"><span class="sb-album-cover" aria-hidden="true">📸</span><strong>'+e(a.title)+'</strong><small>'+Number(a.roster_size)+' people · '+(a.activated_at?Number(a.memory_count)+' memories':a.accepted_at?'Waiting for everyone':'Invitation · review roster')+'</small></button>').join('');
 return sbHeading()+'<section class="panel sb-intro"><div><h2>Our photo albums</h2><p>Private, collaborative little albums. Each person can be in up to five scrapbooks; each album holds 20 memories.</p><p class="fineprint">Only compressed photos under 500 KB. Shared 20 MiB storage allowance and monthly viewing limits keep this free.</p></div><button class="primary" data-action="sb-new">＋ New scrapbook</button></section>'+(cards?'<div class="sb-album-grid">'+cards+'</div>':'<section class="panel sb-empty"><h2>♡ Start a little album</h2><p>Invite a few mutual followers and wait for everybody to accept.</p></section>');
}
function sbAlbumMarkup(data){
 const a=data.album,roster=data.roster,id=e(a.id),own=a.owner===state.me.id;
 const rosterHtml='<ul class="sb-roster">'+roster.map(p=>'<li>@'+e(p.handle)+(p.id===a.owner?' · Creator':'')+' <small>'+(p.accepted_at?'✓ Accepted':'Awaiting consent')+'</small></li>').join('')+'</ul>';
 const controls='<div class="dialog-actions">'+(!own?'<button class="secondary" data-action="sb-report-album" data-id="'+id+'">Report album title</button>':'')+'<button class="danger-button" data-action="sb-close" data-id="'+id+'">'+(own?'Close scrapbook':a.activated_at?'Leave & close scrapbook':'Decline / close scrapbook')+'</button></div>';
 const heading=head(a.title,'♡ Private shared memories','<button class="secondary" data-action="sb-back">← All scrapbooks</button>');
 if(!data.active)return heading+'<section class="panel"><h2>Review the exact invitation</h2>'+rosterHtml+'<p>'+e(sbRules)+'</p>'+(a.accepted_at?'<p class="notice-box">You accepted. Waiting for every other invited person.</p>':'<form id="sb-accept-form" data-id="'+id+'" data-roster="'+e(data.rosterKey)+'"><label class="legal-check"><input name="reviewed" type="checkbox" required> I approve this exact roster and understand permanent closure and deletion rules.</label><p class="error-text" role="alert"></p><button class="primary" type="submit">Accept invitation</button></form>')+controls+'</section>';
 const memories=data.memories.map(m=>'<article class="panel sb-memory"><div class="sb-photo-frame"><img data-private-media="/media/scrapbook/'+e(m.id)+'" alt="'+e(m.alt)+'"></div><div class="sb-photo-caption">'+(m.caption?'<p>'+e(m.caption)+'</p>':'')+'<small>@'+e(m.handle)+' · '+e(new Date(m.created).toLocaleDateString())+'</small></div><div class="sb-memory-actions">'+(m.author===state.me.id?'<button class="text-button" data-action="sb-delete-memory" data-id="'+e(m.id)+'">Delete memory</button>':'<button class="text-button" data-action="sb-report-memory" data-id="'+e(m.id)+'">Report memory</button>')+'</div></article>').join('');
 return heading+'<section class="panel sb-intro"><div><h2>'+Number(data.memories.length)+' / 20 memories</h2><p>A little shared photo book for '+Number(a.roster_size)+' people.</p></div><button class="primary" data-action="sb-memory" '+(data.memories.length>=20?'disabled':'')+'>＋ Add a memory</button></section>'+(memories?'<div class="sb-memory-grid">'+memories+'</div>':'<section class="panel sb-empty"><h2>📷 The first page awaits</h2><p>Add a photo and a caption to begin your album.</p></section>')+'<section class="panel"><details><summary>Participants and privacy rules</summary>'+rosterHtml+'<p>'+e(sbRules)+'</p></details>'+controls+'</section>';
}
const sbIsCurrent=(seq,actor)=>seq===state.seq&&state.view==='scrapbooks'&&actor===state.me?.id;
function sbStamp(data){return JSON.stringify(data)}
async function scrapbooksView(seq=state.seq){
 const actor=state.me?.id,album=sbCurrent;
 let data;try{data=await api(album?'/scrapbooks/'+album:'/scrapbooks')}catch(error){if(!sbIsCurrent(seq,actor)||album!==sbCurrent)return;if(album&&/not available|unavailable|paused/i.test(error.message)){sbCurrent=null;sbLastStamp='';toast('Scrapbook access ended.');return scrapbooksView(seq)}throw error}
 if(!sbIsCurrent(seq,actor)||album!==sbCurrent)return;
 sbLastStamp=sbStamp(data);main.innerHTML=album?sbAlbumMarkup(data):sbListMarkup(data);
}
async function sbRefresh(){
 const seq=state.seq,actor=state.me?.id,album=sbCurrent;
 try{await scrapbooksView(seq)}catch(error){if(!sbIsCurrent(seq,actor)||album!==sbCurrent)return;sbCurrent=null;sbLastStamp='';main.innerHTML=sbHeading()+'<section class="panel"><h2>Scrapbook unavailable</h2><p>'+e(error.message)+'</p><button class="secondary" data-action="sb-back">Back to scrapbooks</button></section>';}
}
async function sbNewDialog(){
 const seq=state.seq,actor=state.me?.id,data=await api('/scrapbooks');
 if(!sbIsCurrent(seq,actor))return;
 if(!data.available||!data.peers.length){toast(data.available?'You need at least one approved mutual follower.':'Scrapbooks are temporarily paused.');return}
 dialog('Start a scrapbook','<form id="sb-create-form"><p>'+e(sbRules)+'</p><label class="field">Album title<input name="title" maxlength="48" required placeholder="Our little adventures"></label><fieldset class="sb-select"><legend>Invite 1–5 mutual followers</legend>'+data.peers.map(p=>'<label class="legal-check"><input name="member" type="checkbox" value="'+e(p.id)+'"> @'+e(p.handle)+'</label>').join('')+'</fieldset><label class="legal-check"><input name="reviewed" type="checkbox" required> I agree to this exact private roster and permanent closure rules.</label>'+privacySharingCheck()+'<p class="error-text" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" data-action="close">Cancel</button><button type="submit" class="primary">Create invitation</button></div></form>');
}
function sbMemoryDialog(){
 if(!sbCurrent||state.view!=='scrapbooks')return;
 dialog('Add a little memory','<form id="sb-memory-form" data-id="'+e(sbCurrent)+'"><p>Share one photo with this fixed, accepted group. Everyone in the album can view it and may copy it. You can remove your photo at any time.</p><label class="field">Choose photo<input id="sb-photo-input" type="file" accept="image/jpeg,image/png,image/webp" required></label><div class="sb-photo-preview" hidden></div><label class="field">Caption (optional)<textarea name="caption" rows="3" maxlength="300" placeholder="A little memory…"></textarea></label><label class="field">Accessible photo description<input name="alt" maxlength="220" required placeholder="Describe this photo"></label>'+privacySharingCheck()+'<p class="error-text" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" data-action="close">Cancel</button><button type="submit" class="primary">Add memory</button></div></form>');
}
async function sbPreparePhoto(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15000000)throw Error('Choose a JPG, PNG or WebP under 15 MB.');
 const bitmap=await createImageBitmap(file);try{
 const can=document.createElement('canvas'),ctx=can.getContext('2d');if(!ctx)throw Error('Photo processing is unavailable.');
 const scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));can.width=Math.max(1,Math.round(bitmap.width*scale));can.height=Math.max(1,Math.round(bitmap.height*scale));ctx.fillStyle='#fff';ctx.fillRect(0,0,can.width,can.height);ctx.drawImage(bitmap,0,0,can.width,can.height);
 let data=can.toDataURL('image/jpeg',.78);for(const quality of [.62,.45,.30]){if(data.length<675000)break;data=can.toDataURL('image/jpeg',quality)}
 if(data.length>=675000)throw Error('Choose a smaller photo.');return data;
 }finally{bitmap.close()}
}
document.addEventListener('change',async ev=>{
 const input=ev.target;if(input.id!=='sb-photo-input')return;const f=input.form,record={pending:true,data:null};sbDrafts.set(f,record);
 const b=f.querySelector('[type=submit]'),err=f.querySelector('.error-text'),preview=f.querySelector('.sb-photo-preview');b.disabled=true;err.textContent='';
 try{record.data=await sbPreparePhoto(input.files[0]);if(f.isConnected&&sbDrafts.get(f)===record){preview.hidden=false;preview.innerHTML='<img src="'+e(record.data)+'" alt="Photo preview">'}}
 catch(error){if(f.isConnected&&sbDrafts.get(f)===record){preview.hidden=true;preview.innerHTML='';err.textContent=error.message}}
 finally{if(sbDrafts.get(f)===record){record.pending=false;b.disabled=false}}
});
async function sbAction(a,b){
 const seq=state.seq,actor=state.me?.id,id=b.dataset.id;
 if(a==='sb-review-image'&&state.view==='moderation'&&state.admin){const holder=b.closest('.sb-report-photo');if(holder)holder.innerHTML='<img class="sb-evidence-photo" data-private-media="/media/scrapbook-report/'+e(id)+'" alt="Photo specifically included in this report">';return;}
 if(state.view!=='scrapbooks')return;
 if(a==='sb-back'){sbCurrent=null;await sbRefresh();return}
 if(a==='sb-open'){sbCurrent=id;await sbRefresh();return}
 if(a==='sb-new')return sbNewDialog();
 if(a==='sb-memory')return sbMemoryDialog();
 if(a==='sb-report-album')return report('scrapbook-album',id);
 if(a==='sb-report-memory')return report('scrapbook-memory',id);
 if(a==='sb-close'){if(!confirm('Permanently close this scrapbook for every participant and delete all ordinary photos and captions? Specifically reported evidence may remain for 30 days.'))return;await api('/scrapbooks/'+id+'/close','POST',{confirm:true});if(sbIsCurrent(seq,actor)){sbCurrent=null;dismiss();toast('Scrapbook closed.');await sbRefresh()}return}
 if(a==='sb-delete-memory'){if(!confirm('Remove your photo and caption for everyone? Copies saved by others cannot be recalled.'))return;const album=sbCurrent;await api('/scrapbooks/'+album+'/memory/'+id,'DELETE',{confirm:true});if(sbIsCurrent(seq,actor)&&sbCurrent===album){toast('Memory removed.');await sbRefresh()}}
}
async function sbSubmit(f){
 const seq=state.seq,actor=state.me?.id,album=sbCurrent,d=new FormData(f);
 if(f.id==='sb-create-form'){const ids=d.getAll('member');if(ids.length<1||ids.length>5)throw Error('Choose 1–5 mutual followers.');const r=await api('/scrapbooks','POST',{title:d.get('title'),members:ids,reviewed:d.has('reviewed'),privacyReviewed:reviewedSharing(f)});if(sbIsCurrent(seq,actor)){dismiss();sbCurrent=r.id;toast('Private invitation created.');await sbRefresh()}return}
 if(f.id==='sb-accept-form'){await api('/scrapbooks/'+f.dataset.id+'/accept','POST',{reviewed:d.has('reviewed'),rosterKey:f.dataset.roster});if(sbIsCurrent(seq,actor)&&album===sbCurrent){toast('Invitation accepted.');await sbRefresh()}return}
 if(f.id==='sb-memory-form'){const record=sbDrafts.get(f);if(record?.pending||!record?.data)throw Error('Wait for a photo to finish preparing.');await api('/scrapbooks/'+f.dataset.id+'/memory','POST',{caption:d.get('caption'),alt:d.get('alt'),photo:record.data,privacyReviewed:reviewedSharing(f)});if(sbIsCurrent(seq,actor)&&album===sbCurrent){dismiss();toast('Memory added.');await sbRefresh()}}
}
async function sbPoll(){
 if(sbPolling||document.hidden||state.view!=='scrapbooks'||!state.me||state.termsRequired||state.privacyPaused||state.suspension||state.communityPaused)return;
 sbPolling=true;const seq=state.seq,actor=state.me.id,album=sbCurrent;
 try{const data=await api(album?'/scrapbooks/'+album:'/scrapbooks');if(!sbIsCurrent(seq,actor)||album!==sbCurrent)return;
 const stamp=sbStamp(data);
 if(stamp!==sbLastStamp){if(!album&&!data.available){dismiss();sbLastStamp=stamp;main.innerHTML=sbListMarkup(data)}
 else if(!dlg.open&&!main.querySelector('button:disabled')){sbLastStamp=stamp;main.innerHTML=album?sbAlbumMarkup(data):sbListMarkup(data)}}
 }catch(error){if(sbIsCurrent(seq,actor)&&album===sbCurrent&&/unavailable|not available|paused|sign in|terms|adult/i.test(error.message)){dismiss();sbCurrent=null;sbLastStamp='';main.innerHTML=sbHeading()+'<section class="panel"><h2>Scrapbook unavailable</h2><p>Access ended or the private beta is temporarily paused.</p><button class="secondary" data-action="sb-back">Back to scrapbooks</button></section>'}}
 finally{sbPolling=false}
}
setInterval(sbPoll,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sbPoll()});
