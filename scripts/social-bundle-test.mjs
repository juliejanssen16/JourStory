import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),policy={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=';
async function req(path,a,method='GET',d){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(d)}),env,a?{id:a,email:a==='a'?'owner@example.test':a+'@example.test',emailConfirmed:true}:null);return {status:r.status,data:r.headers.get('content-type')?.includes('application/json')?await r.json():null}}
const ok=async(...x)=>{const r=await req(...x);assert.ok(r.status<300,JSON.stringify(r));return r.data};
const make=async a=>(await ok('/api/profile',a,'POST',{handle:'bundle_'+a,display_name:'Fixture '+a,...policy})).profile;
try{
 const a=await make('a'),b=await make('b'),c=await make('c'),d=await make('d');
 async function follow(x,y,p,q){const code=(await ok('/api/connection-code',y,'POST',{action:'generate'})).code;await ok('/api/follow/'+q.id,x,'POST',{active:true,code});await ok('/api/connection/'+p.id,y,'POST',{action:'approve'});}
 await follow('b','a',b,a);await follow('c','b',c,b);await follow('d','b',d,b);await follow('d','a',d,a);
 await env.pg.query("UPDATE signup_control SET mode='invite',controller_reviewed_at=1,controller_review_version=policy_version,safety_checked_at=$1 WHERE slot=1",[Date.now()]);
 const p=await ok('/api/posts','a','POST',{text:'Private #bundlepicture',photos:[{photo:png,alt:'First'},{photo:png,alt:'Second'}],privacyReviewed:true,audience:'followers',audienceConfirmed:true});
 const quote=await ok('/api/post/'+p.id+'/quote-repost','b','POST',{text:'Quote #bundlequote',revision:1,privacyReviewed:true,audienceReviewed:true});
 const topic=async(actor,tag)=>(await ok('/api/topics?tag='+tag,actor)).posts;
 assert.ok((await topic('d','bundlepicture')).find(x=>x.id===p.id).photos.length===2);
 assert.ok((await topic('d','bundlequote')).find(x=>x.id===quote.id).quote.id===p.id);
 assert.equal((await topic('c','bundlepicture')).length,0);
 assert.equal((await topic('c','bundlequote')).length,0);
 assert.equal((await req('/media/carousel/2/'+p.id,'c')).status,404);
 assert.equal((await req('/media/carousel/2/'+p.id,'d')).status,200);
 assert.equal((await req('/api/teen-safe/posts','a','POST',{id:p.id,requested:true})).status,409);
 assert.equal((await req('/api/teen-safe/posts','b','POST',{id:quote.id,requested:true})).status,409);
 await ok('/api/connection/'+d.id,'a','POST',{action:'remove'});
 assert.equal((await topic('d','bundlequote')).length,0);assert.equal((await req('/media/carousel/2/'+p.id,'d')).status,404);
 await ok('/api/post/'+p.id,'a','DELETE');
 assert.equal((await topic('b','bundlequote')).length,0);
 console.log('Combined feature test passed: carousel, quote, hashtag feed, source visibility and protected safe review gates.');
}finally{await env.pg.close()}
