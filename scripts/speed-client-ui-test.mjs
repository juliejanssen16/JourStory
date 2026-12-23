import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync('web/client.js','utf8').replace(/\ninit\(\);\s*$/,'');
const elements=new Map(),listeners={};
function element(){let html='',count=0;return {get innerHTML(){return html},set innerHTML(x){html=x;count++},get count(){return count},open:false,querySelector(){return null},querySelectorAll(){return[]},classList:{toggle(){},add(){},remove(){}},setAttribute(){},removeAttribute(){}}}
for(const k of ['#main','#dialog','#dialog-content','#navigation','#mobile-nav','#left-profile','#right'])elements.set(k,element());
let desktop=false,calls=[],rightPaints=0,feedPaints=0,apiHandler=async()=>({}),loadPaints=0,badgeResult=true;
const context={document:{querySelector:s=>elements.get(s)||null,querySelectorAll:()=>[],addEventListener:(k,fn)=>(listeners[k]??=[]).push(fn),hidden:false},window:{matchMedia:()=>({get matches(){return desktop},addEventListener(){}})},location:{hash:''},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},JSAuth:{clearMedia(){},recovering:()=>false,ready:async()=>{calls.push('/config')}},console};
vm.createContext(context);vm.runInContext(source,context);const run=code=>vm.runInContext(code,context);
run("state.me={id:'member',display_name:'Member',handle:'member',color:'rose'};state.termsRequired=false");
context.api=async(path,...args)=>{calls.push(path);return apiHandler(path,...args)};
context.right=()=>{rightPaints++};
await context.refreshRight();assert.equal(calls.length,0,'Hidden mobile sidebar must not query Discover');
desktop=true;apiHandler=async()=>({people:[]});await context.refreshRight();assert.deepEqual(calls,['/explore?sidebar=1']);assert.equal(rightPaints,1);
let resolveRight;apiHandler=()=>new Promise(r=>resolveRight=r);const old=context.refreshRight();run("state.me={id:'other',display_name:'Other',handle:'other'}");resolveRight({people:[]});await old;assert.equal(rightPaints,1,'Late former-account sidebar response must not render');
context.nav();const nav=elements.get('#navigation'),profile=elements.get('#left-profile');const navWrites=nav.count,profileWrites=profile.count;context.nav();assert.equal(nav.count,navWrites);assert.equal(profile.count,profileWrites);
run("state.unread=2");context.nav();assert.equal(profile.count,profileWrites,'Activity badge update should not re-download unchanged profile avatar');
run("state.me={...state.me}");context.nav();assert.equal(profile.count,profileWrites+1,'Changed profile object should refresh avatar even when same media path');
context.reelStop=()=>{};context.statusStop=()=>{};context.feedLiveStop=()=>{};context.feedLiveEligible=()=>true;context.feedView=()=>{feedPaints++};
let resolveFeed,resolveStory;calls=[];apiHandler=path=>path.startsWith('/feed')?new Promise(r=>resolveFeed=r):new Promise(r=>resolveStory=r);
const loading=context.loadView();
assert.match(elements.get('#main').innerHTML,/loading-skeleton/);
assert.deepEqual(calls,['/feed?mode=all','/stories'],'Both authorized Home requests start before either result');
const pendingStory=context.refreshStories({reuse:true});assert.equal(calls.filter(p=>p==='/stories').length,1,'Coalesce only concurrent route-triggered story reads');
resolveFeed({posts:[{id:'one'}]});await loading;assert.equal(feedPaints,1,'Home renders without waiting on stories');
resolveStory({stories:[]});await pendingStory;
let oldFeed,oldStory;apiHandler=path=>path.startsWith('/feed')?new Promise(r=>oldFeed=r):new Promise(r=>oldStory=r);
const next=context.loadView();run("state.seq++;state.view='settings'");oldFeed({posts:[{id:'stale'}]});oldStory({stories:[]});await next;assert.equal(feedPaints,1,'Late previous route response must not overwrite current route');
// Startup uses the main page before secondary reads, skips /config for signed-in accounts,
// and trusts the badge endpoint when it succeeds rather than loading all Activity notices.
context.loadView=async()=>{calls.push('view');loadPaints++};
context.loading=()=>{};context.clearPostDraft=()=>{};context.pushResetUI=()=>{};context.initCookieStorage=()=>{};context.startPushRefresh=()=>{};context.pushRefresh=async()=>{calls.push('/push/status');return badgeResult};context.refreshActivityBadge=async()=>{calls.push('/activity')};context.refreshRight=async()=>{calls.push('/explore?sidebar=1')};
apiHandler=async(path)=>({signedIn:true,profile:{id:'other',display_name:'Other',handle:'other'},termsRequired:false,registrationOpen:true});
calls=[];await context.init();assert.deepEqual(calls,['/me','view','/explore?sidebar=1','/push/status']);assert.equal(loadPaints,1);
badgeResult=false;calls=[];await context.init();assert.deepEqual(calls,['/me','view','/explore?sidebar=1','/push/status','/activity'],'Fallback preserves badge on push failure');
console.log('Verified actual navigation and startup paths: signed-in startup removes one config and one redundant Activity request; hidden sidebar removes one request; primary view paints before independent stories and auxiliary badges; stable chrome avoids repeated avatar fetches and stale account/route responses.');
