const bellFirst=(db,s,...p)=>db.prepare(s).bind(...p).first(),bellRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[],bellRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const bellJSON=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'private,no-store'}});
const bellErr=(error,status=400)=>bellJSON({error},status);
export async function bellFor(db,env,viewer,author){
 const available=!env.JOURSTORY_COMMUNITY_PAUSED&&viewer!==author&&!!await bellFirst(db,'SELECT 1 WHERE bell_eligible(?,?)',viewer,author);
 return {available,enabled:available&&!!await bellFirst(db,'SELECT 1 FROM profile_bells WHERE subscriber=? AND publisher=?',viewer,author)};
}
export async function bellNotify(db,env,author,kind,item){
 if(env.JOURSTORY_COMMUNITY_PAUSED||!['subscribed-post','subscribed-story'].includes(kind))return;
 // Called after audience grants exist; no subscribe-time backfill. The item gate is also reapplied when delivered.
 const post=kind==='subscribed-post'?item:null,story=kind==='subscribed-story'?item:null;
 await bellRun(db,`INSERT INTO notices(id,target,actor,kind,post,story,created)
 SELECT gen_random_uuid()::text,b.subscriber,b.publisher,?,?,?,? FROM profile_bells b
 WHERE b.publisher=? AND bell_notice_visible(b.subscriber,b.publisher,?,?,?) FOR KEY SHARE OF b ON CONFLICT DO NOTHING`,kind,post,story,Date.now(),author,kind,post,story);
}
export async function bellExport(db,id){
 return {inAppPopups:(await bellFirst(db,'SELECT in_app_popups FROM profiles WHERE id=?',id))?.in_app_popups!==false,subscriptions:await bellRows(db,'SELECT publisher,created FROM profile_bells WHERE subscriber=? ORDER BY created',id)};
}
export async function bellRoute(request,env,me,body){
 const db=env.DB,id=me.id,path=new URL(request.url).pathname,method=request.method;
 if(path==='/api/notification-preferences'&&method==='GET'){
  const popups=(await bellFirst(db,'SELECT in_app_popups FROM profiles WHERE id=?',id))?.in_app_popups!==false;
  const bells=env.JOURSTORY_COMMUNITY_PAUSED?[]:await bellRows(db,'SELECT p.id,p.handle FROM profile_bells b JOIN profiles p ON p.id=b.publisher WHERE b.subscriber=? AND bell_eligible(b.subscriber,b.publisher) ORDER BY p.handle',id);
  return bellJSON({popups,bells});
 }
 if(path==='/api/notification-preferences'&&method==='POST'){
  const d=await body(request);if(typeof d.popups!=='boolean')return bellErr('Choose whether to show in-app alerts.');
  await bellRun(db,'UPDATE profiles SET in_app_popups=? WHERE id=?',d.popups,id);return bellJSON({popups:d.popups});
 }
 const route=path.match(/^\/api\/profile-bell\/([a-f0-9-]{36})$/);
 if(!route||method!=='POST'||route[1]===id)return bellErr('Not found.',404);
 const author=route[1],d=await body(request);if(typeof d.enabled!=='boolean')return bellErr('Choose whether to receive alerts from this profile.');
 await bellFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended(least(?,?) || ':' || greatest(?,?),0))",id,author,id,author);
 if(!d.enabled){await bellRun(db,'DELETE FROM profile_bells WHERE subscriber=? AND publisher=?',id,author);return bellJSON({enabled:false});}
 if(!await bellFirst(db,'SELECT 1 WHERE bell_eligible(?,?)',id,author)||env.JOURSTORY_COMMUNITY_PAUSED)return bellErr('Follow this person and wait for approval first.',403);
 if(d.reviewed!==true)return bellErr('Confirm that you want alerts about future eligible posts and stories.');
 await bellRun(db,'INSERT INTO profile_bells(subscriber,publisher,created) VALUES(?,?,?) ON CONFLICT DO NOTHING',id,author,Date.now());
 return bellJSON({enabled:true});
}
