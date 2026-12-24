import assert from 'node:assert/strict';
import webpush from 'web-push';
import {handler} from '../supabase/functions/jourstory/core.js';
import {pushClaim,pushPrepareForDelivery} from '../supabase/functions/jourstory/push.js';
import {renewalSummary,renewalOwner,queueRenewalReminder,renewalMarkClaimed} from '../supabase/functions/jourstory/protected-renewal.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),version='2026-12-22-safety-5',ownerAuth='80000000-0000-4000-8000-000000000090',nonOwner='80000000-0000-4000-8000-000000000091',teen='80000000-0000-4000-8000-000000000092';
async function req(actor,path,method='GET',data){const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data||{})}),env,actor?{id:actor,email:actor===ownerAuth?'owner@example.test':'other@example.test',emailConfirmed:true}:null);return {status:r.status,data:await r.json()}}
const ok=async(...args)=>{const r=await req(...args);assert.ok(r.status<300,JSON.stringify(r));return r.data};
try{
 const keys=webpush.generateVAPIDKeys();Object.assign(env,{PUSH_READY:'1',PUSH_PUBLIC_KEY:keys.publicKey,PUSH_PRIVATE_KEY:keys.privateKey,PUSH_STORAGE_KEY:'a'.repeat(64),CRON_AUTHORIZED:true});
 const terms={version,ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
 const owner=(await ok(ownerAuth,'/api/profile','POST',{...terms,handle:'owner_fixture',display_name:'Owner'})).profile;
 await ok(nonOwner,'/api/profile','POST',{...terms,handle:'other_fixture',display_name:'Other'});
 await env.pg.query("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,'owner@example.test',now()),($2,'other@example.test',now()),($3,'teen@example.test',now())",[ownerAuth,nonOwner,teen]);
 await env.pg.query("UPDATE signup_control SET mode='invite',safety_checked_at=$1,registration_paused=false,community_paused=false WHERE slot=1",[Date.now()]);
 await env.pg.query("UPDATE protected_enrollment_control SET allow_social=true WHERE slot=1");
 await env.pg.query("INSERT INTO protected_invites(id,sponsor,status,expires_at) VALUES('fixture',$1,'claimed',now()+interval '1 day')",[owner.id]);
 await env.pg.query("INSERT INTO protected_enrollments(auth_id,invite_id,declared_age,declaration_version,declaration_text,requested_at,request_handle,request_name,review_decision) VALUES($1,'fixture',15,'test','test',now(),'teen_fixture','Teen fixture','approved')",[teen]);
 await env.pg.query("INSERT INTO protected_members(id,auth_id,handle,display_name) VALUES('fixture-teen',$1,'teen_fixture','Teen fixture')",[teen]);
 await env.pg.query("INSERT INTO protected_age_proofs(auth_id,age,guardian_confirmed,method,reviewer,confirmation_statement,expires) VALUES($1,15,true,'owner-confirmed-in-person',$2,'fixture',now()+interval '25 hours')",[teen,owner.id]);
 assert.equal((await renewalOwner(env.DB,env,version)).id,owner.id);
 const summary=await renewalSummary(env.DB);assert.equal(summary.due,0);assert.equal(summary.overdue,0);assert.equal((await ok(nonOwner,'/api/push/status')).ownerRenewal,undefined);
 const receiver=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const p256dh=Buffer.from(await crypto.subtle.exportKey('raw',receiver.publicKey)).toString('base64url');
 const sub={endpoint:'https://fcm.googleapis.com/fcm/send/renewal-fixture',keys:{auth:Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),p256dh}};
 const pref={subscription:sub,categories:['renewals'],consent:true,version:'2026-12-23-device-2',keepEnabled:true};
 assert.equal((await req(nonOwner,'/api/push/subscribe','POST',pref)).status,400);
 await queueRenewalReminder(env,version);assert.equal((await pushClaim(env,version)).length,0);
 const device=await ok(ownerAuth,'/api/push/subscribe','POST',pref);
 await env.pg.query("UPDATE protected_age_proofs SET expires=now()+interval '23 hours' WHERE auth_id=$1",[teen]);
 assert.equal((await ok(ownerAuth,'/api/push/status')).ownerRenewal.due,1);
 const maintenance=await req(null,'/api/maintenance-job','POST',{});assert.equal(maintenance.status,200,JSON.stringify(maintenance));await queueRenewalReminder(env,version);
 const claimed=await pushClaim(env,version);assert.equal(claimed.length,1);const item=claimed[0];assert.equal(item.id,device.id);assert.equal(item.renewalEvent,true);assert.equal(item.payload.kind,'teen-renewal');assert.equal(item.payload.route,'moderation');assert.doesNotMatch(JSON.stringify(item.payload),/teen@example|fixture-teen|teen_fixture|Teen fixture/);
 assert.ok(await pushPrepareForDelivery(item,env,version));
 // Only provider acceptance marks this cycle notified; subsequent maintenance won't create another.
 await renewalMarkClaimed(env.DB);await queueRenewalReminder(env,version);assert.equal((await pushClaim(env,version)).length,0);
 const list=await ok(ownerAuth,'/api/moderation/teen-enrollment');assert.ok(list.accounts[0].current_proof_expires);
 const next=new Date(Date.now()+14*86400000).toISOString().slice(0,10);
 const decision={authId:teen,action:'approve',confirmAge:15,inPersonConfirmed:true,samePerson:true,guardianConfirmed:true,expiryConfirmed:true,expiresDate:next};
 assert.equal((await req(ownerAuth,'/api/moderation/teen-enrollment','POST',{...decision,guardianConfirmed:false})).status,409);
 assert.equal((await req(ownerAuth,'/api/moderation/teen-enrollment','POST',decision)).status,200);
 assert.equal((await ok(teen,'/api/me')).protectedActive,true);assert.equal((await renewalSummary(env.DB)).due,0);
 await env.pg.query("UPDATE protected_age_proofs SET checked_at=now()-interval '2 days',expires=now()-interval '1 minute' WHERE auth_id=$1",[teen]);
 assert.equal((await renewalSummary(env.DB)).overdue,1);assert.equal((await ok(teen,'/api/me')).protectedActive,false);
 console.log('Owner-only renewal summary and opt-in category, one generic push before deadline, reminder deduplication, renewal without re-enrollment, no automatic extension.');
}finally{await env.pg.close()}
