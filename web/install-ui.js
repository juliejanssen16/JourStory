/* Optional home-screen shortcut. No offline member-data cache or tracking. */
let installPrompt=null,installedThisVisit=false;
function mobileDevice(nav=navigator){return !!nav.userAgentData?.mobile||/Android|iPhone|iPad|iPod|IEMobile|Mobile/i.test(nav.userAgent||'')||(/Mac/i.test(nav.platform||'')&&Number(nav.maxTouchPoints)>1);}
function isInstalled(){return installedThisVisit||navigator.standalone===true||window.matchMedia('(display-mode: standalone)').matches||window.matchMedia('(display-mode: fullscreen)').matches;}
function updateInstallButtons(){const show=mobileDevice()&&!isInstalled();for(const b of document.querySelectorAll('[data-install-app]'))b.hidden=!show;}
function installHelp(){const apple=/iPhone|iPad|iPod/i.test(navigator.userAgent||'')||(/Mac/i.test(navigator.platform||'')&&Number(navigator.maxTouchPoints)>1);return '<p>Put JourStory on your home screen for easy access. This is a shortcut to the website, not a separate paid app. It requires an internet connection and the same sign-in.</p>'+(apple?'<ol class="install-steps"><li>Open this website in Safari.</li><li>Tap the browser’s Share button (sometimes inside the page menu).</li><li>Choose <strong>Add to Home Screen</strong>.</li><li>Turn on <strong>Open as Web App</strong> if offered, then tap <strong>Add</strong>.</li></ol><p class="fineprint">If Add to Home Screen is missing, scroll down and choose Edit Actions, or use Safari.</p>':'<ol class="install-steps"><li>Open JourStory in Chrome or your mobile browser.</li><li>Open the browser’s ⋮ menu.</li><li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li><li>Confirm on your device.</li></ol><p class="fineprint">Some in-app browsers do not support this. Open jourstory.nl in your phone’s browser instead.</p>')+'<button type="button" class="primary" data-action="close">Got it</button>'}
window.addEventListener('beforeinstallprompt',event=>{if(!mobileDevice()||isInstalled())return;event.preventDefault();installPrompt=event;updateInstallButtons();});
function markJourStoryInstalled(){if(installedThisVisit)return;installedThisVisit=true;installPrompt=null;updateInstallButtons();toast('JourStory added to your home screen.');}
window.addEventListener('appinstalled',markJourStoryInstalled);
window.addEventListener('pageshow',updateInstallButtons);
async function requestJourStoryInstall(){if(!mobileDevice()||isInstalled())return;
 if(typeof navigator.install==='function'){try{await navigator.install();markJourStoryInstalled();return;}catch(error){if(error?.name==='AbortError')return;dialog('Add JourStory to your home screen',installHelp());return;}}
 if(installPrompt){const prompt=installPrompt;installPrompt=null;try{await prompt.prompt();const choice=await prompt.userChoice;if(choice.outcome==='accepted'){markJourStoryInstalled();return}return;}catch{/* Fall back to the device-specific instructions. */}}
 dialog('Add JourStory to your home screen',installHelp());
}
document.addEventListener('click',ev=>{const b=ev.target.closest('[data-install-app]');if(!b)return;ev.preventDefault();void requestJourStoryInstall();});
updateInstallButtons();
