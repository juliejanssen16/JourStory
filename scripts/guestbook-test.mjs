import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
import {guestbookCleanup} from '../supabase/functions/jourstory/guestbook.js';
const env=await makeEnv(),terms={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
async function req(path,actor=null,method='GET',data){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data||{})}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);return {status:r.status,d:await r.json()}}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'gb_'+actor,display_name:'Test '+actor,...terms})).profile;}
const a=await create('a'),b=await create('b'),c=await create('c'),d=await create('d'),e=await create('e');
const pref='/api/guestbooks/preference',book='/api/guestbooks/'+a.id;
await env.pg.query("UPDATE signup_control SET mode='invite',controller_reviewed_at=1,controller_review_version=policy_version,safety_checked_at=$1 WHERE slot=1",[Date.now()]);
async function follow(from,to,source,target){const code=(await ok('/api/connection-code',to,'POST',{action:'generate'})).code;await ok('/api/follow/'+target.id,from,'POST',{active:true,code});await ok('/api/connection/'+source.id,to,'POST',{action:'approve'});}
for(const [x,y,p,q] of [['a','b',a,b],['b','a',b,a],['a','c',a,c],['c','a',c,a],['e','a',e,a]])await follow(x,y,p,q);
assert.deepEqual(await ok(pref,'a'),{available:true,enabled:false});
assert.equal((await req(book,'b')).status,404);assert.equal((await req(book)).status,401);
assert.equal((await ok('/api/person/'+a.id,'b')).guestbook,null);
assert.equal((await req(pref,'a','POST',{enabled:true})).status,400);
const enable=()=>ok(pref,'a','POST',{enabled:true,reviewed:true});
const send=(actor,payload={})=>ok(book,actor,'POST',{text:'A kind note',reviewed:true,sticker:'flower',...payload});
const act=(actor,n,action)=>ok('/api/guestbook-notes/'+n.id,actor,'POST',{action,reviewed:true});
const remove=(actor,n)=>ok('/api/guestbook-notes/'+n.id,actor,'DELETE');
await enable();
assert.equal((await req(book,'d')).status,404);assert.equal((await req(book,'e')).status,404);
assert.equal((await req(book,'a','POST',{text:'Self note',reviewed:true})).status,403);
assert.equal((await req(book,'b','POST',{text:'Hello',reviewed:true,sticker:'evil'})).status,400);
assert.equal((await req(book,'b','POST',{text:'https://example.com',reviewed:true})).status,400);
assert.equal((await req(book,'b','POST',{text:'x'.repeat(281),reviewed:true})).status,400);
assert.equal((await req(book,'b','POST',{text:'',reviewed:true})).status,400);
assert.equal((await req(book,'b','POST',{text:'Hi',reviewed:false})).status,400);
assert.equal((await req(book+'?kind=birthday','b')).status,403,'Birthday is closed until separate current opt-in exists');
assert.equal((await req(book,'b','POST',{kind:'birthday',text:'Happy birthday',reviewed:true})).status,403);
const n=await send('b');assert.equal(n.pending,true);
assert.equal((await ok(book,'a')).notes[0].approved_at,null);
assert.equal((await ok(book,'b')).notes[0].id,n.id);
assert.deepEqual((await ok(book,'c')).notes,[]);
assert.equal((await ok('/api/person/'+a.id,'a')).guestbook.pending,1);
assert.deepEqual((await ok('/api/person/'+a.id,'b')).guestbook.notes,[]);
assert.ok((await ok('/api/activity','a')).notices.some(x=>x.guestbook_note===n.id));
assert.ok(!(await ok('/api/activity','c')).notices.some(x=>x.guestbook_note===n.id));
assert.equal((await req('/api/guestbook-notes/'+n.id,'b','POST',{action:'approve',reviewed:true})).status,404);
assert.equal((await req('/api/guestbook-notes/'+n.id,'a','POST',{action:'approve'})).status,400);
await remove('c',n);assert.equal((await ok(book,'a')).notes.length,1,'Outsider DELETE cannot remove note');
await act('a',n,'approve');
assert.ok((await ok(book,'c')).notes[0].approved_at>0);
assert.equal((await ok(book,'c')).notes[0].display_name,b.handle,'Non-follower writer identity minimized');
assert.equal((await ok('/api/person/'+a.id,'c')).guestbook.notes[0].id,n.id);
assert.ok(!(await ok('/api/activity','a')).notices.some(x=>x.guestbook_note===n.id));
assert.equal((await ok('/api/export','a')).guestbook.notes.length,1);
assert.equal((await ok('/api/export','b')).guestbook.notes[0].id,n.id);
assert.equal((await ok('/api/export','c')).guestbook.notes.length,0);
await remove('b',n);assert.deepEqual((await ok(book,'a')).notes,[]);
const p=await send('b'),p2=await send('b');
assert.equal((await req(book,'b','POST',{text:'Third pending',reviewed:true})).status,409);
await act('a',p,'reject');await act('a',p2,'reject');assert.deepEqual((await ok(book,'a')).notes,[]);
// Private report before approval, moderator hide and appeal restore to pending.
const reportNote=await send('b');
assert.equal((await req('/api/report','c','POST',{type:'guestbook-note',target:reportNote.id,reason:'Hidden'})).status,404);
assert.equal((await req('/api/report','b','POST',{type:'guestbook-note',target:reportNote.id,reason:'Own'})).status,404);
await ok('/api/report','a','POST',{type:'guestbook-note',target:reportNote.id,reason:'Safety review'});
let reports=(await ok('/api/moderation','a')).reports;const report=reports.find(r=>r.target_id===reportNote.id);assert.match(report.content,/A kind note/);
await ok('/api/moderation/'+report.id,'a','POST',{action:'hide',reason:'Review',basis:'Rules'});
assert.deepEqual((await ok(book,'b')).notes,[]);
const action=(await ok('/api/safety','b')).actions.find(x=>x.target_id===reportNote.id);
await ok('/api/appeal/'+action.id,'b','POST',{appeal:'Please review'});
await ok('/api/moderation/appeal/'+action.id,'a','POST',{action:'restored',reason:'Restore pending for approval'});
assert.equal((await ok(book,'a')).notes.find(n=>n.id===reportNote.id).approved_at,null);
assert.deepEqual((await ok(book,'c')).notes,[]);await act('a',reportNote,'approve');
assert.equal((await ok(book,'c')).notes[0].id,reportNote.id);
await remove('b',reportNote);reports=(await ok('/api/moderation','a')).reports;assert.match(reports.find(r=>r.target_id===reportNote.id).content,/A kind note/,'Reported evidence survives ordinary removal');
// Standalone test of birthday delegate; combined birthday migration has its own fixture.
if(!(await env.pg.query("SELECT to_regprocedure('jourstory.birthday_wish_eligible(text,text)') IS NOT NULL AS installed")).rows[0].installed){
 await env.pg.exec("CREATE FUNCTION jourstory.birthday_wish_eligible(text,text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT true$$;");
 assert.equal((await ok(book+'?kind=birthday','b')).birthday,true);
 const wish=await send('b',{kind:'birthday',text:'Happy birthday',sticker:'cake'});
 assert.equal((await req(book,'b','POST',{kind:'birthday',text:'Again',reviewed:true})).status,409);
 await act('a',wish,'approve');
 await env.pg.exec('DROP FUNCTION jourstory.birthday_wish_eligible(text,text)');
 assert.equal((await req(book+'?kind=birthday','b')).status,403);
 assert.ok((await ok(book,'c')).notes.some(x=>x.id===wish.id&&x.kind==='birthday'),'Approved wish remains after birthday sharing eligibility changes');
 await remove('a',wish);
}
// Rate cap includes non-pending notes and removals, not only current rows.
for(let i=0;i<10;i++){const res=await req(book,'b','POST',{text:'Another',reviewed:true});if(res.status===429)break;assert.equal(res.status,201);await remove('b',res.d)}
assert.equal((await req(book,'b','POST',{text:'More',reviewed:true})).status,429);
// Expiry, owner opt-out, and pair revocation.
const exp=await send('c');await env.pg.query('UPDATE guestbook_notes SET expires=$1,created=$2 WHERE id=$3',[Date.now()-1,Date.now()-10000,exp.id]).catch(async()=>{await env.pg.query('UPDATE guestbook_notes SET expires=$1 WHERE id=$2',[Date.now()+1,exp.id]);});
await new Promise(r=>setTimeout(r,5));await guestbookCleanup(env.DB);
assert.ok(!(await ok(book,'a')).notes.some(x=>x.id===exp.id));
const q=await send('c');await act('a',q,'approve');
await ok('/api/guestbooks/withdraw','a','POST',{confirmed:true});assert.equal((await ok(pref,'a')).enabled,false);assert.equal((await req(book,'c')).status,404);
assert.equal((await env.pg.query('SELECT count(*) AS n FROM guestbook_notes WHERE owner=$1',[a.id])).rows[0].n,0);
await enable();const q2=await send('c');await act('a',q2,'approve');
await ok('/api/connection/'+c.id,'a','POST',{action:'remove'});assert.equal((await env.pg.query('SELECT count(*) AS n FROM guestbook_notes WHERE id=$1',[q2.id])).rows[0].n,0);
await follow('c','a',c,a);const q3=await send('c');await ok('/api/privacy-pause','a','POST',{active:true});
assert.equal((await env.pg.query('SELECT count(*) AS n FROM guestbook_notes WHERE id=$1',[q3.id])).rows[0].n,0);
assert.equal((await env.pg.query('SELECT count(*) AS n FROM guestbook_preferences WHERE owner=$1',[a.id])).rows[0].n,0);
await ok('/api/privacy-pause','a','POST',{active:false});await enable();
const q4=await send('c');await ok('/api/account','c','DELETE',{confirm:'DELETE'});
assert.equal((await env.pg.query('SELECT count(*) AS n FROM guestbook_notes WHERE id=$1',[q4.id])).rows[0].n,0);
// Fill the hard cap through trusted synthetic rows; ordinary writes cannot
// bypass this count or the database guard. Each fixture note is approved.
for(let i=0;i<30;i++){
 const id=crypto.randomUUID(),t=Date.now();
 await env.pg.query('INSERT INTO guestbook_notes(id,owner,writer,body,created,expires) VALUES($1,$2,$3,$4,$5,$6)',[id,a.id,b.id,'Fixture '+i,t,t+604800000]);
 await env.pg.query('UPDATE guestbook_notes SET approved_at=$1,expires=$2 WHERE id=$3',[t,t+180*86400000,id]);
}
assert.equal((await req(book,'b','POST',{text:'Overflow',reviewed:true})).status,409);
let capped=false;try{const t=Date.now();await env.pg.query('INSERT INTO guestbook_notes(id,owner,writer,body,created,expires) VALUES($1,$2,$3,$4,$5,$6)',[crypto.randomUUID(),a.id,b.id,'Overflow',t,t+604800000])}catch{capped=true}assert(capped,'DB trigger enforces cap');
await ok('/api/guestbooks/withdraw','a','POST',{confirmed:true});
const access=(await env.pg.query("SELECT relrowsecurity,has_table_privilege('anon','jourstory.guestbook_notes','SELECT') AS anon_read,has_table_privilege('authenticated','jourstory.guestbook_notes','INSERT') AS auth_write FROM pg_class WHERE oid='jourstory.guestbook_notes'::regclass")).rows[0];assert.deepEqual(access,{relrowsecurity:true,anon_read:false,auth_write:false});
console.log('Verified guestbook default off, mutual/viewer/pending privacy, approval/reject/withdraw, writer identity minimization, reporting and moderation appeal to pending, birthday delegate/duplicate lock, rate/pending/expiry, opt-out/unfollow/pause/account deletion and export/RLS.');
await env.pg.close();
