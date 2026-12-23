/* Private event planning. Render only within the dedicated World → JourPlans view. */
let plansData=null,plansSelected=null,plansDetail=null,plansOwner=null,plansLoadToken=0,plansTicker=null;
const planCurrent=(seq,actor)=>state.view==='plans'&&state.seq===seq&&state.me?.id===actor;
const planZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
const planTime=(stamp,zone)=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:zone}).format(new Date(stamp));
function planCountdown(starts){const minutes=Math.ceil((starts-Date.now())/60000);if(minutes<=0)return 'Event date passed';const days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60),mins=minutes%60;return 'In '+(days?days+'d ':'')+(hours?hours+'h ':'')+mins+'m'}
function plansTick(){if(plansTicker)clearInterval(plansTicker);plansTicker=setInterval(()=>{if(state.view!=='plans'){clearInterval(plansTicker);plansTicker=null;return}for(const el of main.querySelectorAll('[data-plan-countdown]'))el.textContent=planCountdown(Number(el.dataset.planCountdown))},30000)}
function planLocalInput(stamp){const d=new Date(stamp),pad=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())}
function plansHeader(){return head('🗓️ JourPlans','Make little plans with your mutual friends.','<button class="secondary" data-view="world">Back to Our little world</button>')}
function plansListMarkup(data){
 return '<section class="panel plans-list"><div class="plans-top"><h2>My plans & invitations</h2><button class="primary" data-action="plan-create">＋ New plan</button><button class="secondary" data-action="plan-refresh">Refresh</button></div><p class="fineprint">Private, named invitees only. No emails or external invitations. Choose a response to each plan.</p>'+(data.plans.length?data.plans.map(j=>'<button class="plans-item" type="button" data-action="plan-open" data-id="'+e(j.id)+'"><strong>'+e(j.title)+'</strong><span>'+e(planTime(j.starts,planZone())+' · '+(j.cancelled?'Cancelled':planCountdown(j.starts)))+'</span><small>'+e(j.creator===state.me.id?'Hosting':j.rsvp==='pending'?'Invitation · respond':j.rsvp)+'</small></button>').join(''):'<p>No plans yet. Make something to look forward to! ♡</p>')+'</section>';
}
function planDetailsMarkup(d){
 const j=d.plan,host=j.creator===state.me.id,discussion=!j.cancelled&&['yes','maybe'].includes(j.rsvp),upcoming=j.starts>Date.now();
 const button=(act,txt,cls='secondary',extra='')=>'<button type="button" class="'+cls+'" data-action="plan-'+act+'" data-id="'+e(j.id)+'" data-revision="'+j.revision+'" '+extra+'>'+txt+'</button>';
 return '<section class="panel plan-detail"><div class="plans-top"><h2>'+e(j.title)+'</h2>'+button('back','Back to plans')+button('open','Refresh')+'</div><p class="plan-date"><strong>'+e(planTime(j.starts,planZone()))+'</strong> <small>Your local time ('+e(planZone())+')</small></p>'+(j.timezone!==planZone()?'<p class="fineprint">'+e(planTime(j.starts,j.timezone)+' · '+j.timezone)+'</p>':'')+'<p class="plan-countdown"'+(j.cancelled?'':' data-plan-countdown="'+e(j.starts)+'"')+'>'+e(j.cancelled?'Cancelled':planCountdown(j.starts))+'</p>'+(j.notes?'<p class="plan-notes">'+e(j.notes)+'</p>':'')+'<h3>Invited people</h3><ul class="group-roster">'+d.members.map(m=>'<li><span><strong>'+e(m.display_name)+'</strong> <small>@'+e(m.handle)+'</small></span><small>'+e(m.id===j.creator?'Host':m.rsvp)+'</small></li>').join('')+'</ul>'+
 (!host&&!j.cancelled&&upcoming?'<h3>Will you join?</h3><p class="fineprint">Your RSVP is shared with the invitees. Yes and Maybe let you read and send messages in this private discussion. No removes your discussion messages.</p><div class="plan-rsvp">'+['yes','maybe','no'].map(v=>button('rsvp',v[0].toUpperCase()+v.slice(1),j.rsvp===v?'primary':'secondary','data-rsvp="'+v+'" aria-pressed="'+(j.rsvp===v)+'"')).join('')+'</div>':'')+
 '<div class="dialog-actions">'+(host&&!j.cancelled&&upcoming?button('edit','Edit plan'):'')+(host&&!j.cancelled?button('cancel','Cancel event','danger-button'):'')+(!host?button('leave','Leave plan','danger-button'):'')+(!host&&!j.cancelled?button('report','Report invitation'):'')+'</div>'+
 (discussion?'<div class="plan-discussion"><h3>Private discussion</h3><p class="fineprint">Only Yes and Maybe participants can see messages. Plans and messages expire 30 days after the event. Refresh to see new messages.</p><div class="plan-thread">'+d.messages.map(m=>'<article><small>@'+e(m.handle)+' · '+e(new Date(m.created).toLocaleString())+'</small><p>'+e(m.body)+'</p>'+(m.author===state.me.id?button('message-delete','Delete','text-button','data-message="'+e(m.id)+'"'):button('message-report','Report','text-button','data-message="'+e(m.id)+'"'))+'</article>').join('')+'</div><form id="plan-message-form" data-id="'+e(j.id)+'" data-revision="'+j.revision+'"><label class="field">Message<textarea name="text" maxlength="700" required rows="3"></textarea></label>'+privacySharingCheck()+'<p class="error-text" role="alert"></p><button class="primary" type="submit">Send message</button></form></div>':(!j.cancelled?'<p class="fineprint">Discussion is visible only after you RSVP Yes or Maybe.</p>':''))+'</section>';
}
async function plansView(seq=state.seq){
 const actor=state.me?.id,token=++plansLoadToken,current=()=>planCurrent(seq,actor)&&token===plansLoadToken;if(plansOwner!==actor){plansOwner=actor;plansSelected=null;plansDetail=null;plansData=null}
 try{
  const data=await api('/plans');if(!current())return;
  plansData=data;
  if(plansSelected){
   if(data.plans.some(j=>j.id===plansSelected)){const detail=await api('/plans/'+plansSelected);if(!current())return;plansDetail=detail;main.innerHTML=plansHeader()+planDetailsMarkup(detail);plansTick();return}
   plansSelected=null;plansDetail=null;
  }
  main.innerHTML=plansHeader()+plansListMarkup(data);
 }catch(error){if(current()){plansSelected=null;plansDetail=null;plansData=null;main.innerHTML=plansHeader()+'<section class="panel"><p>'+e(error.message)+'</p><button class="secondary" data-action="plan-refresh">Try again</button></section>'}}
}
function planEditor(edit=false){
 const j=edit?plansDetail?.plan:null;if(edit&&!j)return;
 const peers=plansData?.peers||[];if(!edit&&peers.length<1)return toast('You need at least one mutual follower with private messaging enabled.');
 dialog(edit?'Edit plan':'New private plan','<form id="plan-editor-form" data-id="'+e(j?.id||'')+'" data-revision="'+(j?.revision||0)+'"><label class="field">Title<input name="title" maxlength="100" required value="'+e(j?.title||'')+'" placeholder="Coffee & a chat"></label><label class="field">Date and time (your local timezone: '+e(planZone())+')<input name="starts" type="datetime-local" value="'+e(j?planLocalInput(j.starts):'')+'" required></label><label class="field">Optional notes<textarea name="notes" maxlength="600" rows="3" placeholder="Keep it general, no home addresses or private details.">'+e(j?.notes||'')+'</textarea></label>'+(!edit?'<fieldset class="group-picker"><legend>Invite 1–7 mutual followers</legend>'+peers.map(p=>'<label class="legal-check"><input type="checkbox" name="member" value="'+e(p.id)+'"> '+e(p.display_name)+' (@'+e(p.handle)+')</label>').join('')+'</fieldset><p class="fineprint">Each invitee sees the roster. Only you need to mutually follow all of them. No blocked pair may join.</p>':'<p class="notice-box">Any change resets everyone else’s RSVP and removes all existing discussion messages. Friends must review the new version.</p>')+'<label class="legal-check"><input type="checkbox" name="reviewed" required> I reviewed the date, invitees and discussion rules. A revoked connection deletes the plan for all members.</label>'+privacySharingCheck()+'<p class="error-text" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" data-action="close">Cancel</button><button type="submit" class="primary">'+(edit?'Save and request new RSVPs':'Create private invitations')+'</button></div></form>');
}
async function plansAction(a,b){
 if(state.view!=='plans')return;
 const id=b.dataset.id,revision=Number(b.dataset.revision);
 if(a==='plan-create')return planEditor();
 if(a==='plan-edit')return planEditor(true);
 if(a==='plan-back'){plansSelected=null;plansDetail=null;return plansView()}
 if(a==='plan-open'){plansSelected=id;return plansView()}
 if(a==='plan-refresh')return plansView();
 if(a==='plan-report')return report('plan',id);
 if(a==='plan-message-report')return report('plan-message',b.dataset.message);
 const route='/plans/'+id+'/';
 b.disabled=true;
 try{
  if(a==='plan-rsvp'){if(!confirm('Set RSVP to '+b.dataset.rsvp+'? '+(b.dataset.rsvp==='no'?'Your messages will be removed.':'You can join the private discussion.')))return;await api(route+'rsvp','POST',{revision,rsvp:b.dataset.rsvp,reviewed:true})}
  else if(a==='plan-cancel'){if(!confirm('Cancel this event and remove the discussion for everyone?'))return;await api(route+'cancel','POST',{revision,confirm:true})}
  else if(a==='plan-leave'){if(!confirm('Leave this event and remove your discussion messages?'))return;await api(route+'leave','POST',{revision});plansSelected=null;plansDetail=null}
  else if(a==='plan-message-delete'){if(!confirm('Delete this message for everyone?'))return;await api(route+'message','POST',{revision,message:b.dataset.message})}
  await plansView();
 }finally{if(b.isConnected)b.disabled=false}
}
async function plansSubmit(f){
 const d=new FormData(f),seq=state.seq,actor=state.me?.id;
 if(f.id==='plan-editor-form'){
  const starts=new Date(String(d.get('starts'))).getTime();if(!Number.isFinite(starts)||planLocalInput(starts)!==d.get('starts'))throw Error('Choose a valid local date and time.');
  const payload={title:d.get('title'),notes:d.get('notes'),starts,timezone:planZone(),reviewed:d.has('reviewed'),privacyReviewed:reviewedSharing(f),members:d.getAll('member'),revision:Number(f.dataset.revision)};
  const result=await api(f.dataset.id?'/plans/'+f.dataset.id+'/edit':'/plans','POST',payload);
  if(!planCurrent(seq,actor))return;plansSelected=f.dataset.id||result.id;dismiss();await plansView();toast('Plan saved.');
 }else{
  await api('/plans/'+f.dataset.id+'/send','POST',{revision:Number(f.dataset.revision),text:d.get('text'),privacyReviewed:reviewedSharing(f)});
  if(planCurrent(seq,actor))await plansView();
 }
}
