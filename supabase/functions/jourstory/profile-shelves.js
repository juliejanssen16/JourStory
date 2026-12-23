const shelfCategories=['songs','games','books','quotes','interests'];
const shelfFirst=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const shelfRows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
const shelfRun=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const shelfReply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'cache-control':'private,no-store','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff','x-robots-tag':'noindex,nofollow'}});
const shelfError=(error,status=400)=>shelfReply({error},status);
const shelfOrder="CASE category WHEN 'songs' THEN 1 WHEN 'games' THEN 2 WHEN 'books' THEN 3 WHEN 'quotes' THEN 4 WHEN 'interests' THEN 5 END,position";
const shelfDeclutter=(value,max,required=false)=>{
 if(typeof value!=='string')return null;
 const text=value.trim().replace(/\s+/gu,' ').normalize('NFC');
 if((required&&!text)||text.length>max||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text))return null;
 // Shelves are plain text recommendations, not contact cards or external links.
 if(/(?:https?:\/\/|www\.|\b[^\s@]+@[^\s@]+\.[^\s@]+)/iu.test(text))return null;
 return text;
};
function shelfNormalize(items){
 if(!Array.isArray(items)||items.length>25)return null;
 const result=[],counts=new Map();
 for(const value of items){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['category','title','detail'].includes(k))||!shelfCategories.includes(value.category))return null;
  const title=shelfDeclutter(value.title,120,true),detail=shelfDeclutter(value.detail??'',80);
  const position=(counts.get(value.category)||0)+1;
  if(title===null||detail===null||position>5)return null;
  counts.set(value.category,position);
  result.push({category:value.category,title,detail,position});
 }
 return result;
}
// Own export intentionally bypasses the display gate so a paused account
// still has access to its own account data.
export async function shelvesExport(db,owner){
 return shelfRows(db,'SELECT category,position,title,detail FROM profile_shelves WHERE owner=? ORDER BY '+shelfOrder,owner);
}
export async function shelvesFor(db,viewer,target,terms){
 // Approved followers and the owner only. Discover alone never grants
 // shelf access; the accepted adult eligibility and block/pause checks
 // apply even if the caller accidentally renders a public-looking profile.
 return shelfRows(db,'SELECT category,position,title,detail FROM profile_shelves WHERE owner=? AND approved_viewer(?,owner) AND member_visible(?,?) AND EXISTS(SELECT 1 FROM profiles p WHERE p.id=owner AND p.age_confirmed=1 AND p.accepted_version=?) ORDER BY '+shelfOrder,target,viewer,viewer,viewer,terms);
}
export async function shelvesRoute(request,env,me,terms,{body,limited}){
 const db=env.DB;
 if(!me||!(await shelfFirst(db,'SELECT 1 WHERE member_visible(?,?)',me.id,me.id))||me.age_confirmed!==1||me.accepted_version!==terms)return shelfError('Your active adult profile is required.',403);
 if(request.method==='GET')return shelfReply({items:await shelvesExport(db,me.id)});
 if(request.method!=='POST')return shelfError('Not found.',404);
 const d=await body(request),items=shelfNormalize(d.items);
 if(!items||Object.keys(d).some(k=>!['items','privacyReviewed'].includes(k)))return shelfError('Choose up to five entries in each category, with a title of 120 characters and optional detail of 80 characters. Do not include email addresses or web links.');
 if(items.length&&d.privacyReviewed!==true)return shelfError('Review the privacy reminder before saving.');
 if(await limited(db,me.id,'profile-shelves',30))return shelfError('Please wait before editing your shelves again.',429);
 // The edge handler runs in a transaction. Serialize edits to this owner's stack
 // so two tabs never produce a half-replaced or over-limit list.
 await shelfFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended('profile-shelves:'||?,0))",me.id);
 await shelfRun(db,'DELETE FROM profile_shelves WHERE owner=?',me.id);
 for(const item of items)await shelfRun(db,'INSERT INTO profile_shelves(owner,category,position,title,detail) VALUES(?,?,?,?,?)',me.id,item.category,item.position,item.title,item.detail);
 return shelfReply({items:await shelvesExport(db,me.id)});
}
export async function shelvesCaptureReport(db,report,reporter,target,terms,now){
 const items=await shelvesFor(db,reporter,target,terms);
 if(!items.length)return;
 const content=items.map(x=>x.category+': '+x.title+(x.detail?' — '+x.detail:'')).join('\n');
 await shelfRun(db,'INSERT INTO profile_shelf_report_evidence(report,content,expires) VALUES(?,?,?)',report,content,now+30*86400000);
}
export async function shelvesCleanup(db,now){
 await shelfRun(db,'DELETE FROM profile_shelf_report_evidence WHERE expires<=?',now);
}
