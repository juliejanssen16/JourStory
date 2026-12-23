import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),policy={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
const ident=a=>a?{id:a,email:a==='owner'?'owner@example.test':a+'@example.test',emailConfirmed:true}:null;
async function req(path,a,method='GET',d){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(d)}),env,ident(a));return {status:r.status,data:r.headers.get('content-type')?.includes('application/json')?await r.json():null}}
const ok=async(...x)=>{const r=await req(...x);assert.ok(r.status<300,JSON.stringify(r));return r.data};
const make=async a=>(await ok('/api/profile',a,'POST',{handle:'test_'+a,display_name:'Test '+a,...policy})).profile;
try{
const owner=await make('owner'),a=await make('a'),b=await make('b'),c=await make('c'),d=await make('d');
async function follow(x,y,p,q){const code=(await ok('/api/connection-code',y,'POST',{action:'generate'})).code;await ok('/api/follow/'+q.id,x,'POST',{active:true,code});await ok('/api/connection/'+p.id,y,'POST',{action:'approve'});}
await follow('b','a',b,a);await follow('c','b',c,b);await follow('d','b',d,b);await follow('d','a',d,a);
await env.pg.query("UPDATE signup_control SET mode='invite',controller_reviewed_at=1,controller_review_version=policy_version,safety_checked_at=$1 WHERE slot=1",[Date.now()]);
const post=async(text,audience='followers',recipients=[])=>ok('/api/posts','a','POST',{text,audience,recipients,audienceConfirmed:true,privacyReviewed:true});
const src=await post('Original private text & <special>', 'selected',[b.id,d.id]);
const qdata={text:'My quote commentary',revision:1,privacyReviewed:true,audienceReviewed:true};
const qp='/api/post/'+src.id+'/quote-repost';
assert.equal((await req(qp,'c','POST',qdata)).status,404);
assert.equal((await req(qp,'a','POST',qdata)).status,404);
assert.equal((await req(qp,'b','POST',{...qdata,audienceReviewed:false})).status,400);
assert.equal((await req(qp,'b','POST',{...qdata,audience:'global'})).status,400);
const quote=await ok(qp,'b','POST',qdata);
const path='/api/post/'+quote.id;
const read=await ok(path,'d');assert.equal(read.post.body,qdata.text);assert.equal(read.post.audience,'followers');assert.equal(read.post.quote.id,src.id);assert.equal(read.post.quote.preview,'Original private text & <special>');
assert.equal((await req(path,'c')).status,404);
assert.equal((await req(path,null)).status,401);
assert.equal((await req(path+'/comments','c')).status,404);
assert.equal((await req(path+'/like','c','POST',{active:true,revision:1})).status,404);
assert.equal((await req(path+'/quote-repost','d','POST',qdata)).status,404);
for(const [actor,present] of [['c',false],['d',true]]){
 assert.equal((await ok('/api/feed?mode=following',actor)).posts.some(p=>p.id===quote.id),present);
 assert.equal((await ok('/api/person/'+b.id,actor)).posts.some(p=>p.id===quote.id),present);
 assert.equal((await ok('/api/explore?q=commentary',actor)).posts.some(p=>p.id===quote.id),present);
}
assert.equal((await ok('/api/feed?mode=global','d')).posts.some(p=>p.id===quote.id),false);
const own=await ok('/api/export','b');
assert.equal(own.posts.find(p=>p.id===quote.id).body,qdata.text);
assert.ok(!JSON.stringify(own).includes('Original private text & <special>'));
assert.equal((await req('/api/teen-safe/posts','b','POST',{id:quote.id,requested:true})).status,409);
assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM notices WHERE post=$1',[quote.id])).rows[0].n,0);
assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM protected_safe_posts WHERE post=$1',[quote.id])).rows[0].n,0);
await ok(path+'/save','d','POST',{active:true,revision:1});
assert.ok((await ok('/api/feed?mode=saved','d')).posts.some(p=>p.id===quote.id));
await ok('/api/post/'+src.id+'/edit','a','POST',{text:'Edited private text',revision:1,confirmEdit:true,privacyReviewed:true});
assert.equal((await req(path,'d')).status,404);assert.equal((await ok('/api/feed?mode=saved','d')).posts.some(p=>p.id===quote.id),false);
assert.equal((await req(qp,'b','POST',qdata)).status,409);
const edited=await ok(qp,'b','POST',{...qdata,revision:2});
await ok('/api/connection/'+b.id,'a','POST',{action:'remove'});
assert.equal((await req('/api/post/'+edited.id,'d')).status,404);
assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM quote_reposts WHERE post=$1',[edited.id])).rows[0].n,0);
await follow('b','a',b,a);
const other=await post('Another source');
const quote2=await ok('/api/post/'+other.id+'/quote-repost','b','POST',qdata);
await ok('/api/block/'+a.id,'b','POST',{active:true});
assert.equal((await req('/api/post/'+quote2.id,'d')).status,404);
await ok('/api/block/'+a.id,'b','POST',{active:false});
await follow('b','a',b,a);
const third=await post('Deletion source');
const quote3=await ok('/api/post/'+third.id+'/quote-repost','b','POST',qdata);
await ok('/api/post/'+third.id,'a','DELETE');
assert.equal((await req('/api/post/'+quote3.id,'d')).status,404);
const perms=(await env.pg.query("SELECT relrowsecurity,has_table_privilege('authenticated','jourstory.quote_reposts','SELECT') AS access FROM pg_class WHERE oid='jourstory.quote_reposts'::regclass")).rows[0];assert.deepEqual(perms,{relrowsecurity:true,access:false});
console.log('Verified quote reference, audience intersection, no anonymous/teen visibility or copied content, disallowed nesting, privacy review, direct/feed/profile/search/comments/saved/export guards, edit/unfollow/block/delete revocation and RLS.');
}finally{await env.pg.close()}
