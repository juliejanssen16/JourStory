import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
import {voiceDecode,voiceCleanup} from '../supabase/functions/jourstory/voice-notes.js';
const env=await makeEnv(),policy={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
const ident=a=>a?{id:a,email:a==='a'?'owner@example.test':a+'@example.test',emailConfirmed:true}:null;
async function req(path,a,method='GET',d){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(d)}),env,ident(a));return {status:r.status,data:r.headers.get('content-type')?.includes('audio/wav')?await r.arrayBuffer():await r.json()}}
const ok=async(...x)=>{const r=await req(...x);assert.ok(r.status<300,JSON.stringify(r));return r.data};
const make=async a=>(await ok('/api/profile',a,'POST',{handle:'test_'+a,display_name:'Test '+a,...policy})).profile;const a=await make('a'),b=await make('b'),c=await make('c'),d=await make('d');
async function follow(x,y,p,q){const code=(await ok('/api/connection-code',y,'POST',{action:'generate'})).code;await ok('/api/follow/'+q.id,x,'POST',{active:true,code});await ok('/api/connection/'+p.id,y,'POST',{action:'approve'});}
for(const [x,y,p,q] of [['b','a',b,a],['a','b',a,b],['c','a',c,a],['a','c',a,c]])await follow(x,y,p,q);
function wav(count=1600){const out=Buffer.alloc(44+count*2);out.write('RIFF',0);out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(16000,24);out.writeUInt32LE(32000,28);out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(out.length-44,40);return out;}
const data=buf=>'data:audio/wav;base64,'+buf.toString('base64'),voice=data(wav());
assert.equal(voiceDecode(voice).durationMs,100);assert.equal(voiceDecode(data(wav(480000))).durationMs,30000);assert.throws(()=>voiceDecode(data(wav(480001))));
const malformed=wav();malformed.writeUInt16LE(2,22);assert.throws(()=>voiceDecode(data(malformed)));assert.throws(()=>voiceDecode(data(Buffer.concat([wav(),Buffer.from([1,2])]))));assert.throws(()=>voiceDecode('data:audio/webm;base64,AAAA'));
const share={text:'',voice,voiceReviewed:true,privacyReviewed:true,audience:'selected',recipients:[b.id],audienceConfirmed:true};
assert.equal((await req('/api/posts','a','POST',share)).status,400);
await env.pg.query("UPDATE signup_control SET mode='invite',max_accounts=250,controller_reviewed_at=1,controller_review_version=policy_version,safety_checked_at=$1 WHERE slot=1",[Date.now()]);
assert.equal((await req('/api/posts','a','POST',share)).status,400);
assert.equal((await req('/api/voice/owner','b','POST',{enabled:true,reviewed:true,monitor:true})).status,403);
await ok('/api/voice/owner','a','POST',{enabled:true,reviewed:true,monitor:true});
assert.equal((await req('/api/posts','a','POST',{...share,voiceReviewed:false})).status,400);
const post=(await ok('/api/posts','a','POST',share)).id;
const route='/api/collab-posts/'+post;
assert.equal((await ok(route,'a')).hasVoice,true);
assert.deepEqual((await ok(route,'a')).candidates.map(x=>x.id),[b.id]);
const inv=await ok(route,'a','POST',{action:'invite',peer:b.id,revision:1,reviewed:true});
assert.equal((await ok(route,'b')).hasVoice,true);
const original=(await ok('/api/post/'+post,'b')).post;assert.ok(original.voice);assert.equal(original.body,'');
assert.equal((await ok('/media/voice/'+original.voice.id,'b')).byteLength,wav().length);
assert.equal((await req('/media/voice/'+original.voice.id,'c')).status,404);
await ok(route,'b','POST',{action:'accept',inviteId:inv.id,revision:1,reviewed:true});
assert.equal((await ok('/api/post/'+post,'a')).post.collaboration.id,b.id);
assert.equal((await req('/api/post/'+post,'c')).status,404);
await ok('/api/voice/owner','a','POST',{enabled:false});
assert.equal((await req(route,'b')).status,404);
assert.equal((await req('/media/voice/'+original.voice.id,'b')).status,404);
assert.equal((await ok('/api/post/'+post,'a')).post.collaboration,null);
await ok('/api/voice/owner','a','POST',{enabled:true,reviewed:true,monitor:true});
// A caption revision always detaches approval; the unchanged voice asset remains.
await ok('/api/post/'+post+'/edit','a','POST',{text:'Edited voice caption',privacyReviewed:true,confirmEdit:true,revision:1});
let after=(await ok('/api/post/'+post,'a')).post;assert.equal(after.collaboration,null);assert.equal(after.voice.id,original.voice.id);
assert.equal((await env.pg.query('SELECT count(*) AS n FROM post_collaborations WHERE post=$1',[post])).rows[0].n,0);
const re=await ok(route,'a','POST',{action:'invite',peer:b.id,revision:2,reviewed:true});await ok(route,'b','POST',{action:'accept',inviteId:re.id,revision:2,reviewed:true});
await ok('/api/post/'+post,'a','DELETE');assert.equal((await env.pg.query('SELECT count(*) AS n FROM post_collaborations WHERE post=$1',[post])).rows[0].n,0);
assert.equal((await req('/media/voice/'+original.voice.id,'b')).status,404);
await env.pg.close();console.log('Verified integrated voice-only collaboration preview, selected audience, audio pause, exact revision detachment, reacceptance and deletion.');
