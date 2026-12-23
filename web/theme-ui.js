/* Local appearance choices; no account sync or tracking. */
const THEME_KEY='jourstory-theme-v1';
const THEME_CHOICES=Object.freeze([
 ['pink','Pink','The original rosy look'],
 ['white','White','Clean and neutral'],
 ['dark','Dark','Soft charcoal and rose'],
 ['lavender','Lavender','Gentle violet'],
 ['mint','Mint','Fresh sage green'],
 ['peach','Peach','Warm apricot'],
 ['blue','Blue','Calm sky blue']
]);
let activeTheme='pink',themeInitialized=false,themeExplicit=false;
function validTheme(theme){return THEME_CHOICES.some(x=>x[0]===theme)}
function themeApply(theme){
 if(!validTheme(theme))theme='pink';
 activeTheme=theme;
 document.documentElement.dataset.theme=theme;
 const meta=document.querySelector('meta[name="theme-color"]');
 if(meta)meta.content=({pink:'#fcf8fa',white:'#f7f8fa',dark:'#201d25',lavender:'#f8f6fc',mint:'#f3f9f6',peach:'#fcf8f4',blue:'#f3f7fc'})[theme];
 document.querySelectorAll('[data-theme-choice]').forEach(n=>{n.checked=n.value===theme});
}
function themeInit(){
 if(themeInitialized)return;
 themeInitialized=true;
 if(cookieChoice==='comfort'&&cookiePersisted){
  try{const saved=localStorage.getItem(THEME_KEY);if(validTheme(saved)){themeExplicit=true;themeApply(saved);return}}catch{}
 }
 themeApply('pink');
}
function themeSave(){
 if(!themeExplicit||cookieChoice!=='comfort'||!cookiePersisted)return;
 try{localStorage.setItem(THEME_KEY,activeTheme)}catch{}
}
function themeChoose(theme){if(!validTheme(theme))return;themeExplicit=true;themeApply(theme);themeSave()}
function themeSettingRow(){
 return '<section class="panel settings-panel theme-settings"><fieldset><legend>App appearance</legend><p>Choose your JourStory colours. This does not change your profile banner or the colours others choose.</p><div class="theme-options">'+THEME_CHOICES.map(([id,label,desc])=>'<label class="theme-choice" data-theme-preview="'+id+'"><input type="radio" name="app-theme" data-theme-choice value="'+id+'"'+(id===activeTheme?' checked':'')+'><span class="theme-swatch" aria-hidden="true"><i></i><i></i></span><span class="theme-label"><strong>'+label+'</strong><small>'+desc+'</small></span></label>').join('')+'</div><p class="fineprint">Themes apply immediately. With optional comfort storage enabled, your choice stays on this device. Otherwise it lasts for this visit only. <button type="button" class="text-button" data-legal-action="storage">Cookie choices</button></p></fieldset></section>';
}
document.addEventListener('change',ev=>{
 const input=ev.target.closest('input[data-theme-choice]');
 if(input&&input.checked)themeChoose(input.value);
});
