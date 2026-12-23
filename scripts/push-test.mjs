import assert from 'node:assert/strict';
import webpush from 'web-push';
import {handler} from '../supabase/functions/jourstory/core.js';
import {pushEndpoint,pushClaim,pushCleanup,pushSendOne} from '../supabase/functions/jourstory/push.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),version='2026-12-22-safety-5',terms={version,ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
async function req(path,actor=null,method='GET',data){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data||{})}),env,actor?{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true}:null);return {status:r.status,d:await r.json()}}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.d};
async function create(actor){return (await ok('/api/profile',actor,'POST',{handle:'push_'+actor,display_name:'Push '+actor,...terms})).profile;}
const a=await create('a'),b=await create('b'),c=await create('c');
assert.equal((await req('/api/push/status')).status,401);
assert.equal((await ok('/api/push/status','a')).available,false);
const keys=webpush.generateVAPIDKeys();
Object.assign(env,{PUSH_READY:'1',PUSH_PUBLIC_KEY:keys.publicKey,PUSH_PRIVATE_KEY:keys.privateKey,PUSH_STORAGE_KEY:'b'.repeat(64)});
await env.pg.query("UPDATE signup_control SET mode='invite' WHERE slot=1");
for(const url of ['http://127.0.0.1/test','https://fcm.googleapis.com.evil.test/fcm/send/abc','https://fcm.googleapis.com@evil.test/fcm/send/abc','https://fcm.googleapis.com/other','https://web.push.apple.com:444/abc','https://fcm.googleapis.com/fcm/send/abc#x'])assert.equal(pushEndpoint(url),null,url);
for(const url of ['https://fcm.googleapis.com/fcm/send/abc:xyz','https://updates.push.services.mozilla.com/wpush/v2/abc','https://web.push.apple.com/abcdef','https://wns2.notify.windows.com/?token=abc'])assert.equal(pushEndpoint(url),url);
async function makeSub(token){const receiver=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const p256dh=Buffer.from(await crypto.subtle.exportKey('raw',receiver.publicKey)).toString('base64url');return {endpoint:'https://fcm.googleapis.com/fcm/send/'+token,keys:{auth:Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),p256dh}};}
const aSub=await makeSub('synthetic-a'),bSub=await makeSub('synthetic-b'),cSub=await makeSub('synthetic-c');
const pref={consent:true,version:'2026-12-23-device-1',categories:['messages','comments','reactions','connections','edits']},persistent={...pref,version:'2026-12-23-device-2',keepEnabled:true};
assert.equal((await req('/api/push/subscribe','a','POST',{...pref,consent:false,subscription:aSub})).status,400);
assert.equal((await req('/api/push/subscribe','a','POST',{...pref,subscription:{...aSub,endpoint:'https://example.test/secret'}})).status,400);
const aDevice=await ok('/api/push/subscribe','a','POST',{...pref,subscription:aSub});
assert.ok(aDevice.expires>Date.now()&&aDevice.expires<=Date.now()+30*86400000);
assert.equal(aDevice.consentVersion,pref.version);
assert.equal((await req('/api/push/subscribe','a','POST',{...persistent,keepEnabled:false,subscription:aSub})).status,400);
assert.equal((await req('/api/push/subscribe','a','POST',{...pref,keepEnabled:true,subscription:aSub})).status,400);
const {expires:legacyStill}= (await ok('/api/push/status','a')).devices[0];
assert.equal(legacyStill,aDevice.expires,'stale/incomplete consent must leave previous date untouched');
assert.equal((await ok('/api/push/status','a')).version,persistent.version);
await assert.rejects(env.pg.query('UPDATE push_devices SET expires=NULL WHERE id=$1',[aDevice.id]),/check constraint/i);

