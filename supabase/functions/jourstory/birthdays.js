const bdVersion='2026-12-23-birthday-1';
const bdFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
const bdRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[];
const bdRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const bdReply=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private,no-store'}});
const bdError=(error,status=400)=>bdReply({error},status);
const bdValid=(m,d)=>Number.isInteger(m)&&Number.isInteger(d)&&m>=1&&m<=12&&d>=1&&d<=[31,29,31,30,31,30,31,31,30,31,30,31][m-1];
async function bdReady(env){return !env.JOURSTORY_COMMUNITY_PAUSED&&!!(await bdFirst(env.DB,'SELECT birthday_feature_ready() AS ready'))?.ready;}
export async function birthdayOwn(env,id){const x=await bdFirst(env.DB,'SELECT month,day,consent_version,consent_at,changed FROM profile_birthdays WHERE profile_id=?',id);return x||null;}
export async function birthdayFor(env,viewer,target){
 if(!await bdReady(env))return null;
 const x=await bdFirst(env.DB,'SELECT b.month,b.day,birthday_matches(b.month,b.day,birthday_local_date()) AS today,birthday_wish_eligible(?,b.profile_id) AS can_wish FROM profile_birthdays b WHERE b.profile_id=? AND birthday_visible(?,b.profile_id)',viewer,target,viewer);
 return x?{month:Number(x.month),day:Number(x.day),today:!!x.today,canWish:!!x.can_wish}:null;
}
export async function birthdayToday(env,id){
 if(!await bdReady(env))return [];
 return bdRows(env.DB,'SELECT p.id,p.handle,p.display_name,p.color,(p.avatar_key IS NOT NULL) AS has_avatar FROM profile_birthdays b JOIN profiles p ON p.id=b.profile_id WHERE birthday_wish_eligible(?,p.id) ORDER BY lower(p.display_name),p.id LIMIT 249',id);
}
export async function birthdayWithdraw(request,env,me,helpers){
 if(!me)return bdError('No profile available.',404);
 const d=await helpers.body(request);if(d.confirm!==true)return bdError('Confirm removing your birthday.');
 await bdFirst(env.DB,"SELECT pg_advisory_xact_lock(hashtext('jourstory-birthday:'||?))",me.id);await bdRun(env.DB,'DELETE FROM profile_birthdays WHERE profile_id=?',me.id);return bdReply({ok:true});
}
export async function birthdayRoute(request,env,me,helpers){
 const path=new URL(request.url).pathname,db=env.DB,id=me.id,method=request.method;
 if(path==='/api/birthday/today'&&method==='GET')return bdReply({people:await birthdayToday(env,id)});
 if(path!=='/api/birthday')return bdError('Not found.',404);
 if(method==='GET')return bdReply({available:await bdReady(env),birthday:await birthdayOwn(env,id),version:bdVersion});
 if(method!=='POST')return bdError('Not found.',404);
 const d=await helpers.body(request);
 if(!await bdReady(env))return bdError('Birthday sharing is not available during the current safety pause or review.',403);
 if(d.share!==true||d.reviewed!==true||d.version!==bdVersion||!bdValid(d.month,d.day)||d.year!==undefined||d.birthYear!==undefined||d.age!==undefined)return bdError('Choose a valid month and day only, and review birthday sharing.');
 const t=Date.now(),bucket=Math.floor(t/86400000)*86400000;
 await bdFirst(db,"SELECT pg_advisory_xact_lock(hashtext('jourstory-birthday:'||?))",id);
 const previous=await birthdayOwn(env,id);if(previous?.month===d.month&&previous?.day===d.day)return bdReply({ok:true,birthday:await birthdayFor(env,id,id)});
 const quota=await bdFirst(db,"INSERT INTO interaction_limits(actor,kind,bucket,hits) VALUES(?,'birthday-change',?,1) ON CONFLICT(actor,kind,bucket) DO UPDATE SET hits=interaction_limits.hits+1 WHERE interaction_limits.hits<5 RETURNING hits",id,bucket);
 if(!quota)return bdError('Birthday changes are limited. Try again tomorrow.',429);
 await bdRun(db,'INSERT INTO profile_birthdays(profile_id,month,day,consent_version,consent_at,changed) VALUES(?,?,?,?,?,?) ON CONFLICT(profile_id) DO UPDATE SET month=excluded.month,day=excluded.day,consent_version=excluded.consent_version,consent_at=excluded.consent_at,changed=excluded.changed',id,d.month,d.day,bdVersion,t,t);
 return bdReply({ok:true,birthday:await birthdayFor(env,id,id)});
}
