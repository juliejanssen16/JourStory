// Only the selected image is requested by the authenticated private-media loader.
function carouselPhotoMarkup(p){
 if(!p.has_image)return '';
 if(!Array.isArray(p.photos)||p.photos.length<2)return '<img loading="lazy" class="post-photo" data-action="photo-open" data-id="'+e(p.id)+'" tabindex="0" role="button" aria-label="Open photo: '+e(p.alt)+'" data-private-media="/media/'+e(p.id)+'" alt="'+e(p.alt)+'">';
 return carouselMarkup(p,'post',1);
}
function carouselMarkup(p,kind='post',position=1){
 const photos=p.photos.slice(0,5),pos=Math.max(1,Math.min(photos.length,position)),expanded=kind!=='post';
 const label=kind==='report'?'Reported photos':'Photo carousel';
 return '<section class="post-carousel'+(expanded?' carousel-expanded':'')+'" data-carousel-kind="'+e(kind)+'" data-carousel-id="'+e(p.id)+'" data-carousel-count="'+photos.length+'" data-carousel-position="'+pos+'" role="group" aria-roledescription="carousel" aria-label="'+label+'">'+carouselSlide(p,kind,pos)+'</section>';
}
function carouselSlide(p,kind,pos){
 const pics=p.photos.slice(0,5),item=pics[pos-1],photoPath='/media/'+(kind==='report'?'carousel-report':'carousel')+'/'+Number(item.position)+'/'+encodeURIComponent(p.id);
 const alt=item.alt||('Photo '+pos),title='Photo '+pos+' of '+pics.length;
 return '<div class="carousel-viewport" tabindex="0" aria-label="'+e(title+'; use Left and Right arrow keys')+'">'+
 '<img class="post-photo carousel-image" loading="lazy" data-private-media="'+e(photoPath)+'" alt="'+e(alt)+'" '+(kind==='post'?'data-carousel-open="" tabindex="0" role="button" aria-label="'+e('Open '+title+': '+alt)+'"':'')+'>'+
 '<span class="carousel-counter" aria-live="polite">'+e(title)+'</span></div>'+
 '<div class="carousel-navigation"><button class="secondary carousel-arrow" type="button" data-carousel-step="-1" aria-label="Previous photo" '+(pos===1?'disabled':'')+'>‹</button>'+
 '<div class="carousel-dots" aria-label="Choose a photo">'+pics.map((_,i)=>'<button type="button" class="carousel-dot'+(i+1===pos?' active':'')+'" data-carousel-target="'+(i+1)+'" aria-label="Photo '+(i+1)+'" '+(i+1===pos?'aria-current="true"':'')+'></button>').join('')+'</div>'+
 '<button class="secondary carousel-arrow" type="button" data-carousel-step="1" aria-label="Next photo" '+(pos===pics.length?'disabled':'')+'>›</button></div>'+
 '<p class="carousel-alt">'+e(alt)+'</p>';
}
function carouselData(node){
 const id=node.dataset.carouselId,kind=node.dataset.carouselKind,count=Number(node.dataset.carouselCount);
 if(kind==='report')return {id,photos:Array.from({length:Math.min(count,5)},(_,i)=>({position:i+1,alt:'Reported photo '+(i+1)}))};
 return postById(id);
}
function carouselMove(node,desired,focus=null){
 const p=carouselData(node);if(!p?.photos?.length)return;
 const pos=Math.max(1,Math.min(p.photos.length,desired));
 if(pos===Number(node.dataset.carouselPosition))return;
 node.dataset.carouselPosition=String(pos);node.innerHTML=carouselSlide(p,node.dataset.carouselKind,pos);
 if(focus){
  const next=focus==='viewport'?node.querySelector('.carousel-viewport'):node.querySelector('[data-carousel-target="'+pos+'"]');
  next?.focus();
 }
}
function carouselReviewMarkup(r){
 const count=Number(r.reported_photo_count);
 return count>0&&count<=5?'<button class="secondary" type="button" data-carousel-review="'+e(r.id)+'" data-carousel-count="'+count+'">Review '+count+' reported '+(count===1?'photo':'photos')+'</button>':'';
}
const carouselTouches=new WeakMap(),carouselSuppressedClicks=new WeakMap();
document.addEventListener('pointerdown',ev=>{
 const box=ev.target.closest?.('.carousel-viewport');if(!box||ev.pointerType==='mouse')return;
 carouselTouches.set(box,{x:ev.clientX,y:ev.clientY,id:ev.pointerId});
});
document.addEventListener('pointerup',ev=>{
 const box=ev.target.closest?.('.carousel-viewport'),start=box&&carouselTouches.get(box);if(!start||start.id!==ev.pointerId)return;carouselTouches.delete(box);
 const dx=ev.clientX-start.x,dy=ev.clientY-start.y;if(Math.abs(dx)<45||Math.abs(dx)<Math.abs(dy)*1.3)return;
 const node=box.closest('[data-carousel-kind]');carouselSuppressedClicks.set(node,Date.now());
 carouselMove(node,Number(node.dataset.carouselPosition)+(dx<0?1:-1));
});
document.addEventListener('pointercancel',ev=>{const box=ev.target.closest?.('.carousel-viewport');if(box)carouselTouches.delete(box)});
document.addEventListener('click',ev=>{
 const button=ev.target.closest?.('[data-carousel-review],[data-carousel-step],[data-carousel-target],[data-carousel-open]');
 if(!button)return;ev.preventDefault();
 if(button.hasAttribute('data-carousel-review')){
  if(!state.admin)return;
  const count=Number(button.dataset.carouselCount);if(!Number.isInteger(count)||count<1||count>5)return;
  const p={id:button.dataset.carouselReview,photos:Array.from({length:count},(_,i)=>({position:i+1,alt:'Reported photo '+(i+1)}))};
  dialog('Reported photos',carouselMarkup(p,'report')+'<p class="fineprint">Only the owner can review photos attached to this report. If the post is removed, its photos are unavailable.</p>');
  return;
 }
 const node=button.closest('[data-carousel-kind]');if(!node)return;
 if(button.hasAttribute('data-carousel-open')){
  if(Date.now()-(carouselSuppressedClicks.get(node)||0)<350)return;
  const p=carouselData(node);if(p)dialog('Photos',carouselMarkup(p,'expanded',Number(node.dataset.carouselPosition)));return;
 }
 if(button.disabled)return;
 const desired=button.hasAttribute('data-carousel-target')?Number(button.dataset.carouselTarget):Number(node.dataset.carouselPosition)+Number(button.dataset.carouselStep);
 carouselMove(node,desired,'dot');
});
document.addEventListener('keydown',ev=>{
 const node=ev.target.closest?.('[data-carousel-kind]');if(!node)return;
 if(ev.key==='Enter'||ev.key===' '){if(ev.target.hasAttribute?.('data-carousel-open')){ev.preventDefault();ev.target.click()}return}
 if(!['ArrowLeft','ArrowRight','Home','End'].includes(ev.key))return;
 ev.preventDefault();const pos=Number(node.dataset.carouselPosition),count=Number(node.dataset.carouselCount);
 carouselMove(node,ev.key==='Home'?1:ev.key==='End'?count:pos+(ev.key==='ArrowRight'?1:-1),'viewport');
});
