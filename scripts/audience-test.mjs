import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv();
const policy='2026-12-22-safety-5';
const terms={version:policy,ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=';
async function req(path,actor=null,method='GET',data){
 const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data)}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);
 return {status:r.status,d:r.headers.get('content-type')?.includes('application/json')?await r.json():null};
}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'test_'+actor,display_name:'Private '+actor,bio:'private biography',...terms})).profile;}
const a=await create('a'),b=await create('b'),c=await create('c'),d=await create('d');
async function connect(from,to,source,target){const code=(await ok('/api/connection-code',to,'POST',{action:'generate'})).code;await ok('/api/follow/'+target.id,from,'POST',{active:true,code});await ok('/api/connection/'+source.id,to,'POST',{action:'approve'});}
await connect('b','a',b,a);await connect('c','a',c,a);
assert.deepEqual((await ok('/api/post-audience','a')).followers.map(p=>p.id),[b.id,c.id]);
const post=async(audience,recipients=[],extra={})=>ok('/api/posts','a','POST',{text:audience||'default',privacyReviewed:true,audience,recipients,audienceConfirmed:true,...extra});
const f=await post(undefined);
const g=await post('global',[],{photo:png,alt:'global sample'});
const s=await post('selected',[b.id],{photo:png,alt:'selected sample'});
const both=await post('selected',[b.id,c.id]);
const pth=x=>'/api/post/'+x.id;
for(const actor of ['a','b','c','d']){
 for(const [p,permitted] of [[f,['a','b','c']],[g,['a','b','c','d']],[s,['a','b']],[both,['a','b','c']]]){
  assert.equal((await req(pth(p),actor)).status,permitted.includes(actor)?200:404,actor+' '+p.id);
 }
}
assert.equal((await req(pth(g))).status,401);
assert.equal((await req('/media/'+g.id)).status,401);
assert.equal((await req('/media/'+s.id,'b')).status,200);
assert.equal((await req('/media/'+s.id,'c')).status,404);
assert.equal((await req('/media/'+g.id,'d')).status,200);
assert.deepEqual((await ok('/api/feed?mode=global','d')).posts.map(p=>p.id),[g.id]);
const seen=(await ok(pth(g),'d')).post;assert.equal(seen.display_name,a.handle);assert.equal(seen.has_avatar,false);assert.equal(seen.audience,'global');
assert.deepEqual((await ok('/api/person/'+a.id,'d')).posts.map(p=>p.id),[g.id]);
assert.ok((await ok('/api/explore?q=selected','c')).posts.every(p=>p.id!==s.id));
assert.ok(!(await ok(pth(s),'b')).post.selected_recipients);
assert.deepEqual((await ok('/api/export','a')).posts.find(p=>p.id===s.id).selected_recipients,[b.id]);
const bad={text:'nope',privacyReviewed:true,audienceConfirmed:true,audience:'selected'};
assert.equal((await req('/api/posts','a','POST',{...bad,recipients:[d.id]})).status,400);
assert.equal((await req('/api/posts','a','POST',{...bad,recipients:[]})).status,400);
assert.equal((await req('/api/posts','a','POST',{...bad,audience:'global',recipients:[],audienceConfirmed:false})).status,400);
const comment=(await ok(pth(g)+'/comments','d','POST',{text:'Global comment',privacyReviewed:true})).id;
assert.equal((await ok(pth(g)+'/comments','a')).comments.length,1);
assert.equal((await ok(pth(g)+'/comments','b')).comments.length,0);
assert.equal((await req('/api/comment/'+comment+'/reaction','b','POST',{emoji:'❤️'})).status,404);
await ok('/api/comment/'+comment+'/reaction','a','POST',{emoji:'❤️'});
assert.equal((await req(pth(s)+'/comments','c','POST',{text:'not allowed',privacyReviewed:true})).status,404);
assert.equal((await req(pth(s)+'/like','c','POST',{active:true})).status,404);
assert.equal((await req(pth(s)+'/save','c','POST',{active:true})).status,404);
await ok(pth(s)+'/save','b','POST',{active:true});
assert.ok((await ok('/api/feed?mode=saved','b')).posts.some(p=>p.id===s.id));
await ok('/api/connection/'+b.id,'a','POST',{action:'remove'});
assert.equal((await req(pth(s),'b')).status,404);
assert.equal((await req('/media/'+s.id,'b')).status,404);
assert.equal((await ok('/api/feed?mode=saved','b')).posts.length,0);
await connect('b','a',b,a);
assert.equal((await req(pth(s),'b')).status,404);
assert.equal((await req(pth(f),'b')).status,200);
await ok('/api/block/'+d.id,'a','POST',{active:true});
assert.equal((await req(pth(g),'d')).status,404);
assert.equal((await req('/media/'+g.id,'d')).status,404);
assert.equal((await ok(pth(g)+'/comments','a')).comments.length,0);
await ok('/api/block/'+d.id,'a','POST',{active:false});
await ok('/api/privacy-pause','a','POST',{active:true});
assert.equal((await req(pth(g),'d')).status,404);
await ok('/api/privacy-pause','a','POST',{active:false});
await env.pg.query("UPDATE signup_control SET instant_operated=true WHERE slot=1");
assert.equal((await req(pth(g),'d')).status,404);
assert.equal((await req(pth(both),'c')).status,404);
assert.equal((await req(pth(f),'b')).status,200);
assert.equal((await req('/api/posts','a','POST',{text:'not open',privacyReviewed:true,audience:'global',recipients:[],audienceConfirmed:true})).status,400);
await env.pg.close();
console.log('Verified audience defaults, anonymous denial, global/selected text and media, private identities, direct reads, search, comments/reactions, likes/saves, exports, permanent grant revocation, block/pause and public-mode denial.');
