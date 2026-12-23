import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),policy='2026-12-22-safety-5';
const terms={version:policy,ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
async function req(path,actor=null,method='GET',data){
 const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data)}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);
 return {status:r.status,d:await r.json()};
}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'shelf_'+actor,display_name:'Shelf '+actor,...terms})).profile;}
const a=await create('a'),b=await create('b'),c=await create('c');
const path='/api/profile-shelves',profile='/api/person/'+b.id;
const initial=[
 {category:'songs',title:'An example song',detail:'Artist'},
 {category:'songs',title:'Another song',detail:''},
 {category:'books',title:'A book',detail:'Author'},
 {category:'games',title:'A game',detail:''},
 {category:'quotes',title:'A hopeful quote',detail:'Example attribution'},
 {category:'interests',title:'Painting',detail:'Colourful skies'}
];
assert.equal((await req(path)).status,401);
assert.deepEqual((await ok(path,'b')).items,[]);
assert.equal((await req(path,'b','POST',{items:initial,privacyReviewed:false})).status,400);
assert.equal((await req(path,'b','POST',{items:[{category:'nope',title:'Not accepted'}],privacyReviewed:true})).status,400);
assert.equal((await req(path,'b','POST',{items:initial,privacyReviewed:true,owner:a.id})).status,400);
assert.equal((await req(path,'b','POST',{items:[{category:'songs',title:'https://example.test/'}],privacyReviewed:true})).status,400);
assert.equal((await req(path,'b','POST',{items:[{category:'books',title:'x',detail:'x@example.test'}],privacyReviewed:true})).status,400);
assert.equal((await req(path,'b','POST',{items:[{category:'quotes',title:'x'.repeat(121)}],privacyReviewed:true})).status,400);
assert.equal((await req(path,'b','POST',{items:Array.from({length:6},(_,i)=>({category:'games',title:'Game '+i})),privacyReviewed:true})).status,400);
const saved=(await ok(path,'b','POST',{items:initial,privacyReviewed:true})).items;
assert.equal(saved.length,6);assert.deepEqual(saved.filter(x=>x.category==='songs').map(x=>x.position),[1,2]);
assert.deepEqual((await ok(profile,'a')).shelves,[]);
await ok('/api/discoverability','b','POST',{active:true,informed:true});
assert.deepEqual((await ok(profile,'a')).shelves,[]);
await ok('/api/report','c','POST',{type:'profile',target:b.id,reason:'Test report before access'});
assert.ok(!(await ok('/api/moderation','a')).reports.some(r=>r.reason==='Test report before access'&&r.shelf_report));
await ok('/api/follow/'+b.id,'a','POST',{active:true});
assert.deepEqual((await ok(profile,'a')).shelves,[]);
await ok('/api/connection/'+a.id,'b','POST',{action:'approve'});
assert.deepEqual((await ok(profile,'a')).shelves,saved);
assert.deepEqual((await ok(path,'a')).items,[]);assert.equal((await req(path+'?owner='+b.id,'a')).d.items.length,0);
await ok('/api/report','a','POST',{type:'profile',target:b.id,reason:'Synthetic report after approval'});
const report=(await ok('/api/moderation','a')).reports.find(r=>r.reason==='Synthetic report after approval');
assert.match(report.shelf_report,/An example song/);
const reordered=initial.filter(x=>x.category!=='books');[reordered[0],reordered[1]]=[reordered[1],reordered[0]];
const after=(await ok(path,'b','POST',{items:reordered,privacyReviewed:true})).items;
assert.equal(after.length,5);assert.equal(after[0].title,'Another song');
assert.deepEqual((await ok(profile,'a')).shelves,after);assert.match((await ok('/api/moderation','a')).reports.find(r=>r.id===report.id).shelf_report,/A book/);
assert.deepEqual((await ok('/api/export','b')).profileShelves,after);
await ok('/api/connection/'+a.id,'b','POST',{action:'remove'});
assert.deepEqual((await ok(profile,'a')).shelves,[]);
await ok('/api/follow/'+b.id,'a','POST',{active:true});await ok('/api/connection/'+a.id,'b','POST',{action:'approve'});
await env.pg.query("INSERT INTO protected_invites(id,sponsor,status,expires_at) VALUES('shelf-teen-fixture',$1,'claimed',clock_timestamp()+interval '1 day')",[a.id]);
await env.pg.query("INSERT INTO protected_enrollments(auth_id,invite_id,declared_age,declaration_version,declaration_text) VALUES('shelf-protected','shelf-teen-fixture',16,'protected-2026-12-23.2','Fictional test fixture')");
assert.equal((await req(path,'shelf-protected')).status,403);
assert.equal((await req(path,'shelf-protected','POST',{items:initial,privacyReviewed:true})).status,403);
assert.equal((await req(profile,'shelf-protected')).status,403);
assert.ok(!(await ok('/api/export','shelf-protected')).profileShelves);
await ok('/api/block/'+a.id,'b','POST',{active:true});
assert.equal((await req(profile,'a')).status,404);
await ok('/api/privacy-pause','b','POST',{active:true});
assert.equal((await req(path,'b')).status,403);assert.deepEqual((await ok('/api/export','b')).profileShelves,after);
await ok('/api/privacy-pause','b','POST',{active:false});
await ok(path,'b','POST',{items:[],privacyReviewed:false});
assert.deepEqual((await ok(path,'b')).items,[]);
await ok(path,'b','POST',{items:initial,privacyReviewed:true});
await ok('/api/account','b','DELETE',{confirm:'DELETE'});
assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM profile_shelves WHERE owner=$1',[b.id])).rows[0].n,0);
await env.pg.query('UPDATE profile_shelf_report_evidence SET expires=0 WHERE report=$1',[report.id]);
assert.equal((await ok('/api/moderation','a')).reports.find(r=>r.id===report.id).shelf_report,null);
await ok('/api/maintenance','a','POST',{});
assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM profile_shelf_report_evidence WHERE report=$1',[report.id])).rows[0].n,0);
for(const table of ['profile_shelves','profile_shelf_report_evidence']){
 const access=(await env.pg.query('SELECT relrowsecurity,has_table_privilege(\'anon\',$1,\'SELECT\') AS anon_access,has_table_privilege(\'authenticated\',$1,\'SELECT\') AS user_access FROM pg_class WHERE relname=$2',['jourstory.'+table,table])).rows[0];assert.deepEqual(access,{relrowsecurity:true,anon_access:false,user_access:false});
}
await env.pg.close();
console.log('Profile shelves: verified limits, sharing confirmation, private follower visibility, reorder/remove, reports, expiry, export, erasure, RLS.');
