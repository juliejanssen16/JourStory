import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../worker/storage.js',import.meta.url),'utf8');
const CHOICE='jourstory-storage-choice-v1',COMFORT='jourstory-comfort',LEGACY='jourstory-comfort-consent';
function simulate(initial={},fail=false){
 const store=new Map(Object.entries(initial)),reads=[],writes=[],classes=new Set(),container={innerHTML:''};
 const dialog={lang:'en',open:false,querySelector(){return container},showModal(){this.open=true},close(){this.open=false},addEventListener(){}};
 const doc={body:{classList:{contains:x=>classes.has(x),add:x=>classes.add(x)}},querySelector:()=>dialog,addEventListener(){}};
 doc.activeElement=doc.body;
 const context=vm.createContext({document:doc,localStorage:{getItem(k){reads.push(k);if(fail)throw Error('disabled');return store.get(k)||null},setItem(k,v){if(fail)throw Error('disabled');writes.push(k);store.set(k,v)},removeItem(k){if(fail)throw Error('disabled');store.delete(k)}},toast(){}});
 vm.runInContext(source,context);const run=code=>vm.runInContext(code,context);
 return {store,reads,writes,classes,dialog,container,run};
}
const fresh=simulate();fresh.run('initCookieStorage()');assert.ok(fresh.dialog.open);assert.ok(fresh.container.innerHTML.includes('Use essential only'));assert.ok(fresh.container.innerHTML.includes('Allow comfort settings'));assert.ok(!fresh.reads.includes(COMFORT));assert.equal(fresh.writes.length,0);
fresh.run("chooseCookieStorage('necessary')");assert.equal(fresh.store.has(COMFORT),false);assert.equal(JSON.parse(fresh.store.get(CHOICE)).choice,'necessary');fresh.classes.add('comfort');fresh.run('saveComfortPreference()');assert.equal(fresh.store.has(COMFORT),false);
const rejected=simulate(Object.fromEntries(fresh.store));rejected.run('initCookieStorage()');assert.equal(rejected.dialog.open,false);assert.ok(!rejected.reads.includes(COMFORT));
fresh.run("chooseCookieStorage('comfort')");assert.equal(fresh.store.get(COMFORT),'1');
const allowed=simulate(Object.fromEntries(fresh.store));allowed.run('initCookieStorage()');assert.equal(allowed.dialog.open,false);assert.ok(allowed.classes.has('comfort'));allowed.run("chooseCookieStorage('necessary')");assert.equal(allowed.store.has(COMFORT),false);assert.equal(JSON.parse(allowed.store.get(CHOICE)).choice,'necessary');
const old=simulate({[CHOICE]:JSON.stringify({choice:'comfort',at:Date.now()-181*86400000}),[COMFORT]:'1',[LEGACY]:'1'});old.run('initCookieStorage()');assert.equal(old.dialog.open,true);assert.ok(!old.reads.includes(COMFORT));assert.ok(!old.store.has(COMFORT));assert.ok(!old.store.has(LEGACY));
const disabled=simulate({},true);disabled.run('initCookieStorage()');assert.equal(disabled.dialog.open,true);assert.equal(disabled.run("chooseCookieStorage('comfort')"),false);assert.equal(disabled.run('cookiePersisted'),false);
const legacy=simulate({[LEGACY]:'1',[COMFORT]:'1'});legacy.run('initCookieStorage()');assert.equal(legacy.dialog.open,true);assert.equal(legacy.store.has(COMFORT),false);
console.log('Verified first-visit popup, no optional reading/writing before choice, equal options, essential-only preference, accepted comfort, withdrawal, expiration and unavailable storage.');
