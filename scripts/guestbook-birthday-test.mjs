import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),policy={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
const ident=a=>a?{id:a,email:a==='a'?'owner@example.test':a+'@example.test',emailConfirmed:true}:null;
async function req(path,a,method='GET',d){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(d??{})}),env,ident(a));return {status:r.status,data:await r.json()}}
const ok=async(...x)=>{const r=await req(...x);assert.ok(r.status<300,JSON.stringify(r));return r.data};
const make=async a=>(await ok('/api/profile',a,'POST',{handle:'gbbirthday_'+a,display_name:'Test '+a,...policy})).profile;const a=await make('a'),b=await make('b'),c=await make('c'),d=await make('d');
async function follow(x,y,p,q){const code=(await ok('/api/connection-code',y,'POST',{action:'generate'})).code;await ok('/api/follow/'+q.id,x,'POST',{active:true,code});await ok('/api/connection/'+p.id,y,'POST',{action:'approve'});}
for(const [x,y,p,q] of [['a','b',a,b],['b','a',b,a],['a','c',a,c],['c','a',c,a],['d','a',d,a]])await follow(x,y,p,q);
await env.pg.query("UPDATE signup_control SET mode='invite',max_accounts=250,controller_reviewed_at=1,controller_review_version=policy_version,safety_checked_at=$1 WHERE slot=1",[Date.now()]);
const gb='/api/guestbooks/'+a.id, wish={text:'Happy birthday!',sticker:'cake',kind:'birthday',reviewed:true};
assert.ok((await req(gb,'b','POST',wish)).status>=400);
await ok('/api/guestbooks/preference','a','POST',{enabled:true,reviewed:true});
assert.ok((await req(gb,'b','POST',wish)).status>=400);
const today=(await env.pg.query('SELECT extract(month from birthday_local_date()) AS month,extract(day from birthday_local_date()) AS day')).rows[0];
const {version}=await ok('/api/birthday','a');await ok('/api/birthday','a','POST',{...today,month:Number(today.month),day:Number(today.day),share:true,reviewed:true,version});
assert.equal((await ok('/api/person/'+a.id,'b')).birthday.canWish,true);
assert.ok((await req(gb,'d','POST',wish)).status>=400);
assert.equal((await ok(gb+'?kind=birthday','b')).birthday,true);
const n=await ok(gb,'b','POST',wish);assert.equal(n.pending,true);
assert.ok((await req(gb,'b','POST',wish)).status>=400);
assert.ok((await ok(gb,'a')).notes.some(x=>x.id===n.id));assert.ok((await ok(gb,'b')).notes.some(x=>x.id===n.id));assert.ok(!(await ok(gb,'c')).notes.some(x=>x.id===n.id));assert.ok((await req(gb,'d')).status>=400);
await ok('/api/guestbook-notes/'+n.id,'a','POST',{action:'approve',reviewed:true});assert.ok((await ok(gb,'c')).notes.some(x=>x.id===n.id&&x.kind==='birthday'));
await ok('/api/birthday/withdraw','a','POST',{confirm:true});assert.equal((await ok('/api/person/'+a.id,'c')).birthday,null);assert.ok((await req(gb,'c','POST',wish)).status>=400);assert.ok((await ok(gb,'c')).notes.some(x=>x.id===n.id));
await ok('/api/guestbook-notes/'+n.id,'b','DELETE');assert.ok(!(await ok(gb,'a')).notes.some(x=>x.id===n.id));
await env.pg.close();console.log('Verified integrated opt-in birthday wishes, mutual-only audience, pending approval, same-day duplicate prevention, withdrawal and author deletion.');
