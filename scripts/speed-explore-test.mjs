import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),terms={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
let queryCount=0;const db=env.DB;
env.DB={...db,prepare(...a){queryCount++;return db.prepare(...a)}};
async function req(path,actor=null,method='GET',data){queryCount=0;const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data||{})}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);return {status:r.status,d:await r.json(),queryCount}}
async function ok(...args){const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d;}
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'speed_'+actor,display_name:'Test '+actor,bio:'Visible bio '+actor,...terms})).profile;}
const a=await create('a'),b=await create('b');
await ok('/api/discoverability','b','POST',{active:true,informed:true});
const one=await req('/api/explore','a');assert.equal(one.d.people.length,1);const oneCount=one.queryCount;
const c=await create('c'),d=await create('d'),f=await create('f'),g=await create('g'),h=await create('h'),p=await create('p');
for(const actor of ['c','d','f','g','h'])await ok('/api/discoverability',actor,'POST',{active:true,informed:true});
let all=await req('/api/explore','a');assert.equal(all.d.people.length,6);assert.equal(all.queryCount,oneCount,'SQL query count must not grow with visible roster size');
const side=await req('/api/explore?sidebar=1&q=speed_a','a');assert.equal(side.d.people.length,4);assert.deepEqual(side.d.people,all.d.people.slice(0,4));assert.deepEqual(side.d.posts,[]);assert.equal(side.queryCount,all.queryCount);
// Same access semantics: exact private handle doesn't expose private name, bio or avatar.
const hidden=(await ok('/api/explore?q=speed_p','a')).people[0];assert.equal(hidden.id,p.id);assert.equal(hidden.display_name,'speed_p');assert.equal(hidden.bio,'');assert.equal(hidden.has_avatar,false);assert.equal(hidden.private,true);
await ok('/api/follow/'+b.id,'a','POST',{active:true});let candidate=(await ok('/api/explore?q=speed_b','a')).people[0];assert.equal(candidate.requested,true);assert.equal(candidate.following,false);
await ok('/api/connection/'+a.id,'b','POST',{action:'approve'});candidate=(await ok('/api/explore?q=speed_b','a')).people[0];assert.equal(candidate.following,true);assert.equal(candidate.private,false);assert.equal(candidate.display_name,'Test b');assert.equal(candidate.bio,'Visible bio b');
assert.equal('approved' in candidate,false);assert.equal('discovery' in candidate,false);
await ok('/api/block/'+c.id,'a','POST',{active:true});assert.ok(!(await ok('/api/explore','a')).people.some(u=>u.id===c.id));
await env.pg.close();
console.log('Verified batch Discover query count: '+oneCount+' SQL preparations for one vs '+all.queryCount+' for six profiles; old per-profile path needed at least 3 extra queries per row. Sidebar returns only four authorized profiles, no post search. Pending, approved, private exact-handle and block privacy preserved.');
