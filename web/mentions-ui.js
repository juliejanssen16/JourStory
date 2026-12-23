/* Mention suggestions are requested only for the current text field and audience. */
let mentionPicker=null,mentionTimer=null,mentionRequest=0;
function mentionMarkup(text,mentions=[]){
 const map=new Map(mentions.map(m=>[String(m.handle).toLowerCase(),m.id]));
 return e(text).replace(/(^|[^a-z0-9_@.])@([a-z0-9_]{3,24})(?![a-z0-9_])/gi,(full,before,handle)=>{
  const id=map.get(handle.toLowerCase());return id?before+'<button type="button" class="mention-link text-button" data-person="'+e(id)+'">@'+e(handle)+'</button>':full;
 });
}
function mentionContext(input){
 const f=input?.closest?.('form');if(!f||!input.matches('textarea,input[name="note"]'))return null;
 if(f.id==='dm-group-send-form')return{scope:'group',ref:f.dataset.id};
 if(f.matches('.comment-form'))return{scope:'comment',ref:f.dataset.comment};
 if(f.id==='mention-repost-form')return{scope:'repost',ref:f.dataset.id};
 if(f.id==='edit-post-form')return{scope:'edit',ref:f.dataset.id};
 if(f.id==='reel-upload-form'&&input.name==='text')return{scope:'post',audience:'followers'};
 if(f.id==='post-form'&&input.id==='draft'){
  const circle=state.audience==='circle'?state.audienceCircles?.find(c=>c.id===state.audienceCircle):null;
  const recipients=circle?.members?.map(m=>m.id)||[...(state.audienceRecipients||[])];
  return{scope:'post',audience:state.audience==='circle'?'selected':state.audience,recipients:recipients.join(',')};
 }
 return null;
}
function mentionToken(input){
 const end=input.selectionStart??input.value.length,part=input.value.slice(0,end),m=part.match(/(^|[^a-z0-9_@.])@([a-z0-9_]{0,24})$/i);
 return m?{start:end-m[2].length-1,end,query:m[2].toLowerCase()}:null;
}
function mentionClose(){clearTimeout(mentionTimer);mentionRequest++;if(mentionPicker){mentionPicker.popup.remove();mentionPicker.input.removeAttribute('aria-controls');mentionPicker.input.removeAttribute('aria-expanded');mentionPicker.input.removeAttribute('aria-activedescendant')}mentionPicker=null}
function mentionFocus(i){if(!mentionPicker)return;const buttons=[...mentionPicker.popup.querySelectorAll('button[data-mention-handle]')];if(!buttons.length)return;mentionPicker.index=(i+buttons.length)%buttons.length;buttons.forEach((b,j)=>b.setAttribute('aria-selected',String(j===mentionPicker.index)));mentionPicker.input.setAttribute('aria-activedescendant',buttons[mentionPicker.index].id)}
function mentionChoose(handle){
 if(!mentionPicker)return;const input=mentionPicker.input,token=mentionToken(input);if(!token)return mentionClose();
 const trailing=input.value.slice(token.end).match(/^[a-z0-9_]+/i)?.[0].length||0;
 input.setRangeText('@'+handle+' ',token.start,token.end+trailing,'end');mentionClose();input.focus();input.dispatchEvent(new Event('input',{bubbles:true}));
}
function mentionShow(input,people,token){
 mentionClose();const pop=document.createElement('div');pop.className='mention-picker';pop.id='mention-suggestions';pop.setAttribute('role','listbox');pop.setAttribute('aria-label','People you can tag');
 pop.innerHTML=people.length?people.map((p,i)=>'<button type="button" role="option" aria-selected="false" id="mention-option-'+i+'" data-mention-handle="'+e(p.handle)+'"><strong>@'+e(p.handle)+'</strong><small>'+e(p.display_name)+'</small></button>').join(''):'<p class="fineprint" role="status">No eligible people found.</p>';
 input.insertAdjacentElement('afterend',pop);input.setAttribute('aria-controls',pop.id);input.setAttribute('aria-expanded','true');mentionPicker={input,popup:pop,index:-1,token};
 pop.addEventListener('pointerdown',ev=>{if(ev.target.closest('button'))ev.preventDefault()});
 pop.addEventListener('click',ev=>{const b=ev.target.closest('[data-mention-handle]');if(b){ev.preventDefault();ev.stopPropagation();mentionChoose(b.dataset.mentionHandle)}});
}
function mentionQuery(input,immediate=false){
 const context=mentionContext(input),token=mentionToken(input);if(!context||!token){mentionClose();return}
 mentionClose();const request=++mentionRequest,actor=state.me?.id;const fetch=async()=>{
  try{const params=new URLSearchParams({...context,q:token.query});const data=await api('/mentions?'+params);const current=mentionToken(input);
   if(request!==mentionRequest||state.me?.id!==actor||!input.isConnected||document.activeElement!==input||current?.query!==token.query||current?.start!==token.start)return;
   mentionShow(input,data.people||[],token);
  }catch{if(request===mentionRequest)mentionClose()}
 };
 if(immediate)fetch();else mentionTimer=setTimeout(fetch,180);
}
function mentionAddButton(input){
 if(!mentionContext(input)||input.dataset.mentionReady)return;input.dataset.mentionReady='1';
 const button=document.createElement('button');button.type='button';button.className='text-button mention-assist';button.textContent='@ Tag someone';button.setAttribute('aria-label','Tag someone in this text');
 input.insertAdjacentElement('afterend',button);button.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();input.focus();const p=input.selectionStart??input.value.length,space=p&&!/\s/.test(input.value[p-1])?' ':'';input.setRangeText(space+'@',p,p,'end');input.dispatchEvent(new Event('input',{bubbles:true}));mentionQuery(input,true)});
}
// MutationObserver only decorates new matching text fields; it does not fetch or poll.
function mentionDecorate(root){if(root.matches?.('textarea,input[name="note"]'))mentionAddButton(root);root.querySelectorAll?.('textarea,input[name="note"]').forEach(mentionAddButton)}
if(typeof document!=='undefined'){
 document.addEventListener('focusin',ev=>{if(mentionContext(ev.target)){mentionAddButton(ev.target);mentionQuery(ev.target)}else if(mentionPicker&&!mentionPicker.popup.contains(ev.target))mentionClose()});
 document.addEventListener('input',ev=>{if(mentionContext(ev.target))mentionQuery(ev.target)});
 document.addEventListener('keydown',ev=>{
  if(!mentionPicker||ev.target!==mentionPicker.input)return;
  if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){ev.preventDefault();mentionFocus(mentionPicker.index<0?(ev.key==='ArrowDown'?0:-1):mentionPicker.index+(ev.key==='ArrowDown'?1:-1))}
  if(ev.key==='Enter'&&mentionPicker.index>=0){ev.preventDefault();ev.stopPropagation();const b=mentionPicker.popup.querySelectorAll('button[data-mention-handle]')[mentionPicker.index];if(b)mentionChoose(b.dataset.mentionHandle)}
  if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();mentionClose()}
 });
 document.addEventListener('pointerdown',ev=>{if(mentionPicker&&!mentionPicker.popup.contains(ev.target)&&ev.target!==mentionPicker.input&&!ev.target.matches('.mention-assist'))mentionClose()});
 if(typeof MutationObserver!=='undefined')document.addEventListener('DOMContentLoaded',()=>{mentionDecorate(document);new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1)mentionDecorate(n)}).observe(document.body,{childList:true,subtree:true})});
}
function mentionRepostDialog(b){
 reelStop();dialog('Repost with optional tags','<form id="mention-repost-form" data-id="'+e(b.dataset.id)+'" data-revision="'+e(b.dataset.revision||1)+'"><p>Only your approved followers who can already view this original clip can see the repost or be tagged. Tags never broaden its audience.</p><label class="field">Optional tags (up to five @handles)<textarea name="note" rows="2" maxlength="250" placeholder="@friend"></textarea></label><p class="fineprint">Only eligible tags are linked or receive an activity alert.</p><label class="legal-check"><input name="reviewed" type="checkbox" required> I reviewed who can see this repost.</label><p class="error-text" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" data-action="close">Cancel</button><button type="submit" class="primary">Repost</button></div></form>');
}
async function mentionRepostSubmit(f){const d=new FormData(f);if(!d.has('reviewed'))throw Error('Review the repost audience.');await api('/reels/'+f.dataset.id+'/repost','POST',{active:true,reviewed:true,revision:Number(f.dataset.revision||1),note:d.get('note')||''});mentionClose();dismiss();toast('Reposted!');await loadView({quiet:true})}
async function mentionGroupOpen(gid,mid){go('messages');dmGroupId=gid;await loadView({quiet:true});const node=document.getElementById('group-message-'+mid);node?.scrollIntoView({block:'center',behavior:'smooth'});node?.focus({preventScroll:true})}
