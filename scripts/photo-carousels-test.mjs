import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv();
const terms={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=';
const photos=[{photo:png,alt:'First photo'},{photo:png,alt:'Second photo'},{photo:png,alt:'Third photo'}];
async function req(path,actor=null,method='GET',data){
 const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data)}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);
 return {status:r.status,d:r.headers.get('content-type')?.includes('application/json')?await r.json():null,headers:r.headers};
}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'test_'+actor,display_name:'Private '+actor,...terms})).profile;}
const a=await create('a'),b=await create('b'),c=await create('c'),d=await create('d');
async function connect(from,to,source,target){const code=(await ok('/api/connection-code',to,'POST',{action:'generate'})).code;await ok('/api/follow/'+target.id,from,'POST',{active:true,code});await ok('/api/connection/'+source.id,to,'POST',{action:'approve'});}
await connect('b','a',b,a);await connect('c','a',c,a);
const draft={text:'Shared carousel',photos,privacyReviewed:true,audience:'selected',recipients:[b.id],audienceConfirmed:true};
assert.equal((await req('/api/posts','a','POST',{...draft,photos:photos.slice(0,1)})).status,400);
assert.equal((await req('/api/posts','a','POST',{...draft,photos:Array(6).fill(photos[0])})).status,400);
assert.equal((await req('/api/posts','a','POST',{...draft,photo:png,alt:'Conflicting single image'})).status,400);
assert.equal((await req('/api/posts','a','POST',{...draft,photos:[photos[0],{...photos[1],alt:'  '}]})).status,400);
assert.equal((await req('/api/posts','a','POST',{...draft,photos:[photos[0],{photo:'malformed',alt:'Description'}]})).status,400);
assert.equal(env.objects.size,0);
const p=await ok('/api/posts','a','POST',draft);
assert.equal(env.objects.size,3);
const pid=p.id;
const meta=[{position:1,alt:'First photo'},{position:2,alt:'Second photo'},{position:3,alt:'Third photo'}];
assert.deepEqual((await ok('/api/post/'+pid,'a')).post.photos,meta);
assert.deepEqual((await ok('/api/post/'+pid,'b')).post.photos,meta);
assert.deepEqual((await ok('/api/feed','b')).posts.find(x=>x.id===pid).photos,meta);
assert.equal((await req('/api/post/'+pid,'c')).status,404);
assert.equal((await req('/api/post/'+pid)).status,401);
assert.equal((await req('/media/'+pid,'b')).status,200);
for(let i=1;i<=3;i++){
 const path='/media/carousel/'+i+'/'+pid;
 const result=await req(path,'b');assert.equal(result.status,200);assert.equal(result.headers.get('cache-control'),'private, no-store');assert.equal(result.headers.get('content-type'),'image/png');
 assert.equal((await req(path,'c')).status,404);
 assert.equal((await req(path)).status,401);
 assert.equal((await req('/media/export/carousel/'+i+'/'+pid,'a')).status,200);
 assert.equal((await req('/media/export/carousel/'+i+'/'+pid,'b')).status,404);
}
assert.equal((await req('/media/carousel/4/'+pid,'b')).status,404);
const exported=(await ok('/api/export','a')).posts.find(x=>x.id===pid);
assert.deepEqual(exported.photos,meta.map(x=>({...x,media:'/media/export/carousel/'+x.position+'/'+pid})));
assert.ok(!JSON.stringify(exported).includes('posts/'));
assert.ok((await ok('/api/export','b')).posts.every(x=>x.id!==pid));
// Existing single photo response stays the same.
const single=await ok('/api/posts','a','POST',{text:'One photo',photo:png,alt:'One picture',privacyReviewed:true});
const old=(await ok('/api/post/'+single.id,'b')).post;
assert.equal(old.has_image,1);assert.equal(old.photos,undefined);assert.equal((await req('/media/'+single.id,'b')).status,200);
// Existing photo carousel assets are preserved by orphan scan. A failed in-flight upload is not retained.
const activeKeys=[...env.objects.keys()];for(const k of activeKeys)env.objects.get(k).uploaded=new Date(Date.now()-86400000*2);
await ok('/api/maintenance','a','POST',{});assert.equal(env.objects.size,4);
const originalPut=env.BUCKET.put;let calls=0;
env.BUCKET.put=async(...args)=>{if(++calls===2)throw Error('synthetic storage outage');return originalPut(...args)};
await assert.rejects(req('/api/posts','a','POST',draft));
env.BUCKET.put=originalPut;assert.equal(env.objects.size,4);
// Reporting is allowed only within the original item's audience; review endpoint only the verified owner.
assert.equal((await req('/api/report','c','POST',{type:'post',target:pid,reason:'Inappropriate photo'})).status,404);
await ok('/api/report','b','POST',{type:'post',target:pid,reason:'Inappropriate photo'});
const report=(await ok('/api/moderation','a')).reports.find(x=>x.target_id===pid);
assert.equal(Number(report.reported_photo_count),3);
assert.equal((await req('/media/carousel-report/2/'+report.id,'b')).status,404);
assert.equal((await req('/media/carousel-report/2/'+report.id,'a')).status,200);
await ok('/api/moderation/'+report.id,'a','POST',{action:'hide',reason:'Confirmed violation',basis:'Privacy'});
assert.equal((await req('/media/carousel/2/'+pid,'b')).status,404);
assert.equal((await req('/media/export/carousel/2/'+pid,'a')).status,404);
assert.equal((await req('/media/carousel-report/2/'+report.id,'a')).status,200);
await ok('/api/post/'+pid,'a','DELETE',{});
assert.equal((await req('/media/carousel-report/2/'+report.id,'a')).status,404);
const queued=await env.pg.query("SELECT object_key FROM media_cleanup_queue");
assert.equal(queued.rows.length,3);
await ok('/api/maintenance','a','POST',{});assert.equal(env.objects.size,1);
// Global carousel cannot be copied into the teen-safe environment.
const publicP=await ok('/api/posts','a','POST',{...draft,audience:'global',recipients:[]});
await ok('/api/teen-safe/profile','a','POST',{requested:true});
assert.ok((await req('/api/teen-safe/posts','a','POST',{id:publicP.id,requested:true})).status>=400);
await ok('/api/block/'+d.id,'a','POST',{active:true});
assert.equal((await req('/media/carousel/2/'+publicP.id,'d')).status,404);
const p2=await ok('/api/posts','b','POST',{text:'My carousel',photos,privacyReviewed:true});
await ok('/api/account','b','DELETE',{confirm:'DELETE'});
assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM post_carousel_photos WHERE post=$1',[p2.id])).rows[0].n,0);
await ok('/api/maintenance','a','POST',{});assert.equal(env.objects.size,4);
const priv=(await env.pg.query("SELECT relrowsecurity,has_table_privilege('anon','jourstory.post_carousel_photos','SELECT') AS anon_access,has_table_privilege('authenticated','jourstory.post_carousel_photos','SELECT') AS auth_access FROM pg_class WHERE oid='jourstory.post_carousel_photos'::regclass")).rows[0];assert.deepEqual(priv,{relrowsecurity:true,anon_access:false,auth_access:false});
await env.pg.close();
console.log('Photo carousels: bounded photos, per-photo alt, private direct media/audience, report-only owner review, old single image, export, storage cleanup and account deletion passed.');
