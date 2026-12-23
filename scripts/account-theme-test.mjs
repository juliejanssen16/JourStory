import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),terms={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
async function req(path,actor=null,method='GET',data){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data||{})}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);return {status:r.status,d:await r.json()}}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'test_'+actor,display_name:'Test '+actor,...terms})).profile;}
const a=await create('a'),b=await create('b');
assert.equal(a.app_theme,null,'No account choice made yet');
assert.equal((await req('/api/preferences/theme',null,'POST',{theme:'dark'})).status,401);
assert.equal((await req('/api/preferences/theme','a','POST',{theme:'untrusted',profileId:a.id})).status,400);
assert.equal((await req('/api/preferences/theme','a','POST',{theme:'dark',profileId:b.id})).status,409,'Stale request cannot change a different signed-in account');
for(const theme of ['dark','pink','white','lavender','mint','peach','blue']){
 assert.deepEqual(await ok('/api/preferences/theme','a','POST',{theme,profileId:a.id}),{theme});
 assert.equal((await ok('/api/me','a')).profile.app_theme,theme);
 assert.equal((await ok('/api/me','b')).profile.app_theme,null);
}
assert.equal((await ok('/api/export','a')).profile.app_theme,'blue');
assert.equal((await ok('/api/profile','a','POST',{handle:'test_a',display_name:'Updated name',...terms})).profile.app_theme,'blue');
const code=(await ok('/api/connection-code','a','POST',{action:'generate'})).code;
await ok('/api/follow/'+a.id,'b','POST',{active:true,code});await ok('/api/connection/'+b.id,'a','POST',{action:'approve'});
assert.equal((await ok('/api/person/'+a.id,'b')).profile.app_theme,undefined);
assert.ok((await ok('/api/explore','b')).people.every(p=>p.app_theme===undefined));
let rejected=false;try{await env.pg.query('UPDATE profiles SET app_theme=$1 WHERE id=$2',['invalid',a.id]);}catch{rejected=true}assert(rejected);
await ok('/api/privacy-pause','a','POST',{active:true});assert.deepEqual(await ok('/api/preferences/theme','a','POST',{theme:'mint',profileId:a.id}),{theme:'mint'});
assert.equal((await ok('/api/me','a')).profile.app_theme,'mint');
await ok('/api/account','a','DELETE',{confirm:'DELETE'});assert.equal((await env.pg.query('SELECT id FROM profiles WHERE id=$1',[a.id])).rows.length,0);
await env.pg.close();console.log('Verified own-only account appearance persistence across refresh/profile updates, all 7 validated values, private metadata, export, paused-account settings and deletion.');
