import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const calls=[],handlers={};const worker={location:{origin:'https://jourstory.test'},addEventListener:(name,fn)=>handlers[name]=fn,registration:{showNotification:async(...a)=>calls.push(a)},navigator:{},clients:{matchAll:async()=>[],openWindow:async url=>calls.push(url),claim:async()=>{}},skipWaiting:async()=>{}};
vm.runInNewContext(fs.readFileSync('web/push-worker.js','utf8'),{self:worker,URL});
let pending;const fire=async(data)=>{handlers.push({data:{json:()=>data},waitUntil:p=>{pending=p}});await pending};
for(const [kind,label] of [['message','New private message.'],['post','New post from a profile you follow.'],['story','New story from a profile you follow.']]){
 await fire({kind,route:'activity',body:'SECRET BODY',handle:'PRIVATE NAME'});assert.match(calls.at(-1)[1].body,new RegExp(label));assert.doesNotMatch(JSON.stringify(calls.at(-1)),/SECRET BODY|PRIVATE NAME/);
}
await fire({kind:'<private>',route:'https://bad.test'});assert.equal(calls.at(-1)[1].body,'You have a new update. Open JourStory to catch up.');assert.equal(calls.at(-1)[1].data.route,'activity');
let popup=null,created=0,routes=[];
function el(tag){return {tag,id:'',dataset:{},children:[],textContent:'',setAttribute(){},append(...nodes){this.children.push(...nodes)},remove(){if(this===popup)popup=null}}}
const document={hidden:false,querySelector(selector){return selector==='#push-in-app-popup'?popup:null},addEventListener(){},createElement:el,body:{appendChild(v){popup=v;created++}}};
const context={document,state:{me:{id:'b'},view:'home'},window:{},setTimeout:()=>123,clearTimeout(){},e:v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x])),go:(...a)=>routes.push(a),storyViewer:async(...a)=>routes.push(['story',...a])};
vm.createContext(context);vm.runInContext(fs.readFileSync('web/push-ui.js','utf8'),context);
assert.equal(context.profileBellMarkup({id:'c'},{available:false}),'');assert.match(context.profileBellMarkup({id:'bad<id>'},{available:true,enabled:false}),/data-id="bad&lt;id&gt;".*aria-pressed="false"/);assert.match(context.profileBellMarkup({id:'c'},{available:true,enabled:true}),/aria-pressed="true"/);
const event=(id,kind,extra={})=>({id,kind,actor:'a',handle:'bell_a',...extra});
const old=event('old','message');
context.pushPopupSnapshotUpdate({enabled:true,items:[old]});assert.equal(created,0,'No initial backlog popup');
context.pushPopupSnapshotUpdate({enabled:true,items:[event('new','post',{post:'p1'}),old]});assert.equal(created,1);
assert.match(popup.children[1].textContent,/@bell_a shared a new post/);
context.pushPopupSnapshotUpdate({enabled:true,items:[event('new','post',{post:'p1'}),old]});assert.equal(created,1,'dedup repeated refresh');
await context.pushPopupOpen();assert.deepEqual(routes.at(-1),['post','p1']);assert.equal(popup,null);
context.pushPopupSnapshotUpdate({enabled:true,items:[event('s','story',{story:'s1'}),event('new','post',{post:'p1'})]});await context.pushPopupOpen();assert.deepEqual(routes.at(-1),['story','s1']);
context.pushPopupSnapshotUpdate({enabled:true,items:[event('m','message'),event('n','reply')]});assert.match(popup.children[1].textContent,/\+ 1 more new update/);context.pushPopupSnapshotUpdate({enabled:true,items:[]});assert.equal(popup,null,'Unavailable event removed on refresh');
context.document.hidden=true;context.pushPopupSnapshotUpdate({enabled:true,items:[event('invisible','post')]});assert.equal(popup,null);
context.document.hidden=false;context.pushPopupSnapshotUpdate({enabled:false,items:[event('disabled','post')]});assert.equal(popup,null);
context.pushPopupSnapshotUpdate({enabled:true,items:[event('disabled','post')]});assert.equal(popup,null,'Re-enabling does not replay old snapshot');
context.state.me.id='another';context.pushPopupSnapshotUpdate({enabled:true,items:[event('another-old','post')]});assert.equal(popup,null,'Account switch discards previous popup and backlog');
console.log('Verified category-only worker labels, generic fallback, profile bell UI, safe popup baseline/dedup/burst, direct content navigation, background/disable/revocation.');
