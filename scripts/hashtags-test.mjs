import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv();
const version='2026-12-22-safety-5',terms={version,ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
async function req(path,actor=null,method='GET',data){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data||{})}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);return {status:r.status,d:await r.json()}}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
const create=async actor=>(await ok('/api/profile',actor,'POST',{handle:'hashtag_'+actor,display_name:'Fixture '+actor,...terms})).profile;
try{
 const a=await create('a'),b=await create('b'),c=await create('c'),d=await create('d');
 async function connect(from,to,source,target){const code=(await ok('/api/connection-code',to,'POST',{action:'generate'})).code;await ok('/api/follow/'+target.id,from,'POST',{active:true,code});await ok('/api/connection/'+source.id,to,'POST',{action:'approve'});}
 await connect('b','a',b,a);await connect('c','a',c,a);
 const post=async(text,audience='global',recipients=[])=>ok('/api/posts','a','POST',{text,audience,recipients,audienceConfirmed:true,privacyReviewed:true});
 const global=await post('#Cats #CATS #cats! #CatPhotos (#garden) https://example.test/#secret-url #catastrophe #cafÉ #abcdefghijklmnopqrstuvwxyzabcdefg');
 const prefix=await post('#catfood #garden #pottery');
 const privatePost=await post('#cats #followersOnly','followers');
 const selected=await post('#cats #selectedOnly','selected',[b.id]);
 const hide=await post('#cats #moderated');
 await env.pg.query('UPDATE posts SET hidden=1 WHERE id=$1',[hide.id]);
 const ids=async(actor,tag)=>(await ok('/api/topics?tag='+encodeURIComponent(tag),actor)).posts.map(p=>p.id);
 for(const actor of ['a','b','c','d']){
  const permitted=actor==='a'||actor==='b'?[global.id,privatePost.id,selected.id]:actor==='c'?[global.id,privatePost.id]:[global.id];
  assert.deepEqual(new Set(await ids(actor,'#cAtS')),new Set(permitted),actor);
  const browse=(await ok('/api/topics',actor)).topics;
  assert.equal(browse.find(t=>t.tag==='cats').posts,1,'counts count one occurrence per Global post, not private results');
  assert.equal(browse.find(t=>t.tag==='garden').posts,2);
  assert.ok(!browse.some(t=>['followersonly','selectedonly','moderated','secret','caf','abcdefghijklmnopqrstuvwxyzabcdef'].includes(t.tag)));
  assert.equal((await ids(actor,'cat')).length,0);
  assert.equal((await ids(actor,'catphoto')).length,0);
  assert.deepEqual(await ids(actor,'catphotos'),[global.id]);
 }
 assert.deepEqual(await ids('d','followersonly'),[]);assert.deepEqual(await ids('b','followersonly'),[privatePost.id]);
 assert.deepEqual(await ids('c','selectedonly'),[]);assert.deepEqual(await ids('b','selectedonly'),[selected.id]);
 const q=(await ok('/api/topics?q=CaT','d')).topics;assert.ok(q.every(t=>t.tag.startsWith('cat')));assert.ok(q.length>=3);
 assert.equal((await req('/api/topics?tag=cats%27%3B','a')).status,400);
 assert.equal((await req('/api/topics?q=%25','a')).status,400);
 assert.equal((await req('/api/topics?offset=1','a')).status,400);
 assert.equal((await req('/api/topics?tag=cats')).status,401);
 // Edit revision immediately changes the topic index (old snapshot is never searchable).
 await ok('/api/post/'+global.id+'/edit','a','POST',{text:'A new topic #ferrets',revision:1,confirmEdit:true,privacyReviewed:true});
 assert.deepEqual(await ids('d','cats'),[]);assert.deepEqual(await ids('d','ferrets'),[global.id]);
 assert.ok(!(await ok('/api/topics','d')).topics.some(t=>t.tag==='cats'));
 // Block/remove audience: no topic result, count or profile leaks.
 await ok('/api/block/'+a.id,'d','POST',{active:true});
 assert.deepEqual(await ids('d','ferrets'),[]);assert.ok(!(await ok('/api/topics','d')).topics.some(t=>t.tag==='ferrets'));
 await ok('/api/post/'+global.id,'a','DELETE');assert.deepEqual(await ids('b','ferrets'),[]);
 // Test stable 25-card pagination with synthetic fixtures inserted by the test only.
 for(let i=0;i<26;i++)await env.pg.query("INSERT INTO posts(id,author,body,created,audience) VALUES($1,$2,'#pagination',$3,'global')",[crypto.randomUUID(),a.id,Date.now()+i]);
 const page1=await ok('/api/topics?tag=pagination','b'),page2=await ok('/api/topics?tag=pagination&offset=25','b');
 assert.equal(page1.posts.length,25);assert.equal(page1.more,true);assert.equal(page2.posts.length,1);assert.equal(page2.more,false);
 assert.ok(page1.posts.every(p=>p.id!==page2.posts[0].id));
 // Teen enrollment uses the same legacy-route access boundary as every other adult route.
 await env.pg.query("INSERT INTO protected_invites(id,sponsor,status,expires_at) VALUES('topic-invite',$1,'claimed',clock_timestamp()+interval '1 day')",[a.id]);
 await env.pg.query("INSERT INTO protected_enrollments(auth_id,invite_id,declared_age,declaration_version,declaration_text) VALUES('topic-teen','topic-invite',16,'protected-2026-12-23.2','Fixture age declaration')");
 assert.equal((await req('/api/topics?tag=cats','topic-teen')).status,403);
 assert.equal((await req('/api/topics','topic-teen')).status,403);
 console.log('Verified exact case-insensitive tags, visible Global suggestions, one count per post, private/selected audience restrictions, edit/hidden/deletion/block invalidation, bounded queries and protected teen denial.');
}finally{await env.pg.close()}
