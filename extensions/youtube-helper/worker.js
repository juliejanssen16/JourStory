'use strict';
// Single explicit popup action creates an expiring handoff bound to a new tab.
// No browsing listeners, YouTube host access, remote calls, or account data.
const origin='https://jourstory.nl',valid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id);
const key=id=>'quick:'+id;
const title=v=>typeof v==='string'?v.slice(0,100):'';
function isJourStory(url){try{return new URL(url).origin===origin}catch{return false}}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(sender.id!==chrome.runtime.id)return false;
 if(message?.type==='jourstory-quick-start'&&sender.url===chrome.runtime.getURL('popup.html')&&valid(message.videoId)){
  (async()=>{try{
   const tab=await chrome.tabs.create({url:origin+'/#settings',active:false});
   if(!Number.isInteger(tab.id))throw Error('No tab');
   await chrome.storage.session.set({[key(tab.id)]:{videoId:message.videoId,title:title(message.title),expires:Date.now()+90000}});
   await chrome.tabs.update(tab.id,{active:true});respond({ok:true});
  }catch{respond({ok:false})}})();return true;
 }
 if(message?.type==='jourstory-quick-claim'&&sender.frameId===0&&Number.isInteger(sender.tab?.id)&&isJourStory(sender.url)){
  (async()=>{try{
   const k=key(sender.tab.id),v=(await chrome.storage.session.get(k))[k];
   if(v)await chrome.storage.session.remove(k);
   respond(v&&v.expires>Date.now()&&valid(v.videoId)?{videoId:v.videoId,title:title(v.title)}:null);
  }catch{respond(null)}})();return true;
 }
 return false;
});
chrome.tabs.onRemoved.addListener(id=>{void chrome.storage.session.remove(key(id)).catch(()=>{})});
