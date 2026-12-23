// Fixed server-controlled boolean only; no user-supplied SVG, class, title or label.
function verifiedBadge(p){
 if(p?.verified!==true)return '';
 return '<span class="verified-badge" role="img" aria-label="Verified by JourStory owner" title="Verified by JourStory owner"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="verified-seal" d="M12 1.5l2.8 2.2 3.55-.05 1.2 3.35 2.9 2.1-1 3.4 1 3.4-2.9 2.1-1.2 3.35-3.55-.05L12 23l-2.8-2.2-3.55.05-1.2-3.35-2.9-2.1 1-3.4-1-3.4 2.9-2.1 1.2-3.35 3.55.05z"/><path class="verified-check" d="m7.2 12.2 3.1 3.1 6.7-7"/></svg></span>';
}
function verifiedModerationEntry(){return '<section class="panel settings-panel"><h2>Verification badges</h2><p>Manage the blue JourStory badge. The verified owner account has its badge automatically; other badges are granted or revoked manually.</p><button class="secondary" type="button" data-verified-action="open">Manage verification badges</button></section>'}
function verifiedRoster(data){
 return '<p>Badges show that the JourStory owner marked an account for recognition on this platform. They do not prove legal identity, professional credentials, endorsement or verification by another platform.</p><div class="verified-admin-list">'+(data.people||[]).map(p=>'<div class="settings-item"><span><strong>'+e(p.display_name)+verifiedBadge(p)+'</strong><br><small>@'+e(p.handle)+'</small>'+(p.owner?'<small class="fineprint"> · Automatic owner</small>':p.granted?'<small class="fineprint"> · Granted'+(p.verified?'':' (hidden while unavailable)')+'</small>':!p.eligible?'<small class="fineprint"> · Unavailable</small>':'')+'</span>'+(p.owner?'<span class="fineprint">Automatic</span>':p.granted||p.eligible?'<button class="secondary" type="button" data-verified-action="change" data-id="'+e(p.id)+'" data-active="'+String(!p.granted)+'">'+(p.granted?'Revoke badge':'Grant badge')+'</button>':'')+'</div>').join('')+'</div><details class="verified-log"><summary>Private change log · last 90 days</summary>'+((data.log||[]).length?'<ul>'+data.log.map(l=>'<li>'+e(l.action==='grant'?'Granted':'Revoked')+' @'+e(l.target_handle)+' by @'+e(l.actor_handle)+' · '+e(new Date(Number(l.created)).toLocaleString())+'</li>').join('')+'</ul>':'<p class="fineprint">No manual changes yet.</p>')+'</details><div class="dialog-actions"><button class="secondary" type="button" data-action="close">Done</button></div>';
}
async function verifiedOpen(){if(!state.admin)return;const d=await api('/moderation/verification');if(!state.admin)return;dialog('Verification badges',verifiedRoster(d))}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-verified-action]');if(!b)return;
 ev.preventDefault();ev.stopImmediatePropagation();
 if(!state.admin)return;
 try{
  if(b.dataset.verifiedAction==='open'){b.disabled=true;await verifiedOpen();return}
  if(b.dataset.verifiedAction!=='change')return;
  const active=b.dataset.active==='true';
  if(!confirm(active?'Grant this member the blue JourStory verification badge? It does not certify identity or credentials.':'Revoke this member’s JourStory verification badge?'))return;
  b.disabled=true;await api('/moderation/verification','POST',{profileId:b.dataset.id,active,confirmed:true});toast(active?'Verification badge granted.':'Verification badge revoked.');await verifiedOpen();
 }catch(error){toast(error.message||'Could not update verification.')}finally{b.disabled=false}
});