assert.equal((await req('/api/push/subscribe','b','POST',{...pref,subscription:aSub})).status,409);
const bDevice=await ok('/api/push/subscribe','b','POST',{...pref,categories:['messages'],subscription:bSub});
const cDevice=await ok('/api/push/subscribe','c','POST',{...pref,subscription:cSub});
const aStatus=await ok('/api/push/status','a');assert.equal(aStatus.devices.length,1);assert.equal(aStatus.devices[0].id,aDevice.id);assert.ok(!JSON.stringify(aStatus).includes(aSub.endpoint));
const cipher=(await env.pg.query('SELECT subscription_cipher FROM push_devices WHERE id=$1',[aDevice.id])).rows[0].subscription_cipher;assert.ok(!cipher.includes('synthetic-a'));assert.ok(!cipher.includes(aSub.keys.auth));
assert.equal((await ok('/api/push/status','b')).devices[0].id,bDevice.id);
await ok('/api/push/withdraw','b','POST',{id:aDevice.id});assert.equal((await ok('/api/push/status','a')).devices.length,1);
assert.equal((await req('/api/push/test','b','POST',{id:aDevice.id})).status,404);
await ok('/api/push/test','a','POST',{id:aDevice.id});assert.equal((await pushClaim(env,version)).length,0,'ordinary dispatcher cannot consume a self-test');const trial=await pushClaim(env,version,aDevice.id);assert.equal(trial.length,1);assert.equal(trial[0].id,aDevice.id);assert.equal(trial[0].payload.test,true);
const transport=await pushSendOne(trial[0],env,(...args)=>webpush.generateRequestDetails(...args),async(url,request)=>{assert.equal(url,aSub.endpoint);assert.equal(request.headers.get('content-length'),null);assert.equal(request.headers.get('topic'),null,'no optional Apple topic header');assert.equal(request.redirect,'error');assert.ok(request.body instanceof Uint8Array);return new Response(null,{status:201})});
assert.equal(transport.ok,true);assert.equal(transport.status,201);
const rejected=await pushSendOne(trial[0],env,(...args)=>webpush.generateRequestDetails(...args),async()=>Response.json({reason:'BadJwtToken',private:'do not surface'},{status:403}));assert.deepEqual(rejected,{ok:false,status:403,reason:'BadJwtToken',retryAfter:null});
const appleRejected=await pushSendOne(trial[0],env,(...args)=>webpush.generateRequestDetails(...args),async()=>Response.json({reason:'BadWebPushTopic'},{status:400}));assert.equal(appleRejected.reason,'BadWebPushTopic');
const connection=await pushSendOne(trial[0],env,()=>{throw new Error('private data')},async()=>{throw Error('must not fetch')});assert.equal(connection.reason,'EncryptionFailed');
assert.equal((await req('/api/push/test','a','POST',{id:aDevice.id})).status,429);
await env.pg.query('UPDATE push_devices SET last_sent=0');
const exp=await ok('/api/export','a');assert.equal(exp.pushDevices.length,1);assert.ok(!JSON.stringify(exp.pushDevices).includes('cipher'));
async function follow(from,to,source,target){const code=(await ok('/api/connection-code',to,'POST',{action:'generate'})).code;await ok('/api/follow/'+target.id,from,'POST',{active:true,code});}
await follow('b','a',b,a);let out=await pushClaim(env,version);assert.equal(out.length,1);assert.equal(out[0].id,aDevice.id);assert.equal(out[0].payload.route,'connections');assert.equal(out[0].payload.badge,1);assert.deepEqual(Object.keys(out[0].payload).sort(),['badge','route','v']);
const details=webpush.generateRequestDetails(out[0].subscription,JSON.stringify(out[0].payload),{vapidDetails:{subject:'mailto:jourhelp@icloud.com',publicKey:keys.publicKey,privateKey:keys.privateKey},TTL:60,urgency:'normal',contentEncoding:'aes128gcm',topic:'jourstory'});
assert.equal(details.endpoint,aSub.endpoint);assert.equal(details.headers['Content-Encoding'],'aes128gcm');assert.ok(!details.body.includes(Buffer.from('connections')));assert.ok(details.headers.Authorization);
assert.equal((await pushClaim(env,version)).length,0,'at most once');
await ok('/api/connection/'+b.id,'a','POST',{action:'approve'});assert.equal((await pushClaim(env,version)).length,0,'b opted out of connections');
await follow('a','b',a,b);await ok('/api/connection/'+a.id,'b','POST',{action:'approve'});await pushClaim(env,version);
// Comments/replies, post likes and comment reactions use the selected category.
const post=(await ok('/api/posts','a','POST',{text:'Synthetic post',privacyReviewed:true,audience:'followers',audienceConfirmed:true})).id;
await env.pg.query('UPDATE push_devices SET last_sent=0');
const comment=(await ok('/api/post/'+post+'/comments','b','POST',{text:'Synthetic comment',privacyReviewed:true})).id;
let social=await pushClaim(env,version);assert.equal(social.length,1);assert.equal(social[0].id,aDevice.id);assert.equal(social[0].payload.route,'activity');
await env.pg.query('UPDATE push_devices SET last_sent=0');
await ok('/api/post/'+post+'/like','b','POST',{active:true});social=await pushClaim(env,version);assert.equal(social.length,1);assert.equal(social[0].id,aDevice.id);
await env.pg.query('UPDATE push_devices SET last_sent=0');
await ok('/api/comment/'+comment+'/reaction','a','POST',{emoji:'❤️'});assert.equal((await pushClaim(env,version)).length,0,'b opted out of reactions');
const bPersistent=await ok('/api/push/subscribe','b','POST',{...persistent,subscription:bSub});
assert.equal(bPersistent.id,bDevice.id,'upgrade keeps the same device');
assert.equal(bPersistent.expires,null);
assert.equal(bPersistent.consentVersion,persistent.version);
assert.equal((await req('/api/push/subscribe','b','POST',{...pref,subscription:bSub})).status,409,'stale client cannot overwrite persistent choice');
assert.equal((await ok('/api/push/status','b')).devices[0].expires,null);
assert.equal((await ok('/api/export','b')).pushDevices[0].expires,null);
await env.pg.query('UPDATE push_devices SET consent_at=0 WHERE profile_id=$1',[b.id]);
await pushCleanup(env);
assert.equal((await ok('/api/push/status','b')).devices[0].expires,null,'elapsed time alone does not remove a persistent subscription');
const c2=(await ok('/api/post/'+post+'/comments','b','POST',{text:'Second comment',privacyReviewed:true})).id;
await pushClaim(env,version);await env.pg.query('UPDATE push_devices SET last_sent=0');
await ok('/api/comment/'+c2+'/reaction','a','POST',{emoji:'😊'});social=await pushClaim(env,version);assert.equal(social.length,1);assert.equal(social[0].id,bDevice.id);
await ok('/api/activity/read','b','POST',{});
await env.pg.query('UPDATE push_devices SET last_sent=0');
await ok('/api/post/'+post+'/edit','a','POST',{text:'Edited synthetic post',revision:1,confirmEdit:true,privacyReviewed:true});
const editPush=await pushClaim(env,version);assert.equal(editPush.length,1);assert.equal(editPush[0].id,bDevice.id);assert.equal(editPush[0].payload.route,'activity');assert.deepEqual(Object.keys(editPush[0].payload).sort(),['badge','route','v']);
await ok('/api/activity/read','b','POST',{});

