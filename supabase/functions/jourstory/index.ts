import { renewalMarkClaimed } from "./protected-renewal.js";
import { sendWaitlistAlert, sendTeenVerificationAlert } from "./access-waitlist.js";
import postgres from "npm:postgres@3.4.8";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import webpush from "npm:web-push@3.6.7";
import { pushClaim, pushReady, pushSendOne, pushPrepareForDelivery } from "./push.js";
import { handler } from "./core.js";
import { pgAdapter } from "./db-adapter.js";
import { storageAdapter } from "./storage-adapter.js";
import legal from "./legal.json" with { type: "json" };

const cfg = (name: string) => Deno.env.get(name) || "";
const secretKeys=JSON.parse(cfg("SUPABASE_SECRET_KEYS")||"{}");
const url=cfg("SUPABASE_URL"),key=secretKeys.jourstory_edge,connection=cfg("SUPABASE_DB_URL");
if (!url || !key || !connection) throw Error("Required backend configuration is unavailable.");
const service = createClient(url, key, {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const sql = postgres(connection, { max: 1, prepare: false, idle_timeout: 20, connect_timeout: 10,
  types: { bigint: { to: 20, from: [20], serialize: String, parse: Number } } });
const waitlistAlertConfig={ready:cfg("JOURSTORY_WAITLIST_ALERT_READY")==="1",key:cfg("JOURSTORY_WAITLIST_BREVO_API_KEY"),sender:cfg("JOURSTORY_WAITLIST_SENDER")};
const waitlistAlertConfigured=!!(waitlistAlertConfig.ready&&waitlistAlertConfig.key&&waitlistAlertConfig.sender==="no-reply@notify.jourstory.nl");
const pushEnv = {OWNER_EMAIL:cfg("JOURSTORY_OWNER_EMAIL"),PUSH_READY:cfg("JOURSTORY_PUSH_READY"),PUSH_PUBLIC_KEY:cfg("JOURSTORY_PUSH_PUBLIC_KEY"),PUSH_PRIVATE_KEY:cfg("JOURSTORY_PUSH_PRIVATE_KEY"),PUSH_STORAGE_KEY:cfg("JOURSTORY_PUSH_STORAGE_KEY")};
async function flushPush(testDevice:string|null=null){
 if(!pushReady(pushEnv))return [];
 try {
  const claimed=await sql.begin(async(tx)=>{
   await tx.unsafe("SET LOCAL search_path TO jourstory, public");
   return pushClaim({...pushEnv,DB:pgAdapter(tx)},'2026-12-22-safety-5',testDevice);
  });
  return await Promise.all(claimed.map(async item=>{
   // Fetch the authorised snippet only after claiming, immediately before encryption.
   // Legacy/generic items do not need a second transaction.
   const prepared=(item.previewEvent||item.receiptEvent||item.renewalEvent)?await sql.begin(async(tx)=>{
    await tx.unsafe("SET LOCAL search_path TO jourstory, public");
    return pushPrepareForDelivery(item,{...pushEnv,DB:pgAdapter(tx)},'2026-12-22-safety-5');
   }):item;
   if(!prepared)return {ok:false,status:0,reason:'RevokedBeforeDelivery'};
   const outcome=await pushSendOne(prepared,pushEnv,(...args:any[])=>webpush.generateRequestDetails(...args));
   if(prepared.renewalEvent&&outcome.ok)try{await sql.begin(async(tx)=>{await tx.unsafe("SET LOCAL search_path TO jourstory, public");await renewalMarkClaimed(pgAdapter(tx),prepared.renewalClaimedAt);});}catch{/* reminder stays pending for the next run */}
   try{
    if(outcome.status===404||outcome.status===410)await sql`DELETE FROM jourstory.push_devices WHERE id=${item.id} AND profile_id=${item.profileId}`;
    else if(outcome.status===429){const until=Date.now()+(outcome.retryAfter||3600)*1000;await sql`UPDATE jourstory.push_devices SET last_sent=GREATEST(last_sent,${until}) WHERE id=${item.id} AND profile_id=${item.profileId}`;}
   }catch{/* Cleanup failure cannot break the social action. */}
   // Only numeric provider status and fixed enums; never endpoint, identifier, or user content.
   if(item.payload.test||!outcome.ok)console.info("JourStory push delivery",item.payload.test?"test":"event",outcome.status,outcome.reason||"none");
   return outcome;
  }));
 }catch{console.info("JourStory push dispatch failed");return [];}
}
const origins = (cfg("JOURSTORY_ALLOWED_ORIGINS") || "https://jourstory.nl,https://www.jourstory.nl").split(",").map(s=>s.trim()).filter(Boolean);
const common = {"cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-robots-tag":"noindex, nofollow"};
function cors(origin: string) {
 return {...common, ...(origins.includes(origin)?{"Access-Control-Allow-Origin":origin,"Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-jourstory, x-client-info","Access-Control-Allow-Methods":"GET,POST,DELETE,OPTIONS","Access-Control-Max-Age":"600"}:{})};
}
function out(origin:string,status:number,value:unknown){return new Response(JSON.stringify(value),{status,headers:{...cors(origin),"Content-Type":"application/json; charset=utf-8"}})}
// Comparison on digests avoids exposing the secret value through timing or error messages.
async function secretMatches(value:string,expected:string){if(!value||!expected||value.length>512)return false;const enc=new TextEncoder();const a=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(value))),b=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(expected)));let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a[i]^b[i];return mismatch===0;}
async function identityFor(request:Request){
 const header=request.headers.get("authorization")||"";
 if(!header.startsWith("Bearer "))return null;
 const token=header.slice(7); if(!token||token.length>12000)return null;
 // Authoritative verification through Supabase Auth; caller-supplied identity headers are never accepted.
 const {data,error}=await service.auth.getUser(token);
 if(error||!data?.user)return null;
 const u=data.user;
 return {id:u.id,email:u.email||"",emailConfirmed:!!u.email_confirmed_at,token};
}
Deno.serve(async(request:Request)=>{
 const original=new URL(request.url),origin=request.headers.get("origin")||"";
 const path=original.pathname.replace(/^\/(?:functions\/v1\/)?jourstory(?=\/|$)/,"")||"/";
 if(request.method==="OPTIONS")return origins.includes(origin)?new Response(null,{status:204,headers:cors(origin)}):out(origin,403,{error:"Origin not allowed."});
 if(origin&&!origins.includes(origin))return out(origin,403,{error:"Origin not allowed."});
 if(Number(request.headers.get("content-length")||"0")>(path==="/api/reels"&&request.method==="POST"?17000000:2600000))return out(origin,413,{error:"Image, video or request is too large."});
 let cron=false;
 if(path==="/api/maintenance-job"&&request.method==="POST"&&!origin){
  const supplied=request.headers.get("x-jourstory-cron")||"";
  if(supplied.length===64&&/^[a-f0-9]+$/.test(supplied)){
   try{
    const rows=await sql`SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='jourstory_cron_secret' LIMIT 1`;
    cron=await secretMatches(supplied,rows[0]?.decrypted_secret||"");
   }catch{cron=false;}
  }
 }
 if(path==="/api/maintenance-job"&&!cron)return out(origin,403,{error:"Maintenance authorization required."});
 const normalized=new URL("https://jourstory.nl"+path+original.search);
 const req=new Request(normalized,{method:request.method,headers:request.headers,body:request.method==="GET"||request.method==="HEAD"?undefined:request.body});
 try{
  const identity=cron?null:await identityFor(request);
  if(origin&&!origins.includes(origin))return out(origin,403,{error:"Origin not allowed."});
  if(path==="/api/config"&&request.method==="GET"){
   const settings=await sql`SELECT mode,community_paused,instant_reviewed,controller_reviewed_at,controller_review_version,policy_version,safety_checked_at,instant_operated,max_accounts,registration_paused,member_links_enabled,(SELECT count(*) FROM auth.users) AS accounts,(SELECT count(*) FROM jourstory.profiles) AS profiles FROM jourstory.signup_control WHERE slot=1`;
   const g=settings[0],monitorExpired=!!g?.instant_operated&&(!g.safety_checked_at||g.safety_checked_at<=Date.now()-86400000),available=cfg("JOURSTORY_OPEN_REGISTRATION")==="1"&&!g?.registration_paused&&!g?.community_paused&&!monitorExpired&&!(g?.mode==="invite"&&g?.max_accounts>25&&(!g.safety_checked_at||g.safety_checked_at<=Date.now()-86400000));
   const instant=available&&cfg("JOURSTORY_INSTANT_AVAILABLE")==="1"&&g?.mode==="public"&&g?.instant_reviewed&&g?.controller_reviewed_at!=null&&g?.controller_review_version===g?.policy_version;
   const full=Math.max(Number(g?.accounts)||0,Number(g?.profiles)||0)>=Math.min(Number(g?.max_accounts)||25,g?.mode==="invite"?250:25),atCapacity=!!(available&&g?.mode==="invite"&&!g?.instant_operated&&g?.controller_reviewed_at&&g?.controller_review_version===g?.policy_version&&g?.safety_checked_at&&g.safety_checked_at>Date.now()-86400000&&full);
   const protectedControl=await sql`SELECT allow_signup,policy_version FROM jourstory.protected_enrollment_control WHERE slot=1`;
   return out(origin,200,{protectedRegistrationOpen:!full&&available&&g?.mode==='invite'&&!!protectedControl[0]?.allow_signup,protectedVersion:protectedControl[0]?.policy_version,registrationOpen:!full&&!!(instant||(available&&g?.mode==="invite")),atCapacity,waitlistOpen:atCapacity,emailRegistration:cfg("JOURSTORY_EMAIL_REGISTRATION")==="1",googleReady:false,inviteOnly:!instant,memberLinksEnabled:!!g?.member_links_enabled,registrationPaused:!!g?.registration_paused});
  }
  const dmTopics=new Set<string>(),feedTopics=new Set<string>(),waitlistAlerts=new Set<string>(),teenAlerts=new Set<string>();
  const result=await sql.begin(async(tx)=>{
   await tx.unsafe("SET LOCAL search_path TO jourstory, public");
   const db=pgAdapter(tx);
   if(path==="/api/profile"&&request.method==="POST")await tx`SELECT pg_advisory_xact_lock(4921290001)`;
   const gate=await tx`SELECT mode,community_paused,instant_reviewed,controller_reviewed_at,controller_review_version,policy_version,safety_checked_at,instant_operated,max_accounts,registration_paused,member_links_enabled FROM jourstory.signup_control WHERE slot=1`;
   const pilotAvailable=cfg("JOURSTORY_OPEN_REGISTRATION")==="1";
   const g=gate[0],instantAvailable=cfg("JOURSTORY_INSTANT_AVAILABLE")==="1",monitorExpired=!!g?.instant_operated&&(!g.safety_checked_at||g.safety_checked_at<=Date.now()-86400000);
   const isInviteMode=pilotAvailable&&!g?.registration_paused&&!g?.community_paused&&!monitorExpired&&g?.mode==="invite"&&!(g.max_accounts>25&&(!g.safety_checked_at||g.safety_checked_at<=Date.now()-86400000));
   const isInstantMode=pilotAvailable&&instantAvailable&&!g?.registration_paused&&!g?.community_paused&&!monitorExpired&&g?.mode==="public"&&g?.instant_reviewed&&g?.controller_reviewed_at!=null&&g?.controller_review_version===g?.policy_version;
   const hasInvite=!identity||!!(await tx`SELECT 1 WHERE EXISTS(SELECT 1 FROM jourstory.signup_invites WHERE email=lower(${identity.email}) AND expires_at>now()) OR jourstory.signup_link_claim_valid(${identity.id},${identity.email})`)[0];
   const env={...pushEnv,SPOTIFY_READY:cfg("JOURSTORY_SPOTIFY_READY"),SPOTIFY_CLIENT_ID:cfg("JOURSTORY_SPOTIFY_CLIENT_ID"),SPOTIFY_TOKEN_KEY:cfg("JOURSTORY_SPOTIFY_TOKEN_KEY"),SPOTIFY_PILOT_IDS:cfg("JOURSTORY_SPOTIFY_PILOT_IDS"),DB:db,BUCKET:storageAdapter(service,db),LEGAL:legal,OWNER_EMAIL:cfg("JOURSTORY_OWNER_EMAIL"),ALLOWED_ORIGINS:origins,JOURSTORY_OPEN_REGISTRATION:(isInstantMode||(isInviteMode&&hasInvite))?"1":"0",JOURSTORY_PILOT_AVAILABLE:pilotAvailable,TEEN_ALERT_CONFIGURED:waitlistAlertConfigured,TEEN_ALERT_REQUESTED:(id:string)=>{if(waitlistAlertConfigured&&/^[a-f0-9-]{36}$/.test(id))teenAlerts.add(id)},WAITLIST_ALERT_CONFIGURED:waitlistAlertConfigured,WAITLIST_ALERT_REQUESTED:(id:string)=>{if(waitlistAlertConfigured&&/^[a-f0-9-]{36}$/.test(id))waitlistAlerts.add(id)},JOURSTORY_REGISTRATION_PAUSED:!!g?.registration_paused,JOURSTORY_INSTANT_AVAILABLE:instantAvailable,JOURSTORY_COMMUNITY_PAUSED:!!g?.community_paused||monitorExpired,JOURSTORY_VISITOR_NOTICES:cfg("JOURSTORY_VISITOR_NOTICES"),CRON_AUTHORIZED:cron,DM_SIGNAL:(account:string)=>{if(/^[a-f0-9-]{36}$/.test(account))dmTopics.add("jourstory-inbox:"+account)},FEED_SIGNAL:(account:string)=>{if(/^[a-f0-9-]{36}$/.test(account))feedTopics.add("jourstory-feed:"+account)}};
   return await handler(req,env,identity);
  });
  if(result.ok&&waitlistAlertConfigured&&teenAlerts.size){
   const send=async()=>{for(const id of teenAlerts){const sent=await sendTeenVerificationAlert(waitlistAlertConfig);try{await sql`UPDATE jourstory.protected_enrollments SET alert_status=${sent?"sent":"failed"} WHERE auth_id=${id} AND alert_status='pending'`}catch{/* secure owner queue remains available */}}};
   const runtime=(globalThis as any).EdgeRuntime;if(runtime?.waitUntil)runtime.waitUntil(send());else void send();
  }
  if(result.ok&&waitlistAlertConfigured&&waitlistAlerts.size){
   const send=async()=>{for(const id of waitlistAlerts){const sent=await sendWaitlistAlert(waitlistAlertConfig);try{await sql`UPDATE jourstory.access_requests SET alert_status=${sent?"sent":"failed"} WHERE id=${id} AND alert_status='pending'`}catch{/* queue remains available */}}};
   const runtime=(globalThis as any).EdgeRuntime;if(runtime?.waitUntil)runtime.waitUntil(send());else void send();
  }
  if(result.ok&&request.method==="POST"&&path==="/api/push/test"&&pushReady(pushEnv)){
   const d=await result.clone().json();
   const outcomes=typeof d.testDevice==="string"?await flushPush(d.testDevice):[];
   const delivery=outcomes[0];
   if(!delivery)return out(origin,503,{error:"The test did not reach your notification provider. Please wait a minute and try again."});
   if(!delivery.ok)return out(origin,502,{error:"Notification test failed: "+(delivery.status?"provider HTTP "+delivery.status:"delivery connection")+" ("+(delivery.reason||"unknown reason")+")."});
   return out(origin,200,{queued:true,providerAccepted:true,providerStatus:delivery.status});
  }
  if(result.ok&&request.method==="POST"&&/^\/api\/(?:post\/|comment\/|dm\/[a-f0-9-]{36}$|dm-message\/|groups\/|follow\/|connection\/|maintenance-job$)/.test(path)&&pushReady(pushEnv)){
   const pending=flushPush();const runtime=(globalThis as any).EdgeRuntime;if(runtime?.waitUntil)runtime.waitUntil(pending);else await pending;
  }
  // Private HTTP invalidations after commit; the same authenticated API owns all message data.
  if(result.ok&&dmTopics.size){
   const signalTask=Promise.all([...dmTopics].map(async topic=>{
    try{
     const headers={"apikey":key,"Content-Type":"application/json"};
     const opts={method:"POST",headers,body:"{}",signal:AbortSignal.timeout(2500)};
     const r=await fetch(url+"/realtime/v1/api/broadcast/"+encodeURIComponent(topic)+"/events/dm-refresh?private=true",opts);
     if(r.status===404)await fetch(url+"/realtime/v1/api/broadcast",{method:"POST",headers,body:JSON.stringify({messages:[{topic,event:"dm-refresh",payload:{},private:true}]}),signal:AbortSignal.timeout(2500)});
    }catch{/* Clients continue polling if realtime delivery is unavailable. */}
   }));
   const runtime=(globalThis as any).EdgeRuntime;if(runtime?.waitUntil)runtime.waitUntil(signalTask);else void signalTask;
  }
  // One bounded private broadcast batch, after commit. No post, actor or
  // interaction information is in the notification payload.
  if(result.ok&&feedTopics.size){
   const send=async()=>{try{const messages=[...feedTopics].slice(0,100).map(topic=>({topic,event:"feed-refresh",payload:{},private:true}));
    for(let i=0;i<messages.length;i+=25){await fetch(url+"/realtime/v1/api/broadcast",{method:"POST",headers:{"apikey":key,"Content-Type":"application/json"},body:JSON.stringify({messages:messages.slice(i,i+25)}),signal:AbortSignal.timeout(2500)})}
   }catch{/* Foreground polling provides the fallback. */}};
   const runtime=(globalThis as any).EdgeRuntime;if(runtime?.waitUntil)runtime.waitUntil(send());else void send();
  }
  // Only after the database transaction has committed, erase the corresponding authentication account.
  if(path==="/api/account"&&request.method==="DELETE"&&result.ok&&identity){
   const deletion=await result.clone().json();
   const {error}=await service.auth.admin.deleteUser(identity.id);
   if(deletion.protectedEnrollment){
    if(error)return out(origin,409,{error:"The protected account remains locked. Authentication deletion failed; retry or contact the privacy contact."});
    try{
     await sql.begin(async(tx)=>{
      await tx`SELECT pg_advisory_xact_lock(4921290001)`;
      const deleted=await tx`DELETE FROM jourstory.protected_enrollments WHERE auth_id=${identity.id} RETURNING invite_id`;
      if(deleted[0])await tx`DELETE FROM jourstory.protected_invites WHERE id=${deleted[0].invite_id} AND status='claimed'`;
     });
    }catch{return out(origin,500,{error:"Authentication was deleted; the private age record needs erasure by the privacy contact."});}
   }
   return out(origin,200,{ok:true,authDeleted:!error,detail:error?"JourStory profile erased; authentication deletion needs a retry through the privacy contact.":undefined});
  }
  const headers=new Headers(result.headers);for(const [k,v] of Object.entries(cors(origin)))headers.set(k,v);
  return new Response(result.body,{status:result.status,headers});
 }catch(e){const status=[400,413,415,507].includes(e?.status)?e.status:e?.code==="23505"?409:500;console.error("JourStory request failed",status);return out(origin,status,{error:[400,413,415,507].includes(status)?e.message:status===409?"That username is already taken.":"Something went wrong. Please try again."})}
});
