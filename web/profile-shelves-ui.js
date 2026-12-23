const shelfKinds=[
 {id:'songs',icon:'♫',name:'Favourite songs',hint:'Song title',detail:'Artist'},
 {id:'games',icon:'🎮',name:'Favourite games',hint:'Game title',detail:'Why you enjoy it'},
 {id:'books',icon:'📚',name:'Favourite books',hint:'Book title',detail:'Author'},
 {id:'quotes',icon:'❝',name:'Favourite quotes',hint:'A short quote',detail:'Attribution'},
 {id:'interests',icon:'✿',name:'Interests',hint:'Something you love',detail:'A little detail'}
];
let shelfDraft=[],shelfDraftOwner=null;
function shelvesMarkup(data,own,privateProfile){
 if(privateProfile&&!own)return '';
 const items=Array.isArray(data.shelves)?data.shelves:[];
 const cards=shelfKinds.map(k=>{
  const list=items.filter(x=>x.category===k.id);
  if(!list.length)return '';
  return '<article class="shelf-card"><h3><span aria-hidden="true">'+k.icon+'</span> '+k.name+'</h3><ol>'+list.map(x=>'<li><strong>'+e(x.title)+'</strong>'+(x.detail?'<small>'+e(x.detail)+'</small>':'')+'</li>').join('')+'</ol></article>';
 }).join('');
 if(!own&&!cards)return '';
 return '<section class="panel profile-shelves-panel" aria-label="Profile shelves"><div class="shelf-heading"><div><h2>Profile shelves</h2><p class="fineprint">A little collection of things '+(own?'you':'they')+' love.</p></div>'+(own?'<button type="button" class="secondary" data-shelf-action="open">Edit shelves</button>':'<button type="button" class="secondary" data-action="report-profile" data-id="'+e(data.profile.id)+'">Report profile</button>')+'</div>'+(cards?'<div class="shelf-grid">'+cards+'</div>':'<p class="shelf-empty">Your shelves are empty. Add your favourite things whenever you like.</p>')+(own?'<p class="fineprint shelf-note">Only your approved followers can see your shelves, never Discover or the protected teen area.</p>':'')+'</section>';
}
function shelfCleanDraft(form){
 if(!form)return;
 form.querySelectorAll('[data-shelf-row]').forEach(row=>{
  const i=Number(row.dataset.shelfRow),item=shelfDraft[i];
  if(item){item.title=row.querySelector('[data-shelf-title]').value;item.detail=row.querySelector('[data-shelf-detail]').value;}
 });
}
function shelfEditorMarkup(reviewed=false){
 return '<form id="profile-shelves-form"><p>Decorate your profile with up to five entries in each category. Every category is optional. Only your approved followers can see the finished shelves; people may copy what they see. Use plain text, no private or sensitive details, contact information, links or identifiable children.</p><div class="shelf-editor">'+shelfKinds.map(k=>{
  const list=shelfDraft.map((x,i)=>({x,i})).filter(({x})=>x.category===k.id);
  return '<fieldset class="shelf-edit-category"><legend>'+k.icon+' '+k.name+'</legend>'+list.map(({x,i},order)=>'<div class="shelf-edit-row" data-shelf-row="'+i+'"><div class="field"><label for="shelf-title-'+i+'">'+k.hint+' '+(order+1)+'</label><input id="shelf-title-'+i+'" data-shelf-title value="'+e(x.title)+'" maxlength="120" required></div><div class="field"><label for="shelf-detail-'+i+'">'+k.detail+' (optional)</label><input id="shelf-detail-'+i+'" data-shelf-detail value="'+e(x.detail||'')+'" maxlength="80"></div><div class="shelf-edit-actions"><button type="button" class="secondary" data-shelf-action="up" data-index="'+i+'"'+(order===0?' disabled':'')+' aria-label="Move '+k.name+' entry '+(order+1)+' up">↑</button><button type="button" class="secondary" data-shelf-action="down" data-index="'+i+'"'+(order===list.length-1?' disabled':'')+' aria-label="Move '+k.name+' entry '+(order+1)+' down">↓</button><button type="button" class="secondary" data-shelf-action="remove" data-index="'+i+'" aria-label="Remove '+k.name+' entry '+(order+1)+'">Remove</button></div></div>').join('')+(list.length===0?'<p class="fineprint">Nothing here yet.</p>':'')+'<button type="button" class="secondary" data-shelf-action="add" data-category="'+k.id+'"'+(list.length>=5?' disabled':'')+'>＋ Add entry ('+list.length+'/5)</button></fieldset>';
 }).join('')+'</div><label class="legal-check"><input name="privacyReviewed" type="checkbox" required'+(reviewed?' checked':'')+'> I checked that this contains no sensitive information, contact details, sexual content or identifiable children, and I have permission to share any identifiable adult or quote.</label><p class="error-text" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" data-action="close">Cancel</button><button type="submit" class="primary">Save shelves</button></div></form>';
}
function shelfEditorRender(reviewed=false){dialog('Edit profile shelves',shelfEditorMarkup(reviewed));}
async function shelfEditorOpen(){
 const owner=state.me?.id;if(!owner||state.protectedEnrollment)return;
 const data=await api('/profile-shelves');
 if(owner!==state.me?.id||state.protectedEnrollment)return;
 shelfDraftOwner=owner;shelfDraft=(data.items||[]).map(x=>({category:x.category,title:x.title,detail:x.detail||''}));
 shelfEditorRender();
}
function shelfEditorChange(action,button){
 const form=document.querySelector('#profile-shelves-form');
 if(!form||state.me?.id!==shelfDraftOwner)return;
 shelfCleanDraft(form);const reviewed=form.querySelector('[name="privacyReviewed"]').checked;
 let focus=-1;
 if(action==='add'){
  const category=button.dataset.category;
  if(!shelfKinds.some(k=>k.id===category)||shelfDraft.filter(x=>x.category===category).length>=5)return;
  shelfDraft.push({category,title:'',detail:''});focus=shelfDraft.length-1;
 }else{
  const i=Number(button.dataset.index);if(!Number.isInteger(i)||i<0||i>=shelfDraft.length)return;
  if(action==='remove'){shelfDraft.splice(i,1);}
  else if(action==='up'||action==='down'){
   const same=shelfDraft.map((x,j)=>({x,j})).filter(({x})=>x.category===shelfDraft[i].category).map(({j})=>j),j=same[same.indexOf(i)+(action==='up'?-1:1)];
   if(j===undefined)return;[shelfDraft[i],shelfDraft[j]]=[shelfDraft[j],shelfDraft[i]];focus=j;
  }else return;
 }
 shelfEditorRender(action==='add'?false:reviewed);
 if(focus>=0)document.querySelector('#shelf-title-'+focus)?.focus();
}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-shelf-action]');
 if(!b)return;ev.preventDefault();ev.stopImmediatePropagation();
 if(!state.me||state.protectedEnrollment||b.disabled)return;
 try{if(b.dataset.shelfAction==='open'){b.disabled=true;await shelfEditorOpen();}else shelfEditorChange(b.dataset.shelfAction,b);}
 catch(error){toast(error.message||'Could not open your shelves.');}finally{b.disabled=false;}
});
document.addEventListener('submit',async ev=>{
 const f=ev.target;if(f.id!=='profile-shelves-form')return;
 ev.preventDefault();ev.stopImmediatePropagation();
 if(state.me?.id!==shelfDraftOwner||state.protectedEnrollment||!f.reportValidity())return;
 const b=f.querySelector('button[type="submit"]');if(b.disabled)return;b.disabled=true;
 try{
  shelfCleanDraft(f);const items=shelfDraft.map(({category,title,detail})=>({category,title:title.trim(),detail:detail.trim()}));
  await api('/profile-shelves','POST',{items,privacyReviewed:f.querySelector('[name="privacyReviewed"]').checked});
  if(state.me?.id!==shelfDraftOwner)return;
  shelfDraft=[];shelfDraftOwner=null;dismiss();toast('Your profile shelves are saved.');await loadView({quiet:true});
 }catch(error){f.querySelector('.error-text').textContent=error.message||'Could not save your shelves.';}finally{b.disabled=false;}
});

// Do not retain unsaved private drafts after the dialog is dismissed.
document.querySelector?.('#dialog')?.addEventListener('close',()=>{shelfDraft=[];shelfDraftOwner=null});
document.addEventListener('input',ev=>{const f=ev.target.closest?.('#profile-shelves-form');if(f&&ev.target.matches('[data-shelf-title],[data-shelf-detail]'))f.querySelector('[name="privacyReviewed"]').checked=false;});
