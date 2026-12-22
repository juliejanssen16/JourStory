import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),terms={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
async function req(path,actor=null,method='GET',data){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data||{})}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);return {status:r.status,d:await r.json()}}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'test_'+actor,display_name:'Test '+actor,...terms})).profile;}
const a=await create('a'),b=await create('b'),c=await create('c'),d=await create('d');
async function follow(from,to,source,target){const code=(await ok('/api/connection-code',to,'POST',{action:'generate'})).code;await ok('/api/follow/'+target.id,from,'POST',{active:true,code});await ok('/api/connection/'+source.id,to,'POST',{action:'approve'});}
await follow('a','b',a,b);await follow('b','a',b,a);await follow('d','a',d,a);
const share={privacyReviewed:true};const post=(await ok('/api/posts','a','POST',{...share,text:'Post'})).id,story=(await ok('/api/stories','a','POST',{...share,text:'Story'})).id;
const postPath='/api/view-receipts/post/'+post,storyPath='/api/view-receipts/story/'+story,consent={consent:true,version:'2026-12-23-views-1'};
assert.equal((await ok('/api/me','b')).profile.receipt_opt_in,false);assert.equal((await ok(postPath,'b','POST',{})).recorded,false);assert.equal((await ok(storyPath,'b','POST',{})).recorded,false);assert.equal((await ok(postPath,'a')).count,0);
assert.equal((await req('/api/view-receipts','b','POST',{consent:false,version:consent.version})).status,400);
assert.equal((await req('/api/view-receipts','b','POST',{...consent,version:'old'})).status,400);await ok('/api/view-receipts','b','POST',consent);
assert.equal((await ok('/api/me','b')).profile.receipt_opt_in,true);assert.ok(!('receipt_opt_in' in (await ok('/api/person/'+b.id,'a')).profile));
await ok(postPath,'b','POST',{});await ok(postPath,'b','POST',{});await ok(storyPath,'b','POST',{});await ok(storyPath,'b','POST',{});
assert.deepEqual(await ok(postPath,'a'),{count:1,viewers:[{handle:'test_b'}]});assert.deepEqual(await ok(storyPath,'a'),{count:1,viewers:[{handle:'test_b'}]});
assert.equal((await ok('/api/post/'+post,'a')).post.view_count,1);assert.equal((await ok('/api/post/'+post,'b')).post.view_count,null);assert.equal((await ok('/api/stories','b')).stories.find(s=>s.id===story).view_count,null);assert.equal((await ok('/api/stories','a')).stories.find(s=>s.id===story).view_count,1);
assert.equal((await req(postPath,'b')).status,403);assert.equal((await req(storyPath,'b')).status,403);assert.equal((await req(postPath,'c')).status,404);assert.equal((await req(storyPath,'c')).status,404);assert.equal((await req(postPath)).status,401);
await ok('/api/view-receipts','c','POST',consent);assert.equal((await req(postPath,'c','POST',{})).status,404);
const gp=(await ok('/api/posts','a','POST',{...share,text:'Global post',audience:'global',audienceConfirmed:true,recipients:[]})).id,gPath='/api/view-receipts/post/'+gp;await ok(gPath,'c','POST',{});assert.deepEqual(await ok(gPath,'a'),{count:1,viewers:[{handle:'test_c'}]});assert.equal((await req(gPath,'c')).status,403);await ok('/api/block/'+c.id,'a','POST',{active:true});assert.equal((await ok(gPath,'a')).count,0);assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM post_view_receipts WHERE post=$1',[gp])).rows[0].n,0);

const bp=(await ok('/api/posts','b','POST',{...share,text:'B owns it'})).id;assert.equal((await req('/api/view-receipts/post/'+bp,'a')).status,403,'admin cannot view another author list');
const e=await ok('/api/export','b');assert.equal(e.viewedPosts[0].post,post);assert.equal(e.viewedStories[0].story,story);
await ok('/api/view-receipts','d','POST',consent);await ok(postPath,'d','POST',{});await ok(storyPath,'d','POST',{});assert.equal((await ok(postPath,'a')).count,2);
await ok('/api/connection/'+d.id,'a','POST',{action:'remove'});assert.equal((await ok(postPath,'a')).count,1);assert.equal((await ok(storyPath,'a')).count,1);assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM post_view_receipts WHERE viewer=$1',[d.id])).rows[0].n,0);
await ok('/api/privacy-pause','b','POST',{active:true});assert.equal((await ok(postPath,'a')).count,0);await ok('/api/view-receipts/withdraw','b','POST',{});await ok('/api/privacy-pause','b','POST',{active:false});assert.equal((await ok('/api/me','b')).profile.receipt_opt_in,false);assert.equal((await ok('/api/export','b')).viewedPosts.length,0);assert.equal((await ok(storyPath,'a')).count,0);
await ok('/api/view-receipts','b','POST',consent);assert.equal((await ok(postPath,'a')).count,0);await ok(postPath,'b','POST',{});await env.pg.query('UPDATE post_view_receipts SET viewed_at=$1',[Date.now()-31*86400000]);assert.equal((await ok(postPath,'a')).count,0);
await ok(storyPath,'b','POST',{});await env.pg.query('UPDATE stories SET expires=$1 WHERE id=$2',[Date.now()-1000,story]);assert.equal((await req(storyPath,'a')).status,404);
await env.pg.query("UPDATE signup_control SET mode='invite',controller_reviewed_at=1 WHERE slot=1");await ok('/api/dm/owner','a','POST',{enabled:true,reviewed:true,monitor:true,knownAdults:true});await ok('/api/dm/preference','a','POST',{enabled:true,reviewed:true});await ok('/api/dm/preference','b','POST',{enabled:true,reviewed:true});
await ok('/api/dm/'+b.id,'a','POST',{text:'Hello',...share});let chat=await ok('/api/dm/'+a.id,'b'),mid=chat.messages[0].id;assert.equal(chat.messages[0].seen,false);await ok('/api/dm/'+a.id+'/read','b','POST',{ids:[mid]});assert.equal((await ok('/api/dm/'+b.id,'a')).messages[0].seen,true);assert.ok(env.dmSignals.some(x=>x.topic==='jourstory-inbox:a'));
await env.pg.close();console.log('Verified opt-in, author-only counts and handles, no public/admin view, per-content dedup, export, withdrawal while paused, revocation, expiry and private DM seen updates.');
