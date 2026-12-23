import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const CHOICE='jourstory-storage-choice-v1',THEME='jourstory-theme-v1',PENDING='jourstory-theme-pending-v1';
const read=f=>fs.readFileSync(new URL('../web/'+f,import.meta.url),'utf8');
function test(initial={},fail=false,account=null,send=async(path,method,payload)=>({theme:payload.theme})) {
 const store=new Map(Object.entries(initial)),reads=[],writes=[],classes=new Set(),container={innerHTML:''},listeners={};
 const dialog={lang:'en',open:false,querySelector(){return container},showModal(){this.open=true},close(){this.open=false},addEventListener(){}};
 const meta={},doc={documentElement:{dataset:{}},body:{classList:{contains:x=>classes.has(x),add:x=>classes.add(x)}},querySelector:x=>x.startsWith('meta')?meta:dialog,querySelectorAll:()=>[],addEventListener:(k,fn)=>listeners[k]=fn};
 doc.activeElement=doc.body;
 const ctx=vm.createContext({state:{me:account},api:send,document:doc,localStorage:{getItem(k){reads.push(k);if(fail)throw Error('disabled');return store.get(k)||null},setItem(k,v){if(fail)throw Error('disabled');writes.push(k);store.set(k,v)},removeItem(k){if(fail)throw Error('disabled');store.delete(k)}},toast(){}});
 vm.runInContext(read('storage.js')+'\n'+read('theme-ui.js'),ctx);
 const run=s=>vm.runInContext(s,ctx);run('initCookieStorage()');run('themeAccountLoaded(state.me)');
 return {store,reads,writes,meta,doc,run,listeners,dialog,container};
}
const fresh=test();assert.equal(fresh.doc.documentElement.dataset.theme,'pink');assert(fresh.reads.includes(THEME));assert.equal(fresh.store.has(THEME),false);
assert.match(fresh.container.innerHTML,/app theme is remembered/);
const optIn=test();optIn.run("chooseCookieStorage('comfort')");assert.equal(optIn.store.has(THEME),false,'No theme write before user explicitly chooses one');
optIn.run("themeChoose('mint')");assert.equal(optIn.store.get(THEME),'mint');assert.equal(optIn.doc.documentElement.dataset.theme,'mint');
const restored=test(Object.fromEntries(optIn.store));assert.equal(restored.doc.documentElement.dataset.theme,'mint');assert.match(restored.run('themeSettingRow()'),/value="mint" checked/);
restored.run("themeChoose('bad')");assert.equal(restored.doc.documentElement.dataset.theme,'mint');
restored.run("chooseCookieStorage('necessary')");assert.equal(restored.store.get(THEME),'mint');assert.equal(restored.doc.documentElement.dataset.theme,'mint','Withdrawal preserves the explicitly requested theme');
restored.run("themeChoose('dark')");assert.equal(restored.store.get(THEME),'dark');assert.equal(restored.doc.documentElement.dataset.theme,'dark');
assert.equal(test(Object.fromEntries(restored.store)).doc.documentElement.dataset.theme,'dark');
const noConsent=test({[THEME]:'dark'});assert(noConsent.reads.includes(THEME));assert.equal(noConsent.store.get(THEME),'dark');assert.equal(noConsent.doc.documentElement.dataset.theme,'dark');
const expired=test({[CHOICE]:JSON.stringify({choice:'comfort',at:Date.now()-181*86400000}),[THEME]:'dark'});assert(expired.reads.includes(THEME));assert.equal(expired.store.get(THEME),'dark');assert.equal(expired.doc.documentElement.dataset.theme,'dark');
const disabled=test({},true);disabled.run("themeChoose('blue')");assert.equal(disabled.doc.documentElement.dataset.theme,'blue');assert.equal(disabled.store.has(THEME),false);
const malformed=test({[CHOICE]:JSON.stringify({choice:'comfort',at:Date.now()}),[THEME]:'injected'});assert.equal(malformed.doc.documentElement.dataset.theme,'pink');
const malformedPending=test({[THEME]:'mint','jourstory-theme-pending-v1':'malformed'});assert.equal(malformedPending.doc.documentElement.dataset.theme,'mint');
const choices=fresh.run('themeSettingRow()');assert.equal((choices.match(/type="radio"/g)||[]).length,7);assert.equal((choices.match(/ checked/g)||[]).length,1);assert.match(choices,/This does not change your profile banner/);
assert.match(read('client.js'),/head\('Settings','Make JourStory feel like yours\.'\)\+themeSettingRow\(\)/);
assert.match(read('page.html'),/responsive-extra\.css[^>]+><link rel="stylesheet" href="\.\/themes\.css/);
console.log('Verified seven appearance choices, default pink, explicit durable device appearance independent of cookie opt-in, withdrawal and expiry, blocked storage, theme validation, and Settings integration.');
// The actual Settings radio change handler applies the theme immediately and stores the account preference.
const account={id:'owner',app_theme:'lavender'},writes=[];
const signed=test({},false,{...account},async(path,method,payload)=>{writes.push(payload.theme);return {theme:payload.theme}});
assert.equal(signed.doc.documentElement.dataset.theme,'lavender');
signed.listeners.change({target:{closest:()=>({checked:true,value:'peach'})}});
assert.equal(signed.doc.documentElement.dataset.theme,'peach');
assert.equal(signed.store.get(THEME),'peach');
assert.equal(JSON.parse(signed.store.get(PENDING)).profileId,'owner');
await signed.run('themeWriteTail');assert.equal(signed.store.has(PENDING),false);assert.deepEqual(writes,['peach']);
assert.equal(test({},false,{id:'owner',app_theme:'peach'}).doc.documentElement.dataset.theme,'peach');
const failed=test({},false,{...account},async()=>{throw Error('offline')});
await failed.run("themeChoose('dark')");assert.equal(failed.store.get(THEME),'dark');assert.ok(failed.store.has(PENDING));
const retry=test(Object.fromEntries(failed.store),false,{...account});
assert.equal(retry.doc.documentElement.dataset.theme,'dark','Pending local choice wins over older account value after immediate reload');
await retry.run('themeWriteTail');assert.equal(retry.store.has(PENDING),false);assert.equal(retry.run('state.me.app_theme'),'dark');
const other=test(Object.fromEntries(failed.store),false,{id:'other',app_theme:'mint'});
assert.equal(other.doc.documentElement.dataset.theme,'mint');assert.equal(other.store.has(PENDING),false);assert.equal(other.run('state.me.app_theme'),'mint');
const unset=test({[THEME]:'mint'},false,{id:'owner',app_theme:null});
assert.equal(unset.doc.documentElement.dataset.theme,'mint','Unset server theme does not erase existing local appearance');
let releaseOld,calls=[];
const switching=test({},false,{...account},async(path,method,payload)=>{
 calls.push(payload);
 if(payload.profileId==='owner')await new Promise(r=>releaseOld=r);
 return {theme:payload.theme};
});
switching.run("themeChoose('dark')");
await new Promise(resolve=>setImmediate(resolve));assert.equal(calls.length,1);
switching.run("state.me={id:'other',app_theme:'mint'};themeAccountLoaded(state.me);themeChoose('blue')");
assert.equal(switching.doc.documentElement.dataset.theme,'blue');
releaseOld();await switching.run('themeWriteTail');
assert.equal(switching.run('state.me.id'),'other');assert.equal(switching.run('state.me.app_theme'),'blue');assert.equal(switching.doc.documentElement.dataset.theme,'blue');
assert.equal(switching.store.has(PENDING),false);assert.equal(calls[0].profileId,'owner');assert.equal(calls[1].profileId,'other');
const rapid=test({},false,{...account});rapid.run("themeChoose('dark');themeChoose('blue');themeChoose('white')");await rapid.run('themeWriteTail');assert.equal(rapid.run('state.me.app_theme'),'white');
const blocked=test({},true,{id:'owner',app_theme:'mint'});await blocked.run("themeChoose('blue')");assert.equal(blocked.run('state.me.app_theme'),'blue');
console.log('Verified actual Settings change handler, own-account restoration, pending sync across immediate reload and offline retry, account isolation, rapid selections and blocked browser storage.');
// WCAG contrast check for the palette token pairs used by text, controls and status.
function luminance(hex){const h=hex.replace('#','');const rgb=h.length===3?h.split('').map(c=>c+c):h.match(/../g);return rgb.map(c=>parseInt(c,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0)}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
const css=read('themes.css');
for(const [_,theme,body] of css.matchAll(/:root\[data-theme=(\w+)\]\s*\{([^}]+)\}/g)){
 const vars=Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[\da-fA-F]+);/g)].map(x=>[x[1],x[2]]));
 for(const [a,b] of [['ink','bg'],['ink','card'],['muted','bg'],['muted','card'],['muted','soft2'],['muted','soft'],['theme-accent-text','card'],['theme-accent-text','soft'],['theme-accent-text','soft2']]){
  assert(contrast(vars[a],vars[b])>=4.5,theme+' '+a+'/'+b+' insufficient: '+contrast(vars[a],vars[b]));
 }
 assert(contrast(vars['theme-button'],'#fff')>=4.5,theme+' primary button contrast');
 assert(contrast(vars['theme-button-hover'],'#fff')>=4.5,theme+' primary hover contrast');
}
console.log('Verified alternate-theme WCAG AA text and primary button contrast pairs.');
