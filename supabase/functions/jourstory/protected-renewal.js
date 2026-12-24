// A reminder never approves a member or changes the existing proof expiry.
// Only the moderator receives an aggregate; no teen identifier enters push.
const first=(db,s,...p)=>db.prepare(s).bind(...p).first();
const run=(db,s,...p)=>db.prepare(s).bind(...p).run();
const due='m.active AND e.review_decision=\'approved\' AND v.age=e.declared_age AND (v.age>=16 OR v.guardian_confirmed)';
const join='protected_age_proofs v JOIN protected_members m ON m.auth_id=v.auth_id JOIN protected_enrollments e ON e.auth_id=v.auth_id';
export async function renewalSummary(db){
 const r=await first(db,`SELECT count(*) FILTER(WHERE v.expires>statement_timestamp()) AS due,count(*) FILTER(WHERE v.expires<=statement_timestamp()) AS overdue,min(v.expires) AS earliest FROM ${join} WHERE ${due} AND v.expires<=statement_timestamp()+interval '24 hours'`);
 return {due:Number(r?.due||0),overdue:Number(r?.overdue||0),earliest:r?.earliest?new Date(r.earliest).toISOString():null};
}
export async function renewalOwner(db,env,terms){
 if(!env.OWNER_EMAIL)return null;
 return first(db,`SELECT p.id FROM site_admin a JOIN profiles p ON p.auth_id=a.auth_id JOIN auth.users u ON u.id::text=a.auth_id WHERE a.slot=1 AND lower(u.email)=? AND u.email_confirmed_at IS NOT NULL AND p.age_confirmed=1 AND p.accepted_version=? AND member_visible(p.id,p.id)`,env.OWNER_EMAIL.toLowerCase(),terms);
}
export async function renewalPending(db){
 return !!await first(db,`SELECT 1 FROM ${join} WHERE ${due} AND v.expires>statement_timestamp() AND v.expires<=statement_timestamp()+interval '24 hours' AND v.renewal_notified_expiry IS DISTINCT FROM v.expires LIMIT 1`);
}
export async function renewalMarkClaimed(db,claimedAt=Date.now()){
 const instant=new Date(claimedAt).toISOString();
 await run(db,`UPDATE protected_age_proofs v SET renewal_notified_expiry=v.expires FROM protected_members m,protected_enrollments e WHERE m.auth_id=v.auth_id AND e.auth_id=v.auth_id AND ${due} AND v.checked_at<=?::timestamptz AND v.expires>?::timestamptz AND v.expires<=?::timestamptz+interval '24 hours' AND v.renewal_notified_expiry IS DISTINCT FROM v.expires`,instant,instant,instant);
}
export async function queueRenewalReminder(env,terms){
 const db=env.DB;
 // Existing six-hour job; only queue one generic owner event if an opted-in device exists.
 if(!await renewalPending(db))return;
 const owner=await renewalOwner(db,env,terms);if(!owner)return;
 const t=Date.now();if(!await first(db,"SELECT 1 FROM push_devices WHERE profile_id=? AND 'renewals'=ANY(categories) AND (expires IS NULL OR expires>?) LIMIT 1",owner.id,t))return;
 await run(db,"INSERT INTO push_events(target,actor,category,source,ref,created) VALUES(?,?,'renewals','teen-renewal','owner-renewal',?) ON CONFLICT(target,category) DO NOTHING",owner.id,owner.id,t);
}
