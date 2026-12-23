/* Coalesce only concurrent reads of the same authenticated private media path.
   Never cache resolved media for later renders, later routes or other accounts. */
export function createPrivateMediaLoader({getMedia,document,URL,AbortController}){
 const active=new Map(),pending=new Map();
 function discard(job){if(pending.get(job.path)===job)pending.delete(job.path);job.abort.abort();if(job.url){URL.revokeObjectURL(job.url);job.url=null}}
 function detach(img,job){active.delete(img);job.images.delete(img);if(!job.images.size)discard(job)}
 function fail(img,job){
  if(active.get(img)!==job||!img.isConnected)return;
  detach(img,job);
  if(img.classList.contains('avatar-photo')||img.classList.contains('profile-banner-photo'))img.remove();
  else{const p=document.createElement('p');p.className='error-text';p.textContent='Photo unavailable.';img.replaceWith(p)}
 }
 function attach(img){
  const path=img.dataset.privateMedia;
  let job=pending.get(path);
  if(!job){
   job={path,abort:new AbortController(),images:new Set(),url:null};
   pending.set(path,job);
   getMedia(path,job.abort.signal).then(blob=>{
    if(pending.get(path)===job)pending.delete(path);
    for(const n of [...job.images])if(!n.isConnected||active.get(n)!==job||n.dataset.privateMedia!==path)detach(n,job);
    if(!job.images.size)return;
    job.url=URL.createObjectURL(blob);
    for(const n of job.images)n.src=job.url;
   }).catch(()=>{if(pending.get(path)===job)pending.delete(path);for(const n of [...job.images])fail(n,job)});
  }
  job.images.add(img);active.set(img,job);
 }
 function refresh(){
  for(const [img,job] of active)if(!img.isConnected||img.dataset.privateMedia!==job.path)detach(img,job);
  for(const img of document.querySelectorAll('img[data-private-media]'))if(!active.has(img))attach(img);
 }
 function clear(){
  const jobs=new Set(active.values());
  for(const img of active.keys())img.removeAttribute('src');
  active.clear();pending.clear();
  for(const job of jobs){job.images.clear();discard(job)}
 }
 return {refresh,clear};
}
