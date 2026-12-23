/* Self-hosted sticker catalogue. Only an allowlisted ID is stored or shared. */
const gifDrafts=new Map();
const gifHasCustom=id=>typeof artMarkerUI==='function'&&!!artMarkerUI(id);
const gifEntry=id=>typeof id==='string'&&Object.hasOwn(GIF_CATALOG,id)?GIF_CATALOG[id]:null;
function gifMarkup(id,cover=false){
 if(!cover&&gifHasCustom(id))return artMarkup(id);
 const g=gifEntry(id);if(!g)return '';
 return '<div class="gif-media'+(cover?' gif-cover':'')+'" data-gif-card="'+e(id)+'"><img src="'+g.still+'" alt="'+e(g.label)+'" width="160" height="72"><button class="gif-play" type="button" data-gif-play aria-pressed="false" aria-label="Play GIF: '+e(g.label)+'">▶ GIF</button></div>';
}
function gifSelected(id){return (gifEntry(id)||gifHasCustom(id))?'<div class="gif-selected">'+gifMarkup(id)+'<button type="button" class="text-button" data-gif-clear>Remove artwork</button></div>':''}
function gifControl(key,initial){
 const chosen=initial===undefined?gifDrafts.get(key)||null:initial;
 return '<div class="gif-control" data-gif-key="'+e(key)+'"><div data-gif-selection>'+gifSelected(chosen)+'</div><input type="hidden" name="gifId" value="'+e(chosen||'')+'"><button type="button" class="secondary gif-toggle" data-gif-toggle aria-expanded="false">GIF · '+(key==='banner'?'Choose a sticker':'Stickers & custom emoji')+'</button><div class="gif-picker" hidden></div></div>';
}
function gifChoices(query=''){
 const q=query.toLowerCase().trim();return Object.entries(GIF_CATALOG).filter(([id,g])=>(id+' '+g.label+' '+g.category).toLowerCase().includes(q)).map(([id,g])=>'<button type="button" class="gif-option" data-gif-pick="'+e(id)+'"><img loading="lazy" src="'+g.still+'" alt="" width="160" height="72"><span>'+e(g.label)+'</span></button>').join('')||'<p class="fineprint">No matching GIFs.</p>';
}
function selectGif(control,id){
 const key=control.dataset.gifKey,value=gifEntry(id)||(key!=='banner'&&gifHasCustom(id))?id:null;
 if(value)gifDrafts.set(key,value);else gifDrafts.delete(key);
 control.querySelector('[name=gifId]').value=value||'';
 control.querySelector('[data-gif-selection]').innerHTML=gifSelected(value);
 const picker=control.querySelector('.gif-picker');picker.hidden=true;control.querySelector('[data-gif-toggle]').setAttribute('aria-expanded','false');
}
function gifValue(f){const id=f.querySelector('[name=gifId]')?.value;return gifEntry(id)||(f.id!=='appearance-form'&&gifHasCustom(id))?id:null;}
let gifPlaybackTimers=new WeakMap();
function stopGif(card){const g=gifEntry(card.dataset.gifCard);if(!g)return;clearTimeout(gifPlaybackTimers.get(card));card.querySelector('img').src=g.still;const b=card.querySelector('[data-gif-play]');b.textContent='▶ GIF';b.setAttribute('aria-pressed','false');b.setAttribute('aria-label','Play GIF: '+g.label);}
document.addEventListener('click',ev=>{
 const play=ev.target.closest('[data-gif-play]');if(play){const card=play.closest('[data-gif-card]'),g=gifEntry(card?.dataset.gifCard);if(!g)return;if(play.getAttribute('aria-pressed')==='true'){stopGif(card);return;}card.querySelector('img').src=g.gif;play.textContent='■ Stop';play.setAttribute('aria-pressed','true');play.setAttribute('aria-label','Stop GIF: '+g.label);gifPlaybackTimers.set(card,setTimeout(()=>{if(card.isConnected)stopGif(card)},4200));return;}
 const b=ev.target.closest('[data-gif-toggle],[data-gif-pick],[data-gif-clear]');if(!b)return;const control=b.closest('.gif-control');if(!control)return;
 if(b.hasAttribute('data-gif-pick')||b.hasAttribute('data-gif-clear')){selectGif(control,b.dataset.gifPick||null);control.querySelector('[data-gif-toggle]').focus();return;}
 const picker=control.querySelector('.gif-picker');if(picker.hidden){picker.innerHTML='<label class="field"><span>Find a GIF</span><input type="search" data-gif-search placeholder="Love, happy, coffee…"></label><p class="fineprint">Original JourStory stickers · no external GIF services. Motion plays only when requested.</p><div class="gif-grid">'+gifChoices()+'</div>'+(control.dataset.gifKey==='banner'?'':'<section class="art-picker" data-art-choices></section>');picker.hidden=false;b.setAttribute('aria-expanded','true');picker.querySelector('input').focus();if(typeof artPicker==='function')artPicker(control);}else{picker.hidden=true;b.setAttribute('aria-expanded','false');}
});
document.addEventListener('input',ev=>{if(ev.target.matches('[data-gif-search]'))ev.target.closest('.gif-picker').querySelector('.gif-grid').innerHTML=gifChoices(ev.target.value);});
// Search input is inside a composer: Enter must not accidentally submit it.
document.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&ev.target.matches('[data-gif-search]'))ev.preventDefault()});
