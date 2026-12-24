/* A minimal, versioned choice record; no identity, analytics, ads or cross-site tracking. */
const COOKIE_CHOICE_KEY='jourstory-storage-choice-v1';
const COMFORT_KEY='jourstory-comfort';
const COOKIE_CHOICE_TTL=180*86400000;
let cookieChoice=null,cookieLang='en',cookiePersisted=false,cookieReturnFocus=null;
const COOKIE_COPY={
 en:{heading:'Your privacy comes first',intro:'Choose what JourStory may remember on this device. Both choices let you use every feature.',essential:'Essential storage',essentialCopy:'JourStory uses essential Supabase sign-in and session storage. During email verification your email may be retained in the current tab and a non-identifying reminder on this device for up to 24 hours; no password or email code is stored by this reminder. JourStory honors your privacy choice for 180 days so we do not keep asking. Your chosen app theme is remembered as a requested appearance setting, independently of optional storage.',optional:'Optional comfort settings',optionalCopy:'Allow us to remember your preference for low-stimulation mode. No advertising or analytics trackers are included in JourStory.',current:'Current choice',none:'Not chosen (optional storage is off)',necessary:'Essential only',comfort:'Allow comfort settings',reject:'Use essential only',accept:'Allow comfort settings',details:'Change your choice any time using Cookie choices in Settings or the footer. Keep me signed in is a separate, optional choice at sign-in; sign out to clear it.',temporary:'Your browser could not save the choice. It applies for this visit only.',saved:'Your privacy choice is saved on this device.',cleared:'Optional comfort saving is off.'},
 nl:{heading:'Jouw privacy staat voorop',intro:'Kies wat JourStory op dit apparaat mag onthouden. Alle functies blijven bij beide keuzes beschikbaar.',essential:'Noodzakelijke opslag',essentialCopy:'JourStory gebruikt noodzakelijke aanmeld- en sessieopslag van Supabase. Tijdens e-mailverificatie kan je e-mailadres in het huidige tabblad en een niet-identificerende herinnering op dit apparaat maximaal 24 uur worden bewaard; deze herinnering bewaart geen wachtwoord of e-mailcode. JourStory respecteert jouw privacykeuze 180 dagen zodat we het niet steeds opnieuw vragen. Je gekozen weergavethema wordt als gevraagde instelling onthouden, los van optionele opslag.',optional:'Optionele comfortinstellingen',optionalCopy:'Sta toe dat JourStory je voorkeur voor de prikkelarme modus onthoudt. JourStory bevat geen reclame- of analysetrackers.',current:'Huidige keuze',none:'Nog niet gekozen (optionele opslag staat uit)',necessary:'Alleen noodzakelijk',comfort:'Comfortinstellingen toestaan',reject:'Alleen noodzakelijk',accept:'Comfortinstellingen toestaan',details:'Wijzig je keuze op elk moment via Cookiekeuzes in Instellingen of de voettekst. Aangemeld blijven is een aparte, optionele keuze bij het inloggen; log uit om deze te wissen.',temporary:'Je browser kon de keuze niet opslaan. Deze geldt alleen voor dit bezoek.',saved:'Je privacykeuze is op dit apparaat opgeslagen.',cleared:'Optionele comfortopslag staat uit.'}
};
function readCookieChoice(){
 try{
  const c=JSON.parse(localStorage.getItem(COOKIE_CHOICE_KEY)||'null');
  if(c&&['necessary','comfort'].includes(c.choice)&&Number.isFinite(c.at)&&c.at<=Date.now()&&Date.now()-c.at<COOKIE_CHOICE_TTL)return c.choice;
  if(c!==null)localStorage.removeItem(COOKIE_CHOICE_KEY);
 }catch{}
 return null;
}
function clearOptionalStorage(){try{localStorage.removeItem(COMFORT_KEY);localStorage.removeItem('jourstory-comfort-consent')}catch{}}
function saveComfortPreference(){
 if(cookieChoice!=='comfort'||!cookiePersisted)return;
 try{localStorage.setItem(COMFORT_KEY,document.body.classList.contains('comfort')?'1':'0')}catch{}
}
function chooseCookieStorage(choice){
 if(!['necessary','comfort'].includes(choice))return false;
 cookieChoice=choice;cookiePersisted=false;
 if(choice==='necessary')clearOptionalStorage();
 try{localStorage.removeItem(COOKIE_CHOICE_KEY);localStorage.setItem(COOKIE_CHOICE_KEY,JSON.stringify({choice,at:Date.now()}));cookiePersisted=true}catch{clearOptionalStorage()}
 if(choice==='comfort'&&cookiePersisted)saveComfortPreference();
 updateCookieLabels();
 return cookiePersisted;
}
function currentCookieLabel(){return cookieChoice==='comfort'?'Comfort saving allowed':cookieChoice==='necessary'?'Essential only':'Optional saving off (no choice yet)'}
function updateCookieLabels(){document.querySelectorAll?.('[data-cookie-status]').forEach(n=>{n.textContent=currentCookieLabel()})}
function cookieStatus(){
 const c=COOKIE_COPY[cookieLang];return c[cookieChoice||'none']+(cookieChoice&&!cookiePersisted?' · '+c.temporary:'');
}
function renderCookieDialog(){
 const c=COOKIE_COPY[cookieLang],d=document.querySelector('#cookie-dialog');
 d.lang=cookieLang;
 d.querySelector('.cookie-dialog-inner').innerHTML='<div class="cookie-kicker"><span class="cookie-icon" aria-hidden="true">♡</span><span>JOURSTORY · PRIVACY</span><div class="cookie-languages"><button type="button" class="text-button" data-cookie-lang="en" aria-pressed="'+(cookieLang==='en')+'">EN</button><button type="button" class="text-button" data-cookie-lang="nl" aria-pressed="'+(cookieLang==='nl')+'">NL</button></div></div><h2 id="cookie-title">'+c.heading+'</h2><p id="cookie-description">'+c.intro+'</p><div class="cookie-option"><div class="cookie-option-label"><strong>'+c.essential+'</strong><span class="cookie-pill">'+(cookieLang==='nl'?'Altijd actief':'Always active')+'</span></div><p>'+c.essentialCopy+'</p></div><div class="cookie-option"><div class="cookie-option-label"><strong>'+c.optional+'</strong><span class="cookie-pill optional">'+(cookieLang==='nl'?'Jouw keuze':'Your choice')+'</span></div><p>'+c.optionalCopy+'</p></div><p class="cookie-current" aria-live="polite">'+c.current+': <strong>'+cookieStatus()+'</strong></p><div class="cookie-actions"><button type="button" class="secondary" data-cookie-choice="necessary" autofocus>'+c.reject+'</button><button type="button" class="secondary" data-cookie-choice="comfort">'+c.accept+'</button></div><p class="cookie-details">'+c.details+'</p>';
}
function storageDialog(){
 const d=document.querySelector('#cookie-dialog');if(!d.open){cookieReturnFocus=document.activeElement;renderCookieDialog();d.showModal()}
}
function closeCookieDialog(){
 const d=document.querySelector('#cookie-dialog');if(d.open)d.close();
 if(cookieReturnFocus?.isConnected&&cookieReturnFocus!==document.body)cookieReturnFocus.focus();
}
function initCookieStorage(){
 cookieChoice=readCookieChoice();cookiePersisted=!!cookieChoice;
 if(cookieChoice==='comfort'){
  try{localStorage.removeItem('jourstory-comfort-consent');if(localStorage.getItem(COMFORT_KEY)==='1')document.body.classList.add('comfort')}catch{}
 }else clearOptionalStorage();
 if(typeof themeInit==='function')themeInit();
 if(!cookieChoice)storageDialog();
}
document.addEventListener('click',ev=>{
 const b=ev.target.closest('[data-cookie-choice],[data-cookie-lang]');if(!b)return;
 ev.preventDefault();ev.stopImmediatePropagation();
 if(b.dataset.cookieLang){cookieLang=b.dataset.cookieLang==='nl'?'nl':'en';renderCookieDialog();document.querySelector('[data-cookie-lang="'+cookieLang+'"]')?.focus();return}
 chooseCookieStorage(b.dataset.cookieChoice);
 const c=COOKIE_COPY[cookieLang];closeCookieDialog();toast(cookiePersisted?(cookieChoice==='comfort'?c.saved:c.cleared):c.temporary);
});
document.querySelector('#cookie-dialog').addEventListener('cancel',ev=>{ev.preventDefault();closeCookieDialog()});
