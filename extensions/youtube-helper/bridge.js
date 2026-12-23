'use strict';
// This isolated script runs only on JourStory. Never accepts video IDs from the
// page, reads no account data; it only redeems this tab's one-time extension handoff.
let claiming=false;
window.addEventListener('message',async event=>{
 if(event.source!==window||event.origin!==location.origin||!['jourstory-quick-request','jourstory-quick-discard'].includes(event.data?.type)||location.origin!=='https://jourstory.nl'||claiming)return;
 claiming=true;
 try{
  const result=await chrome.runtime.sendMessage({type:'jourstory-quick-claim'});
  if(event.data.type==='jourstory-quick-request'&&result&&/^[A-Za-z0-9_-]{11}$/.test(result.videoId||'')){
   window.postMessage({type:'jourstory-quick-result',videoId:result.videoId,title:typeof result.title==='string'?result.title.slice(0,100):''},location.origin);
  }
 }catch{}finally{claiming=false}
});
