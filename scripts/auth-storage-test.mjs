import assert from 'node:assert/strict';
import {createAuthStorage,REMEMBER_TTL} from '../web/auth-storage.js';
const key='sb-project-auth-token',savedKey=key+'-remembered-v1',day=86400000;
let clock=1700000000000,seq=0;
const local=new Map(),storage=(map,disabled=false)=>({
 getItem:k=>{if(disabled)throw Error('storage disabled');return map.get(k)??null},
 setItem:(k,v)=>{if(disabled)throw Error('storage disabled');map.set(k,v)},
 removeItem:k=>{if(disabled)throw Error('storage disabled');map.delete(k)}
});
const open=(tab=new Map(),disabled=false,forceTemporary=false)=>createAuthStorage({sessionStorage:storage(tab),localStorage:storage(local,disabled),crypto:{randomUUID:()=>String(++seq)}},key,{now:()=>clock,forceTemporary});
const a=open();a.storage.setItem(key,'session-a');assert.equal(local.size,0);
assert.equal(open().storage.getItem(key),null);
assert.equal(a.remember(),true);assert.equal(a.remembered(),true);assert.equal(open().storage.getItem(key),'session-a');
const b=open(),deadline=JSON.parse(local.get(savedKey)).expires;
clock+=day;b.storage.setItem(key,'rotated');assert.equal(a.storage.getItem(key),'rotated');assert.equal(JSON.parse(local.get(savedKey)).expires,deadline);
b.storage.setItem(key+'-code-verifier','only-tab');assert.equal(open().storage.getItem(key+'-code-verifier'),null);
b.clear();assert.equal(local.size,0);assert.equal(a.storage.getItem(key),null);a.storage.setItem(key,'stale');assert.equal(local.size,0);assert.equal(a.onStorageChange({key:savedKey}),true);
const c=open();c.storage.setItem(key,'session-c');assert.ok(c.remember());clock+=REMEMBER_TTL+1;assert.equal(open().storage.getItem(key),null);assert.equal(c.onStorageChange(),true);assert.equal(local.size,0);
const d=open(new Map(),true);d.storage.setItem(key,'temporary');assert.equal(d.remember(),false);assert.equal(d.storage.getItem(key),'temporary');assert.equal(d.remembered(),false);
const e=open();e.storage.setItem(key,'remembered-before-reset');assert.ok(e.remember());const reset=open(new Map(),false,true);assert.equal(reset.storage.getItem(key),null);assert.equal(local.size,0);
reset.storage.setItem(key,'reset-session');assert.equal(local.size,0);assert.equal(open().storage.getItem(key),null);
const f=open();f.storage.setItem(key,'first-account');assert.ok(f.remember());f.temporary();f.storage.setItem(key,'new-account');assert.equal(local.size,0);assert.equal(f.storage.getItem(key),'new-account');
console.log('Verified optional remembered sessions, fresh tabs, token rotation, fixed expiry, storage denial, password recovery isolation, sign-out and stale-tab protection.');
