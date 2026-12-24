/* A notification-only service worker: no fetch interception, offline caching,
   background account authentication, analytics, or access to private posts/messages. */
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const notificationTypes={'message':'New private message.','group-message':'New group message.','post':'New post from a profile you follow.','story':'New story from a profile you follow.','like':'New post like.','story-like':'New story like.','reaction':'New reaction.','comment':'New comment.','reply':'New reply.','follow-request':'New follow request.','follow-approved':'Follow request approved.','edit-review':'A post you interacted with was edited.','teen-renewal':'An owner verification renewal is due soon.'};
const mediaDescriptions={gif:'a GIF',sticker:'a sticker','animated-sticker':'an animated sticker',emoji:'a custom emoji'};
const validReactionEmoji=value=>['❤️','👍','🥰','😊','😂','😮','😢'].includes(value);
function interactionPreview(data){
 if(!data.preview||typeof data.preview.handle!=='string'||!(/^[a-z0-9_]{3,24}$/.test(data.preview.handle))||!validReactionEmoji(data.reactionEmoji))return null;
 const target={'dm-reaction':'your message','group-reaction':'your group message','comment-reaction':'your comment'}[data.kind];
 return target?'@'+data.preview.handle+' reacted '+data.reactionEmoji+' to '+target+'.':null;
}
function privateMessagePreview(data){
 if(!['message','group-message'].includes(data.kind)||!data.preview||typeof data.preview.handle!=='string'||!(/^[a-z0-9_]{3,24}$/.test(data.preview.handle))||typeof data.preview.text!=='string')return null;
 const cleaned=data.preview.text.replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/(?:[a-z][a-z0-9+.-]*:\/\/|www\.|mailto:|data:|blob:|file:|javascript:|\/media\/)[^\s]+/gi,'[link hidden]').replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+/gi,'[contact hidden]').replace(/\b(?:[a-z0-9-]+\.)+[a-z]{2,63}(?:[/?#][^\s]*)?/gi,'[link hidden]').replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:[/?#][^\s]*)?/g,'[link hidden]').replace(/\b(?:avatars|banners|posts|stories|reels|art|scrapbooks)\/[a-z0-9_-]+/gi,'[media hidden]').replace(/\b(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-z0-9_-]{24,})\b/gi,'[hidden]').replace(/\s+/g,' ').trim();
 const points=Array.from(cleaned),text=points.length>100?points.slice(0,99).join('')+'…':cleaned;
 const media=typeof data.mediaKind==='string'&&Object.hasOwn(mediaDescriptions,data.mediaKind)?mediaDescriptions[data.mediaKind]:null;
 if(media)return '@'+data.preview.handle+(data.kind==='group-message'?' · Group: ':' ')+'sent '+media+(text?' · '+text:'.');
 return '@'+data.preview.handle+(data.kind==='group-message'?' · Group message: ':': ')+(text||'New message');
}
// Acknowledgement starts only inside an actual push event. No auth session,
// notification text or token is persisted or provided to window clients.
async function acknowledgeDmPush(data){
 const token=data?.deliveryReceipt;if(data?.test===true||typeof token!=='string'||token.length>1200||!(/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{40,1180}$/).test(token))return;
 try{await fetch('https://oljwatbakozqjhrjkjii.supabase.co/functions/v1/jourstory/api/push/dm-delivered',{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',headers:{'content-type':'application/json','x-jourstory':'1'},body:JSON.stringify({receipt:token}),...(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function'?{signal:AbortSignal.timeout(6000)}:{})})}catch{/* No fabricated receipt; the next foreground message sync can acknowledge. */}
}
const safeRoute=v=>['messages','activity','connections','moderation'].includes(v)?v:'activity';
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let data={};try{data=event.data?.json()||{}}catch{}
  const route=safeRoute(data.route),badge=Number.isInteger(data.badge)?Math.max(0,Math.min(999,data.badge)):0;
  // Even malformed payloads can never expose arbitrary text or navigate off-site.
  const test=data.test===true;let displayed=false;const delivery=acknowledgeDmPush(data);
  try{await self.registration.showNotification('JourStory',{
   body:data.test===true?'Your device notifications are working.':interactionPreview(data)||privateMessagePreview(data)|| (typeof data.kind==='string'&&Object.hasOwn(notificationTypes,data.kind)?notificationTypes[data.kind]+' Open JourStory to catch up.':'You have a new update. Open JourStory to catch up.'),
   icon:'/app-icon-192.png',badge:'/app-icon-192.png',tag:test?'jourstory-device-test':data.kind==='teen-renewal'?'jourstory-owner-renewal':'jourstory-update',data:{route},renotify:test||route==='messages'||data.kind==='teen-renewal'
  });displayed=true}catch{/* Browser or OS can reject presentation; notify open page for self-test diagnostics. */}
  try{if(badge&&self.navigator.setAppBadge)await self.navigator.setAppBadge(badge);else if(!badge&&self.navigator.clearAppBadge)await self.navigator.clearAppBadge()}catch{}
  await delivery;
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of windows){client.postMessage({type:'jourstory-push-refresh'});if(test)client.postMessage({type:'jourstory-push-test-result',displayed});}
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const route=safeRoute(event.notification.data?.route),url=new URL('/#'+route,self.location.origin).href;
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const existing=windows.find(c=>new URL(c.url).origin===self.location.origin);
  if(existing){await existing.focus();existing.postMessage({type:'jourstory-push-open',route});return}
  await self.clients.openWindow(url);
 })());
});