await env.pg.query('UPDATE dm_control SET enabled=true,reviewed_at=1 WHERE slot=1');
await env.pg.query('UPDATE profiles SET dm_enabled=true');
await env.pg.query('UPDATE push_devices SET last_sent=0');
await ok('/api/dm/'+b.id,'a','POST',{text:'Synthetic confidential message',privacyReviewed:true});
out=await pushClaim(env,version);assert.equal(out.length,1);assert.equal(out[0].id,bDevice.id);assert.equal(out[0].payload.route,'messages');assert.equal(out[0].payload.badge,(await ok('/api/push/status','b')).counts.total);assert.ok(!JSON.stringify(out[0].payload).includes('confidential'));
assert.equal((await ok('/api/push/status','b')).counts.messages,1);
// Reading clears counts; a queued message read before dispatch never generates a push.
let chat=await ok('/api/dm/'+a.id,'b');await ok('/api/dm/'+a.id+'/read','b','POST',{ids:chat.messages.map(m=>m.id)});
assert.equal((await ok('/api/push/status','b')).counts.messages,0);
await env.pg.query('UPDATE push_devices SET last_sent=0');
await ok('/api/dm/'+b.id,'a','POST',{text:'Already read',privacyReviewed:true});chat=await ok('/api/dm/'+a.id,'b');await ok('/api/dm/'+a.id+'/read','b','POST',{ids:chat.messages.map(m=>m.id)});assert.equal((await pushClaim(env,version)).length,0);
// Revoke before dispatch and preserve other members' subscriptions.
await ok('/api/dm/'+b.id,'a','POST',{text:'Revoked',privacyReviewed:true});await ok('/api/push/withdraw','b','POST',{all:true});assert.equal((await pushClaim(env,version)).length,0);
await ok('/api/push/subscribe','b','POST',{...persistent,subscription:bSub});
await env.pg.query('UPDATE push_devices SET last_sent=0');
await ok('/api/dm/'+b.id,'a','POST',{text:'Blocked',privacyReviewed:true});await ok('/api/block/'+a.id,'b','POST',{active:true});assert.equal((await pushClaim(env,version)).length,0,'blocked actors never create push deliveries');
// Profile privacy pause erases subscriptions and pending signals.
await ok('/api/push/subscribe','c','POST',{...persistent,subscription:cSub});
await ok('/api/privacy-pause','c','POST',{active:true});assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM push_devices WHERE profile_id=$1',[c.id])).rows[0].n,0);
await ok('/api/push/withdraw','c','POST',{all:true}); // withdrawal works even paused
await env.pg.query('UPDATE push_devices SET consent_at=0,expires=1 WHERE profile_id=$1',[a.id]);await pushCleanup(env);assert.equal((await ok('/api/push/status','a')).devices.length,0);
assert.equal((await ok('/api/push/status','b')).devices[0].expires,null,'legacy expiry does not remove persistent device');
await ok('/api/account','b','DELETE',{confirm:'DELETE'});assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM push_devices WHERE profile_id=$1',[b.id])).rows[0].n,0);
await env.pg.close();
console.log('Verified push opt-in, legacy expiry and explicit persistent consent, stale-client rejection, endpoint allowlist, encrypted registration, ownership, private minimal payload, Web Push request encryption, mutual DMs, unread badges, read/withdraw/block/pause/expiry/deletion and one-time delivery.');
