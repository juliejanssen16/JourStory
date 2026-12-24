import assert from 'node:assert/strict';
import {handler} from '../supabase/functions/jourstory/core.js';
import {makeEnv} from './postgres-test-env.mjs';
const env=await makeEnv(),terms={version:'2026-12-22-safety-5',ageConfirmed:true,acceptTerms:true,privacyAcknowledged:true,privacyReviewed:true};
const req=async(actor,path,method='GET',data={})=>{
 const r=await handler(new Request('https://jourstory.test'+path,{method,headers:method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1','origin':'https://jourstory.test'},body:method==='GET'?undefined:JSON.stringify(data)}),env,actor===null?null:{id:actor,email:actor==='owner'?'owner@example.test':actor+'@example.test',emailConfirmed:true});return {status:r.status,data:await r.json()};
};
const ok=async(...a)=>{const r=await req(...a);assert.ok(r.status<300,JSON.stringify(r)+' '+a.slice(0,3));return r.data};
const denied=async(...a)=>assert.ok((await req(...a)).status>=400,'Unexpected access '+a.slice(0,3));
try{
 const owner=(await ok('owner','/api/profile','POST',{...terms,handle:'owner1',display_name:'Owner',bio:''})).profile;
 const adult=(await ok('adult','/api/profile','POST',{...terms,handle:'adult1',display_name:'Adult',bio:''})).profile;
 await env.pg.query("UPDATE signup_control SET mode='invite',registration_paused=false,community_paused=false,safety_checked_at=$1,policy_version='2026-12-22-safety-5',controller_reviewed_at=$1,controller_review_version='2026-12-22-safety-5' WHERE slot=1",[Date.now()]);
 // Fictional test-only account IDs: no test fixture is reachable from the production API.
 for(const [auth,id,age,proof] of [['auth-teen-a','teen-a',16,true],['auth-teen-b','teen-b',17,true],['auth-teen-c','teen-c',15,false]]){
  await env.pg.query("INSERT INTO protected_invites(id,sponsor,status,expires_at) VALUES($1,$2,'claimed',clock_timestamp()+interval '1 day')",['inv-'+id,adult.id]);
  await env.pg.query("INSERT INTO protected_enrollments(auth_id,invite_id,declared_age,declaration_version,declaration_text) VALUES($1,$2,$3,'test-fixture','Fictional declaration')",[auth,'inv-'+id,age]);
  await env.pg.query("INSERT INTO protected_members(id,auth_id,display_name) VALUES($1,$2,$3)",[id,auth,id]);
  if(proof)await env.pg.query("INSERT INTO protected_age_proofs(auth_id,age,method,expires) VALUES($1,$2,'provider-verified',clock_timestamp()+interval '1 day')",[auth,age]);
 }
 const a='auth-teen-a',b='auth-teen-b',c='auth-teen-c';
 await denied(a,'/api/teen/feed');
 await env.pg.query("UPDATE protected_enrollment_control SET allow_social=true WHERE slot=1");
 assert.equal((await ok(a,'/api/me')).protectedActive,true);
 assert.equal((await ok(c,'/api/me')).protectedActive,false);
 await denied(c,'/api/teen/profile');await denied('adult','/api/teen/profile');await denied('owner','/api/teen/feed');
 for(const path of ['/api/profile','/api/dm/'+adult.id,'/api/groups','/api/art/import','/api/voice/owner','/api/post/abc','/api/spotify/status','/api/push/test'])await denied(a,path,'POST',{...terms});
 for(const path of ['/api/feed','/api/explore','/api/messages','/api/dm/delivery-inbox','/api/dm/'+adult.id,'/api/groups','/api/notifications','/api/youtube/live','/media/avatar/'+adult.id])await denied(a,path);
 for(const path of ['/api/stories','/api/status-bubble','/api/post/00000000-0000-0000-0000-000000000001/comments','/api/preferences/sensitive-profile','/api/youtube/preference','/api/youtube/activity','/api/youtube/disconnect'])await denied(a,path,'POST',{text:'Fixture',sensitive:true,active:true,privacyReviewed:true});
 await ok(a,'/api/teen/profile','POST',{display_name:'Rose',bio:'I like books',avatar:'rose'});
 const code=(await ok(a,'/api/teen/connections','POST',{action:'generate'})).code;
 await denied('adult','/api/teen/connections','POST',{action:'request',code});
 await denied(c,'/api/teen/connections','POST',{action:'request',code});
 await ok(b,'/api/teen/connections','POST',{action:'request',code});
 await denied(b,'/api/teen/messages','POST',{peer:'teen-a',text:'Before approval'});
 await ok(a,'/api/teen/connections','POST',{action:'approve',peer:'teen-b'});
 assert.equal((await ok(b,'/api/teen/people')).people[0].display_name,'Rose');
 const pixels=Buffer.alloc(128*128*3,180).toString('base64');
 await denied(a,'/api/teen/photo','POST',{pixels:'not a photo'});
 assert.equal((await ok(a,'/api/teen/photo','POST',{pixels})).status,'pending');
 const ownPhoto=await ok(a,'/api/teen/photo');assert.equal(ownPhoto.status,'pending');
 const png=Buffer.from(ownPhoto.photo,'base64');assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(png.readUInt32BE(16),128);assert.equal(png.readUInt32BE(20),128);
 assert.equal((await ok(b,'/api/teen/photo?member=teen-a')).photo,null);
 await denied('adult','/api/teen/photo?member=teen-a');await denied('adult','/api/moderation/teen-photos');
 const review=(await ok('owner','/api/moderation/teen-photos')).photos.find(p=>p.member==='teen-a');assert.ok(review);
 await denied('owner','/api/moderation/teen-photos','POST',{member:'teen-a',revision:'bad',action:'approve'});
 await ok('owner','/api/moderation/teen-photos','POST',{member:'teen-a',revision:review.revision,action:'approve'});
 assert.equal((await ok(b,'/api/teen/photo?member=teen-a')).photo,ownPhoto.photo);

 await denied(a,'/api/teen/posts','POST',{text:'No',audience:'global'});
 await denied(a,'/api/teen/posts','POST',{text:'No',audience:'followers',voice:'fake'});
 const post=await ok(a,'/api/teen/posts','POST',{text:'Drawing today',audience:'followers'});
 assert.equal((await ok(b,'/api/teen/feed')).posts[0].id,post.id);
 await denied(a,'/api/teen/messages','POST',{peer:adult.id,text:'No'});await denied('adult','/api/teen/messages','POST',{peer:'teen-a',text:'No'});await denied('adult','/api/teen/messages?peer=teen-a');
 await denied(a,'/api/teen/messages','POST',{peer:'teen-b',text:'No',sharePost:'real'});
 const m=await ok(a,'/api/teen/messages','POST',{peer:'teen-b',text:'Hello'});
 assert.equal((await ok(b,'/api/teen/messages?peer=teen-a')).messages[0].id,m.id);
 await denied('owner','/api/teen/messages?peer=teen-a');
 const r=await ok(b,'/api/teen/report','POST',{type:'message',target:m.id,reason:'Test report'});
 await denied('adult','/api/moderation/teen-reports');
 assert.equal((await ok('owner','/api/moderation/teen-reports')).reports.find(x=>x.id===r.id).evidence,'Hello');
 await ok('owner','/api/moderation/teen-reports','POST',{id:r.id,action:'dismiss',reason:'Fictional test'});
 await ok(b,'/api/teen/block','POST',{peer:'teen-a'});
 assert.equal((await ok(b,'/api/teen/photo?member=teen-a')).photo,null);await denied(a,'/api/teen/messages','POST',{peer:'teen-b',text:'After block'});assert.equal((await ok(b,'/api/teen/feed')).posts.length,0);
 await ok('adult','/api/teen-safe/profile','POST',{requested:true});
 await env.pg.query("INSERT INTO posts(id,author,body,created,audience) VALUES('safe-test',$1,'A lovely book', $2,'global')",[adult.id,Date.now()]);
 await ok('adult','/api/teen-safe/posts','POST',{id:'safe-test',requested:true});
 assert.equal((await ok(a,'/api/teen/safe-posts')).posts.length,0);
 await denied('adult','/api/moderation/teen-safe','POST',{id:'safe-test',revision:1,action:'approve'});
 await ok('owner','/api/moderation/teen-safe','POST',{id:'safe-test',revision:1,action:'approve'});
 assert.deepEqual((await ok(a,'/api/teen/safe-posts')).posts,[{text:'A lovely book'}]);
 await env.pg.query("UPDATE posts SET sensitive=true WHERE id='safe-test'");
 assert.deepEqual((await ok(a,'/api/teen/safe-posts')).posts,[]);
 await denied('owner','/api/moderation/teen-safe','POST',{id:'safe-test',revision:1,action:'approve'});
 await env.pg.query("UPDATE posts SET sensitive=false WHERE id='safe-test'");
 await ok('adult','/api/preferences/sensitive-profile','POST',{active:true});
 assert.deepEqual((await ok(a,'/api/teen/safe-posts')).posts,[]);
 await denied(a,'/api/preferences/sensitive-profile','POST',{active:true});
 await denied('adult','/api/teen-safe/profile','POST',{requested:true});
 await denied('owner','/api/moderation/teen-safe','POST',{id:'safe-test',revision:1,action:'approve'});
 await ok('adult','/api/preferences/sensitive-profile','POST',{active:false});
 assert.deepEqual((await ok(a,'/api/teen/safe-posts')).posts,[]);
 await ok('adult','/api/teen-safe/profile','POST',{requested:true});
 await ok('adult','/api/teen-safe/posts','POST',{id:'safe-test',requested:true});
 await ok('owner','/api/moderation/teen-safe','POST',{id:'safe-test',revision:1,action:'approve'});
 assert.deepEqual((await ok(a,'/api/teen/safe-posts')).posts,[{text:'A lovely book'}]);


 await env.pg.query("UPDATE posts SET body='Changed' WHERE id='safe-test'");
 assert.deepEqual((await ok(a,'/api/teen/safe-posts')).posts,[]);
 await denied('owner','/api/moderation/teen-safe','POST',{id:'safe-test',revision:1,action:'approve'});
 await env.pg.query("UPDATE protected_age_proofs SET expires=clock_timestamp()+interval '1 millisecond' WHERE auth_id=$1",[a]);
 await new Promise(r=>setTimeout(r,10));await denied(a,'/api/teen/feed');
 await env.pg.query("UPDATE protected_enrollment_control SET allow_social=false WHERE slot=1");await denied(b,'/api/teen/feed');
 const tables=(await env.pg.query("SELECT relname,relrowsecurity,has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE') AS access FROM pg_class WHERE relname LIKE 'protected_%' AND relkind='r'")).rows;
 for(const t of tables)assert.deepEqual([t.relrowsecurity,t.access],[true,false],t.relname);
 console.log('Protected social: real backend with test-only identities, opt-in and exact-revision review, proof expiry, messaging, no adult media or social access, no global posts, private reports and SQL RLS.');
}finally{await env.pg.close()}
