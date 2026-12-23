/* Private video collections use only authenticated, already-visible clip references. */
const reelCollectionsEntry=()=>'<button class="secondary" type="button" data-action="collection-open">♡ Video collections</button>';
function reelCollectionButton(p){
 return p.reel_seconds?'<button class="secondary reel-collection-button" type="button" data-action="collection-picker" data-id="'+e(p.id)+'" aria-label="Save video to a private collection">＋ Collection</button>':'';
}
const collectionCount=n=>Number(n||0)+' '+(Number(n||0)===1?'clip':'clips');
function collectionListMarkup(data,reel=null){
 const entries=data.collections||[];
 const privateHint='<p class="fineprint">Only you can see these collections, their names and what you save. Collections do not make a clip visible to anyone else. Unavailable clips are removed or hidden.</p>';
 const cards=entries.map(c=>'<div class="collection-row"><div class="collection-label"><strong>'+e(c.name)+'</strong><small>'+e(collectionCount(c.count))+'</small></div>'+
  (reel?'<button type="button" data-action="collection-toggle" data-id="'+e(c.id)+'" data-reel="'+e(reel)+'" data-active="'+String(!c.contains)+'" aria-pressed="'+String(!!c.contains)+'" class="secondary '+(c.contains?'selected':'')+'">'+(c.contains?'✓ Saved · remove':'＋ Save here')+'</button>':
   '<button class="secondary" type="button" data-action="collection-view" data-id="'+e(c.id)+'">Open</button>')+'</div>').join('');
 return privateHint+(data.available?'':'<p class="notice-box">Video playback is paused. Your collections remain private and can still be managed.</p>')+
  '<div class="collection-stack">'+(cards||'<p class="fineprint">No collections yet. Create your first favourite-video folder.</p>')+'</div>'+
  '<div class="dialog-actions"><button class="primary" type="button" data-action="collection-create"'+(reel?' data-reel="'+e(reel)+'"':'')+'>＋ New collection</button>'+(reel?'<button class="secondary" type="button" data-action="collection-open">Manage collections</button>':'')+'</div>';
}
function collectionFormMarkup(collection=null,reel=null){
 return '<form id="reel-collection-form"'+(collection?' data-id="'+e(collection.id)+'"':'')+(reel?' data-reel="'+e(reel)+'"':'')+'>'+
  '<div class="field"><label for="reel-collection-name">Collection name</label><input id="reel-collection-name" name="name" maxlength="40" required value="'+e(collection?.name||'')+'" placeholder="Little favourites ♡"></div>'+
  '<p class="fineprint">Private to you. Choose a simple name without sensitive personal information.'+(reel?' This clip will be saved here too.':'')+'</p>'+
  '<p class="error-text" role="alert"></p><div class="dialog-actions"><button class="primary" type="submit">'+(collection?'Save name':'Create collection')+'</button><button type="button" class="secondary" data-action="'+(collection?'collection-view':reel?'collection-picker':'collection-open')+'"'+(collection?' data-id="'+e(collection.id)+'"':reel?' data-id="'+e(reel)+'"':'')+'>Back</button></div></form>';
}
function collectionDetailMarkup(data){
 const c=data.collection;
 const items=(data.items||[]).map(p=>'<div class="collection-row collection-clip"><div class="collection-label"><strong>'+e(p.body||p.alt||'Short clip')+'</strong><small>@'+e(p.handle)+' · '+Math.ceil(Number(p.seconds||0))+'s</small></div><div class="actions"><button type="button" class="secondary" data-post="'+e(p.id)+'">Open video</button><button type="button" class="secondary" data-action="collection-remove" data-id="'+e(c.id)+'" data-reel="'+e(p.id)+'">Remove</button></div></div>').join('');
 return '<p class="fineprint">Private collection · '+e(collectionCount(data.items?.length||0))+' available. No extra copies of videos are made.</p>'+
 (data.available?'':'<p class="notice-box">Videos are temporarily paused. You can rename or delete your collection.</p>')+
 '<div class="collection-stack">'+(items||'<p class="fineprint">No available clips. Use the Collection button on a visible Reel to add it here.</p>')+'</div>'+
 '<div class="dialog-actions"><button type="button" class="secondary" data-action="collection-rename" data-id="'+e(c.id)+'">Rename</button><button type="button" class="danger-button" data-action="collection-delete" data-id="'+e(c.id)+'">Delete collection</button><button type="button" class="secondary" data-action="collection-open">All collections</button></div>';
}
function collectionContext(){return {owner:state.me?.id,seq:state.seq}}
function collectionContextIsCurrent(c){return !!c.owner&&state.me?.id===c.owner&&state.seq===c.seq&&!state.termsRequired&&!state.privacyPaused&&!state.suspension}
async function reelCollectionsDialog(reel=null){
 reelStop();const context=collectionContext();
 const data=await api('/reel-collections'+(reel?'?reel='+encodeURIComponent(reel):''));
 if(collectionContextIsCurrent(context))dialog(reel?'Save to video collection':'My video collections',collectionListMarkup(data,reel));
}
async function reelCollectionDetail(id,rename=false){
 reelStop();const context=collectionContext();
 const data=await api('/reel-collections/'+encodeURIComponent(id));
 if(collectionContextIsCurrent(context))dialog(rename?'Rename collection':data.collection.name,rename?collectionFormMarkup(data.collection):collectionDetailMarkup(data));
}
async function reelCollectionAction(a,b){
 const id=b.dataset.id,reel=b.dataset.reel,context=collectionContext();
 if(a==='collection-open')return reelCollectionsDialog();
 if(a==='collection-picker')return reelCollectionsDialog(id);
 if(a==='collection-create'){reelStop();return dialog('New private video collection',collectionFormMarkup(null,reel||null))}
 if(a==='collection-view'||a==='collection-rename')return reelCollectionDetail(id,a==='collection-rename');
 if(a==='collection-delete'){
  if(!confirm('Delete this private collection? This removes only its references, not the original videos.'))return;
  b.disabled=true;try{await api('/reel-collections/'+encodeURIComponent(id),'DELETE');if(collectionContextIsCurrent(context)){toast('Collection deleted.');await reelCollectionsDialog()}}finally{if(b.isConnected)b.disabled=false}return;
 }
 if(a==='collection-toggle'||a==='collection-remove'){
  const active=a==='collection-toggle'&&b.dataset.active==='true';
  b.disabled=true;try{
   await api('/reel-collections/'+encodeURIComponent(id)+'/items/'+encodeURIComponent(reel),'POST',{active});
   if(collectionContextIsCurrent(context)){toast(active?'Saved to your collection.':'Removed from your collection.');if(a==='collection-toggle')await reelCollectionsDialog(reel);else await reelCollectionDetail(id)}
  }finally{if(b.isConnected)b.disabled=false}
 }
}
async function reelCollectionSubmit(f){
 const d=new FormData(f),context=collectionContext(),id=f.dataset.id,reel=f.dataset.reel;
 if(id){await api('/reel-collections/'+encodeURIComponent(id),'POST',{name:d.get('name')});if(collectionContextIsCurrent(context)){toast('Collection renamed.');await reelCollectionDetail(id)}}
 else {const r=await api('/reel-collections','POST',{name:d.get('name'),reelId:reel||null});if(collectionContextIsCurrent(context)){toast(reel?'Collection created and clip saved.':'Collection created.');if(reel)await reelCollectionsDialog(reel);else await reelCollectionDetail(r.id)}}
}
