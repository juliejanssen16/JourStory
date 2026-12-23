/* A notification-only service worker: no fetch interception, offline caching,
   background authentication, analytics, or access to private posts/messages. */
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const safeRoute=v=>['messages','activity','connections'].includes(v)?v:'activity';
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let data={};try{data=event.data?.json()||{}}catch{}
  const route=safeRoute(data.route),badge=Number.isInteger(data.badge)?Math.max(0,Math.min(999,data.badge)):0;
  // Even malformed payloads can never expose arbitrary text or navigate off-site.
  await self.registration.showNotification('JourStory',{
   body:data.test===true?'Your device notifications are working.':'You have a new update. Open JourStory to catch up.',
   icon:'/app-icon-192.png',badge:'/app-icon-192.png',tag:'jourstory-update',data:{route},renotify:false
  });
  try{if(badge&&self.navigator.setAppBadge)await self.navigator.setAppBadge(badge);else if(!badge&&self.navigator.clearAppBadge)await self.navigator.clearAppBadge()}catch{}
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of windows)client.postMessage({type:'jourstory-push-refresh'});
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
