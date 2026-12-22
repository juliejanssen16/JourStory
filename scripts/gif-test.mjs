import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),terms={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
async function req(path,actor=null,method='GET',data){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data)}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);return {status:r.status,d:await r.json()}}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'test_'+actor,display_name:'Test '+actor,...terms})).profile;}
const a=await create('a'),b=await create('b'),c=await create('c');
async function follow(from,to,source,target){const code=(await ok('/api/connection-code',to,'POST',{action:'generate'})).code;await ok('/api/follow/'+target.id,from,'POST',{active:true,code});await ok('/api/connection/'+source.id,to,'POST',{action:'approve'});}
await follow('a','b',a,b);await follow('b','a',b,a);
const share={privacyReviewed:true};
assert.equal((await req('/api/posts','a','POST',{...share,gifId:'https://example.test/x.gif'})).status,400);
const post=(await ok('/api/posts','a','POST',{...share,gifId:'heart'})).id;
assert.equal((await ok('/api/post/'+post,'b')).post.gif_id,'heart');assert.equal((await req('/api/post/'+post,'c')).status,404);assert.equal((await req('/api/post/'+post)).status,401);
const comment=(await ok('/api/post/'+post+'/comments','b','POST',{...share,gifId:'hug'})).id;
const reply=(await ok('/api/post/'+post+'/comments','a','POST',{...share,text:'Thanks',gifId:'thank-you',parentId:comment})).id;
assert.equal((await ok('/api/post/'+post+'/comments','a')).comments.find(x=>x.id===comment).gif_id,'hug');assert.equal((await ok('/api/post/'+post+'/comments','b')).comments.find(x=>x.id===reply).gif_id,'thank-you');assert.equal((await req('/api/post/'+post+'/comments','c')).status,404);
assert.equal((await req('/api/post/'+post+'/comments','b','POST',{...share,gifId:'<svg>'})).status,400);
await ok('/api/appearance','a','POST',{gradient:[],bannerGif:'sparkle'});assert.equal((await ok('/api/person/'+a.id,'b')).profile.banner_gif,'sparkle');assert.equal((await ok('/api/person/'+a.id,'c')).profile.banner_gif,null);assert.ok(!(await ok('/api/explore?q=test_a','c')).people[0].banner_gif);
assert.equal((await req('/api/appearance','a','POST',{gradient:[],bannerGif:'external'})).status,400);
await env.pg.query("UPDATE signup_control SET mode='invite',controller_reviewed_at=1 WHERE slot=1");
await ok('/api/dm/owner','a','POST',{enabled:true,reviewed:true,monitor:true,knownAdults:true});await ok('/api/dm/preference','a','POST',{enabled:true,reviewed:true});await ok('/api/dm/preference','b','POST',{enabled:true,reviewed:true});await ok('/api/dm/preference','c','POST',{enabled:true,reviewed:true});
assert.equal((await req('/api/dm/'+b.id,'c','POST',{...share,gifId:'heart'})).status,404);
assert.equal((await req('/api/dm/'+b.id,'a','POST',{...share,gifId:'data:image/gif;base64,xxx'})).status,400);
await ok('/api/dm/'+b.id,'a','POST',{...share,gifId:'coffee'});const chat=await ok('/api/dm/'+a.id,'b');assert.equal(chat.messages[0].gif_id,'coffee');assert.equal(chat.messages[0].body,'');const mid=chat.messages[0].id;
assert.equal((await req('/api/dm/'+a.id,'c')).status,404);assert.equal((await ok('/api/export','b')).directMessages[0].gif_id,'coffee');assert.equal((await ok('/api/export','b')).comments[0].gif_id,'hug');
await ok('/api/report','b','POST',{type:'message',target:mid,reason:'Testing report'});const mod=await ok('/api/moderation','a');assert.ok(mod.reports.some(r=>r.target_id===mid&&r.gif_id==='coffee'));await ok('/api/dm-message/'+mid,'b','DELETE');assert.equal((await ok('/api/dm/'+a.id,'b')).messages.length,0);
assert.equal((await ok('/api/moderation','a')).reports.find(r=>r.target_id===mid).gif_id,'coffee');
await ok('/api/appearance','a','POST',{gradient:[],bannerGif:null});assert.equal((await ok('/api/person/'+a.id,'b')).profile.banner_gif,null);
assert.equal(env.objects.size,0);await env.pg.close();console.log('Verified GIF-only content, replies, follower banner privacy, mutual DMs, report retention, export, deletion, and no new uploaded objects.');
