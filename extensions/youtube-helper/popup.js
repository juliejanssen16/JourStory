'use strict';
// Browser tab URL metadata only, by a toolbar click. No YouTube content script,
// no history/cookie permission, no background observation and no direct network API.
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
let selected=null,selectedTitle="";
(async()=>{try{const [tab]=await chrome.tabs.query({active:true,currentWindow:true});selected=videoId(tab?.url);
 if(!selected){status.textContent='Open a YouTube video first, then click this helper.';return}
 selectedTitle=String(tab?.title||'').replace(/\s*[-–—]\s*YouTube\s*$/i,'').trim().slice(0,100);if(selectedTitle==='YouTube')selectedTitle='';
 status.textContent=selectedTitle?'Ready to share: '+selectedTitle:'Video ready. Click Share to choose this public video.';share.disabled=false;
}catch{status.textContent='Could not read the selected tab.'}})();
share.addEventListener('click',async()=>{if(!selected)return;share.disabled=true;try{const result=await chrome.runtime.sendMessage({type:'jourstory-quick-start',videoId:selected,title:selectedTitle});if(!result?.ok)throw Error('Could not start share');window.close()}catch{status.textContent='Could not open JourStory. Please try again.';share.disabled=false}});
