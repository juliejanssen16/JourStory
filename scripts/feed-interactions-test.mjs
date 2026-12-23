import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),signals=[];env.FEED_SIGNAL=id=>signals.push(id);
const terms={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
async function req(path,actor=null,method='GET',data){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data)}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);return {status:r.status,d:await r.json()}}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'feed_'+actor,display_name:'Feed '+actor,bio:'',...terms})).profile}
const a=await create('a'),b=await create('b'),c=await create('c'),d=await create('d');
async function connect(from,to,source,target){const code=(await ok('/api/connection-code',to,'POST',{action:'generate'})).code;await ok('/api/follow/'+target.id,from,'POST',{active:true,code});await ok('/api/connection/'+source.id,to,'POST',{action:'approve'});}
await connect('b','a',b,a);await connect('c','a',c,a);await connect('c','b',c,b);
const post=await ok('/api/posts','a','POST',{text:'Private source',privacyReviewed:true});
const other=await ok('/api/posts','a','POST',{text:'New post never injected',privacyReviewed:true});
const p='/api/post/'+post.id,metrics=(actor,ids=[post.id])=>ok('/api/feed/interactions',actor,'POST',{ids});
assert.equal((await req('/api/feed/interactions',null,'POST',{ids:[post.id]})).status,401);
assert.equal((await req('/api/feed/interactions','b','POST',{ids:[post.id,post.id]})).status,400);
assert.deepEqual((await metrics('d')).items,[]);
assert.deepEqual((await metrics('b')).items.map(x=>x.id),[post.id]);
assert.ok(!(await metrics('b')).items.some(x=>x.id===other.id||'body'in x||'author'in x));
signals.length=0;await ok(p+'/like','b','POST',{active:true,revision:1});
assert.deepEqual(signals.sort(),['a','c']);assert.equal(Number((await metrics('a')).items[0].likes),1);assert.equal(Number((await metrics('c')).items[0].likes),1);assert.equal((await metrics('b')).items[0].liked,true);
signals.length=0;await ok(p+'/like','b','POST',{active:true,revision:1});assert.equal(signals.length,0);
signals.length=0;const comment=await ok(p+'/comments','b','POST',{text:'I agree',privacyReviewed:true,revision:1});assert.deepEqual(signals.sort(),['a','c']);
assert.equal(Number((await metrics('a')).items[0].comments),1);
signals.length=0;await ok('/api/comment/'+comment.id+'/reaction','a','POST',{emoji:'❤️',revision:1});assert.ok(signals.includes('b'));assert.ok(!signals.includes('d'));
signals.length=0;await ok('/api/comment/'+comment.id,'b','DELETE');assert.deepEqual(signals.sort(),['a','c']);assert.equal(Number((await metrics('a')).items[0].comments),0);
signals.length=0;await ok(p+'/like','b','POST',{active:false,revision:1});assert.deepEqual(signals.sort(),['a','c']);assert.equal(Number((await metrics('a')).items[0].likes),0);
await ok(p+'/edit','a','POST',{text:'New revision',revision:1,confirmEdit:true,privacyReviewed:true});assert.equal(Number((await metrics('b')).items[0].revision),2);
await ok('/api/connection/'+b.id,'a','POST',{action:'remove'});assert.deepEqual((await metrics('b')).items,[]);
await ok('/api/block/'+c.id,'a','POST',{active:true});assert.deepEqual((await metrics('c')).items,[]);
assert.ok((await metrics('a')).items.length===1);
const policy=(await env.pg.query("SELECT qual FROM pg_policies WHERE schemaname='realtime' AND policyname='jourstory_private_feed_receive'")).rows[0];assert.match(policy.qual,/auth.uid/);assert.match(policy.qual,/jourstory-feed/);
await env.pg.close();console.log('Verified targeted private hints, likes/unlikes, comments/deletion/reactions, no new posts or body, revision checks, revocation and authenticated realtime RLS.');
