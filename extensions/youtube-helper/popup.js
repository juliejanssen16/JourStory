'use strict';
// Browser tab URL metadata only, by a toolbar click. No YouTube content script,
// no history/cookie permission, no background worker and no direct network API.
function videoId(raw){
 try{const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
 const host=u.hostname.toLowerCase();let id=null;
 if(host==='youtu.be')id=u.pathname.slice(1);
 else if(['youtube.com','www.youtube.com','m.youtube.com'].includes(host)){
  if(u.pathname==='/watch')id=u.searchParams.get('v');
  else id=u.pathname.match(/^\/(?:shorts|live)\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
 }
 return /^[A-Za-z0-9_-]{11}$/.test(id||'')?id:null;
 }catch{return null}
}
const status=document.querySelector('#status'),share=document.querySelector('#share');
let selected=null;
(async()=>{try{const [tab]=await chrome.tabs.query({active:true,currentWindow:true});selected=videoId(tab?.url);
 if(!selected){status.textContent='Open a YouTube video first, then click this helper.';return}
 status.textContent='Video ready. Nothing is shared until you confirm inside JourStory.';share.disabled=false;
}catch{status.textContent='Could not read the selected tab.'}})();
share.addEventListener('click',async()=>{if(!selected)return;share.disabled=true;try{await chrome.tabs.create({url:'https://jourstory.nl/#youtube-share='+selected});window.close()}catch{status.textContent='Could not open JourStory. Please try again.';share.disabled=false}});
