/* Explicitly requested appearance setting: durable on this device and on the
   signed-in member's account. Independent of optional low-stimulation storage. */
const THEME_KEY='jourstory-theme-v1';
const THEME_PENDING_KEY='jourstory-theme-pending-v1';
const THEME_CHOICES=Object.freeze([
 ['pink','Pink','The original rosy look'],
 ['white','White','Clean and neutral'],
 ['dark','Dark','Soft charcoal and rose'],
 ['lavender','Lavender','Gentle violet'],
 ['mint','Mint','Fresh sage green'],
 ['peach','Peach','Warm apricot'],
 ['blue','Blue','Calm sky blue']
]);
let activeTheme='pink',themeInitialized=false,themePending=null,themeWriteTail=Promise.resolve(),themeQueued=null;
function validTheme(theme){return THEME_CHOICES.some(x=>x[0]===theme)}
function themeApply(theme){
 if(!validTheme(theme))theme='pink';
 activeTheme=theme;
 document.documentElement.dataset.theme=theme;
 const meta=document.querySelector('meta[name="theme-color"]');
 if(meta)meta.content=({pink:'#fcf8fa',white:'#f7f8fa',dark:'#201d25',lavender:'#f8f6fc',mint:'#f3f9f6',peach:'#fcf8f4',blue:'#f3f7fc'})[theme];
 document.querySelectorAll('[data-theme-choice]').forEach(n=>{n.checked=n.value===theme});
}
function themeSave(theme=activeTheme){
 try{localStorage.setItem(THEME_KEY,theme);return true}catch{return false}
}
function themeInit(){
 if(themeInitialized)return;
 themeInitialized=true;
 try{
  const saved=localStorage.getItem(THEME_KEY);
  if(validTheme(saved))themeApply(saved);else themeApply('pink');
 }catch{themeApply('pink')}
 try{
  const pending=JSON.parse(localStorage.getItem(THEME_PENDING_KEY)||'null');
  if(pending&&typeof pending.profileId==='string'&&validTheme(pending.theme))themePending=pending;
  else if(pending!==null)localStorage.removeItem(THEME_PENDING_KEY);
 }catch{try{localStorage.removeItem(THEME_PENDING_KEY)}catch{}}
}
function themeClearPending(profileId){
 if(!themePending||!profileId||themePending.profileId!==profileId)return;
 themePending=null;
 try{localStorage.removeItem(THEME_PENDING_KEY)}catch{}
}
function themeQueueAccountWrite(record){
 // All requests run in order, and obsolete clicks are skipped before sending.
 // An unconfirmed write survives a reload and is retried only for its owner.
 if(themeQueued===record)return themeWriteTail;
 themeQueued=record;
 themeWriteTail=themeWriteTail.catch(()=>{}).then(async()=>{
  if(themePending!==record||state.me?.id!==record.profileId)return;
  try{
   const result=await api('/preferences/theme','POST',{theme:record.theme,profileId:record.profileId});
   if(result.theme!==record.theme)throw Error('Preference not confirmed');
   if(themePending===record&&state.me?.id===record.profileId){
    state.me.app_theme=record.theme;themeClearPending(record.profileId);
   }
  }catch{
   if(themePending===record&&state.me?.id===record.profileId&&typeof toast==='function')toast('Theme applied. Account sync was unavailable; JourStory will retry next time.');
  }
 }).finally(()=>{if(themeQueued===record)themeQueued=null});
 return themeWriteTail;
}
function themeAccountLoaded(profile){
 // Device setting is the guest/default fallback. A member's chosen account
 // setting takes priority once signed in, except their own unfinished write.
 if(!profile?.id)return;
 if(themePending&&themePending.profileId===profile.id){
  themeApply(themePending.theme);themeSave();themeQueueAccountWrite(themePending);return;
 }
 if(themePending&&themePending.profileId!==profile.id)themeClearPending(themePending.profileId);
 if(validTheme(profile.app_theme)){themeApply(profile.app_theme);themeSave()}
}
function themeChoose(theme){
 if(!validTheme(theme))return;
 themeApply(theme);const stored=themeSave();
 const profile=typeof state!=='undefined'?state.me:null;
 if(profile?.id){
  const record={profileId:profile.id,theme};themePending=record;
  try{localStorage.setItem(THEME_PENDING_KEY,JSON.stringify(record))}catch{}
  return themeQueueAccountWrite(record);
 }
 if(!stored&&typeof toast==='function')toast('Theme applied. Your browser blocked saving it; it may reset when you refresh.');
}
async function themeBeforeSignOut(){
 const id=typeof state!=='undefined'?state.me?.id:null;
 if(themePending?.profileId===id){
  await Promise.race([themeWriteTail,new Promise(resolve=>setTimeout(resolve,900))]);
  themeClearPending(id);
 }
}
function themeSettingRow(){
 return '<section class="panel settings-panel theme-settings"><fieldset><legend>App appearance</legend><p>Choose your JourStory colours. This does not change your profile banner or the colours others choose.</p><div class="theme-options">'+THEME_CHOICES.map(([id,label,desc])=>'<label class="theme-choice" data-theme-preview="'+id+'"><input type="radio" name="app-theme" data-theme-choice value="'+id+'"'+(id===activeTheme?' checked':'')+'><span class="theme-swatch" aria-hidden="true"><i></i><i></i></span><span class="theme-label"><strong>'+label+'</strong><small>'+desc+'</small></span></label>').join('')+'</div><p class="fineprint">Your theme applies immediately and stays until you change it. It is saved on this device and, when signed in, your account. Cookie choices only control optional low-stimulation saving. <button type="button" class="text-button" data-legal-action="storage">Cookie choices</button></p></fieldset></section>';
}
document.addEventListener('change',ev=>{
 const input=ev.target.closest('input[data-theme-choice]');
 if(input&&input.checked)themeChoose(input.value);
});
