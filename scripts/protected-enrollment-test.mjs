import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv();
const E='https://jourstory.test';
const terms={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
const req=async (actor,path,method='GET',data={})=>{
 const r=await handler(new Request(E+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':E},body:method==='GET'?undefined:JSON.stringify(data)}),env,actor===null?null:{id:actor,email:actor==='a'?'owner@example.test':actor+'@example.test',emailConfirmed:true});
 return {status:r.status,data:await r.json()};
};
try{
 const create=await req('a','/api/profile','POST',{...terms,handle:'adult_a',display_name:'Adult fixture',bio:''});assert.equal(create.status,200,JSON.stringify(create));
 const id=create.data.profile.id;
 const uuid='80000000-0000-4000-8000-000000000001';
 const makeEvent=(overrides={},email='synthetic-teen@example.test')=>({user:{id:uuid,email,app_metadata:{provider:'email'},user_metadata:{jourstory_account_kind:'teen',jourstory_declared_age:'16',jourstory_protected_version:'protected-2026-12-23.2',jourstory_age_declaration:true,jourstory_privacy_acknowledged:true,jourstory_terms_accepted:true,...overrides}}});
 const hook=async (meta,email)=>(await env.pg.query('SELECT public.jourstory_before_user_created($1::jsonb) AS result',[JSON.stringify(makeEvent(meta,email))])).rows[0].result;
 assert.equal((await hook()).error.http_code,403);
 assert.equal((await req('a','/api/teen-invites','POST',{action:'request'})).status,403);
 await env.pg.query("UPDATE protected_enrollment_control SET allow_requests=true,allow_signup=true,allow_social=true WHERE slot=1");
 await env.pg.query("UPDATE signup_control SET mode='invite',registration_paused=false,community_paused=false,safety_checked_at=$1,policy_version='2026-12-22-safety-5',controller_reviewed_at=$1,controller_review_version='2026-12-22-safety-5' WHERE slot=1",[Date.now()]);
 const b=await req('b','/api/profile','POST',{...terms,handle:'other_adult_b',display_name:'Other adult fixture',bio:''});assert.equal(b.status,200,JSON.stringify(b));
 const request=await req('b','/api/teen-invites','POST',{action:'request'});assert.equal(request.status,201,JSON.stringify(request));
 assert.equal((await req('b','/api/moderation/teen-invites','POST',{id:request.data.id,action:'approve'})).status,403);
 assert.equal((await req('a','/api/moderation/teen-invites','POST',{id:request.data.id,action:'approve'})).status,400);
 const expiry=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
 const issuedPayload={id:request.data.id,action:'approve',email:'synthetic-teen@example.test',age:16,inPersonConfirmed:true,expiryConfirmed:true,guardianConfirmed:false,expiresDate:expiry};
 assert.equal((await req('a','/api/moderation/teen-invites','POST',{...issuedPayload,age:15})).status,400);
 const approved=await req('a','/api/moderation/teen-invites','POST',issuedPayload);assert.equal(approved.status,200,JSON.stringify(approved));
 const token=approved.data.secret;assert.match(token,/^[0-9a-f]{64}$/);assert.ok(!JSON.stringify((await req('b','/api/teen-invites')).data).includes(token));
 assert.equal((await hook({jourstory_teen_invite:token,jourstory_declared_age:'14'})).error.http_code,400);
 assert.equal((await hook({jourstory_teen_invite:token,jourstory_age_declaration:false})).error.http_code,400);
 assert.equal((await hook({jourstory_teen_invite:token,jourstory_protected_version:'fake'})).error.http_code,400);
 assert.equal((await hook({jourstory_teen_invite:token},'wrong@example.test')).error.http_code,403);
 assert.deepEqual(await hook({jourstory_teen_invite:token}),{});
 assert.equal((await hook({jourstory_teen_invite:token})).error.http_code,409);
 assert.equal((await req(uuid,'/api/protected/enrollment')).data.declaredAge,16);
 assert.equal((await req(uuid,'/api/profile','POST',{...terms,handle:'bypass_adult',display_name:'No',bio:''})).status,403);
 
 await env.pg.query("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,'synthetic-teen@example.test',now())",[uuid]);
 const alerts=[];env.TEEN_ALERT_CONFIGURED=true;env.TEEN_ALERT_REQUESTED=id=>alerts.push(id);
 assert.equal((await req(uuid,'/api/protected/enrollment','POST',{username:'teen_fixture',displayName:'Fixture',informed:false})).status,400);
 assert.equal((await req(uuid,'/api/protected/enrollment','POST',{username:'teen_fixture',displayName:'Fixture',informed:true,pixels:null})).status,200);
 assert.deepEqual(alerts,[uuid]);
 assert.equal((await req(uuid,'/api/teen/feed')).status,403);
 const queue=await req('a','/api/moderation/teen-enrollment');assert.equal(queue.data.accounts[0].request_handle,'teen_fixture');assert.equal(queue.data.accounts[0].email,'synthetic-teen@example.test');
 assert.equal((await req('b','/api/moderation/teen-enrollment')).status,403);
 assert.equal((await req('a','/api/moderation/teen-enrollment','POST',{authId:uuid,action:'approve',confirmAge:16,inPersonConfirmed:false,samePerson:true})).status,409);
 assert.equal((await req('a','/api/moderation/teen-enrollment','POST',{authId:uuid,action:'approve',confirmAge:17,inPersonConfirmed:true,samePerson:true})).status,409);
 assert.equal((await req('a','/api/moderation/teen-enrollment','POST',{authId:uuid,action:'approve',confirmAge:16,inPersonConfirmed:true,samePerson:true})).status,200);
 assert.equal((await req(uuid,'/api/me')).data.protectedActive,true);
 assert.equal((await req(uuid,'/api/teen/feed')).status,200);
 assert.equal((await req(uuid,'/api/dm/anything','POST',{text:'No'})).status,403);
 assert.equal((await req('a','/api/moderation/teen-enrollment','POST',{authId:uuid,action:'revoke'})).status,200);
 assert.equal((await req(uuid,'/api/teen/feed')).status,403);
 // New invitations do not require a separate owner approval; they cannot create a social identity.
 const link=await req('b','/api/teen-invites','POST',{action:'create'});assert.equal(link.status,201,JSON.stringify(link));assert.match(link.data.secret,/^[a-f0-9]{64}$/);
 assert.equal((await req('b','/api/teen-invites')).data.invites[0].link_open,true);
 assert.ok(!JSON.stringify((await req('b','/api/teen-invites')).data).includes(link.data.secret));
 const uuid2='80000000-0000-4000-8000-000000000002';
 const event2=makeEvent({jourstory_teen_invite:link.data.secret,jourstory_declared_age:'15'},'synthetic-second@example.test');event2.user.id=uuid2;
 const hook2=async ()=>(await env.pg.query('SELECT public.jourstory_before_user_created($1::jsonb) AS result',[JSON.stringify(event2)])).rows[0].result;
 assert.deepEqual(await hook2(),{});
 assert.equal((await env.pg.query('SELECT count(*)::int AS n FROM protected_age_proofs WHERE auth_id=$1',[uuid2])).rows[0].n,0);
 assert.equal((await req(uuid2,'/api/me')).data.protectedActive,false);
 const adultExtras=async()=>{for(const path of ['/api/birthday','/api/birthday/today','/api/guestbooks/preference','/api/guestbooks/'+id,'/api/person/'+id])assert.equal((await req(uuid2,path)).status,403,path);for(const path of ['/api/birthday','/api/birthday/withdraw','/api/guestbooks/preference','/api/guestbooks/withdraw','/api/guestbooks/'+id])assert.equal((await req(uuid2,path,'POST',{enabled:true,reviewed:true,confirm:true,confirmed:true,share:true,month:12,day:23})).status,403,path);assert.equal((await req(uuid2,'/api/guestbook-notes/80000000-0000-4000-8000-000000000003','DELETE')).status,403);};
 await adultExtras();

 assert.ok(!(await req('a','/api/moderation/teen-enrollment')).data.accounts.some(a=>a.auth_id===uuid2));
 assert.equal((await req(uuid2,'/api/teen/feed')).status,403);
 assert.equal((await req(uuid2,'/api/profile','POST',{...terms,handle:'bypass2',display_name:'No',bio:''})).status,403);
 await env.pg.query("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,'synthetic-second@example.test',now())",[uuid2]);
 const decision={authId:uuid2,action:'approve',confirmAge:15,inPersonConfirmed:true,samePerson:true,guardianConfirmed:true,expiresDate:expiry,expiryConfirmed:true};
 assert.equal((await req('a','/api/moderation/teen-enrollment','POST',decision)).status,409);
 assert.equal((await req(uuid2,'/api/protected/enrollment','POST',{username:'teen_fixture2',displayName:'Fixture2',informed:true})).status,200);
 assert.equal((await req('b','/api/moderation/teen-enrollment','POST',decision)).status,403);
 assert.equal((await req('a','/api/moderation/teen-enrollment','POST',{...decision,guardianConfirmed:false})).status,409);
 assert.equal((await req('a','/api/moderation/teen-enrollment','POST',{...decision,expiryConfirmed:false})).status,409);
 assert.equal((await req('a','/api/moderation/teen-enrollment','POST',decision)).status,200);
 assert.equal((await req(uuid2,'/api/me')).data.protectedActive,true);
 await adultExtras();
 assert.equal((await req(uuid2,'/api/dm/'+id,'POST',{text:'No'})).status,403);
 event2.user.id='80000000-0000-4000-8000-000000000003';assert.equal((await hook2()).error.http_code,403);
 for(let i=0;i<6;i++)assert.equal((await req('a','/api/teen-invites','POST',{action:'create'})).status,201);
 assert.equal((await req('a','/api/teen-invites')).data.ownerUnlimited,true);
 assert.equal((await req('b','/api/teen-invites')).data.ownerUnlimited,false);
 // b already created an approved legacy invitation and a consumed new link.
 assert.equal((await req('b','/api/teen-invites','POST',{action:'create'})).status,201);
 assert.equal((await req('b','/api/teen-invites','POST',{action:'create'})).status,429);
 await env.pg.query("INSERT INTO auth.users SELECT gen_random_uuid() FROM generate_series(1,250)");
 assert.equal((await req('a','/api/teen-invites','POST',{action:'create'})).status,429);
 await env.pg.query("DELETE FROM auth.users WHERE email IS NULL");

 await env.pg.query("UPDATE protected_enrollment_control SET allow_requests=false,allow_signup=false,allow_social=false WHERE slot=1");

 const control=(await env.pg.query('SELECT allow_requests,allow_signup FROM protected_enrollment_control')).rows[0];assert.deepEqual(control,{allow_requests:false,allow_signup:false});
 await env.pg.query("INSERT INTO protected_invites(id,sponsor,status,expires_at) VALUES('fixture-invite',$1,'claimed',clock_timestamp()+interval '1 day')",[id]);
 await env.pg.query("INSERT INTO protected_enrollments(auth_id,invite_id,declared_age,declaration_version,declaration_text) VALUES('protected-a','fixture-invite',16,'protected-2026-12-23.2','I declare that I am 16 and understand this is not verification.')");
 const me=await req('protected-a','/api/me');assert.equal(me.data.protectedEnrollment,true);assert.equal(me.data.profile,null);assert.equal(me.data.registrationOpen,false);
 const own=await req('protected-a','/api/protected/enrollment');assert.equal(own.data.declaredAge,16);assert.equal(own.data.verifiedAge,false);assert.ok(Date.parse(own.data.acceptedAt)>0);
 assert.equal((await req('a','/api/protected/enrollment')).status,404);assert.equal((await req(null,'/api/protected/enrollment')).status,401);
 for(const path of ['/api/profile','/api/accept','/api/posts','/api/dm/'+id,'/api/groups','/api/art/import','/api/preferences/theme','/api/protected/activate'])assert.equal((await req('protected-a',path,'POST',{...terms,handle:'fake_adult',display_name:'Protected',privacyReviewed:true})).status,403,path);
 for(const path of ['/api/explore','/api/feed','/api/dm/'+id,'/media/avatar/'+id])assert.equal((await req('protected-a',path)).status,403,path);
 assert.equal((await req('protected-a','/api/export')).data.protectedEnrollment.declaredAge,16);
 assert.equal((await req('protected-a','/api/account','DELETE',{confirm:'WRONG'})).status,400);assert.equal((await req('protected-a','/api/account','DELETE',{confirm:'DELETE'})).data.protectedEnrollment,true);assert.equal((await req('protected-a','/api/profile','POST',{...terms,handle:'no_bypass',display_name:'No',bio:''})).status,403);
 await assert.rejects(env.pg.query("INSERT INTO profiles(id,auth_id,handle,display_name,created) VALUES('fake','protected-a','fake','Fake',1)"));
 await env.pg.query("INSERT INTO protected_invites(id,sponsor,status,expires_at) VALUES('fixture-invite2',$1,'claimed',clock_timestamp()+interval '1 day')",[id]);
 await assert.rejects(env.pg.query("INSERT INTO protected_enrollments(auth_id,invite_id,declared_age,declaration_version,declaration_text) VALUES('a','fixture-invite2',16,'test','test')"));
 await assert.rejects(env.pg.query("UPDATE protected_enrollments SET status='active' WHERE auth_id='protected-a'"));
 for(const table of ['protected_enrollment_control','protected_invites','protected_enrollments']){
  const r=(await env.pg.query("SELECT relrowsecurity,has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE') AS access FROM pg_class WHERE relname=$1",[table])).rows[0];assert.deepEqual(r,{relrowsecurity:true,access:false});
 }
 console.log('Protected enrollment: production handler and DB reject legacy adult access, cross-account proof reading, and activation.');
}finally{await env.pg.close()}
