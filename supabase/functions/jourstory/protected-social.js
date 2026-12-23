const protectedSocialHash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
const protectedAvatars=new Set(['rose','cloud','star','leaf','lilac','initials']);
const protectedSocialResponse=(status,data)=>({status,data});
const protectedSocialOK=(data={ok:true})=>protectedSocialResponse(200,data);
const protectedSocialNo=(status=403,error='Unavailable.')=>protectedSocialResponse(status,{error});
const protectedTextOnly=(s,max,empty=false)=>typeof s==='string'&&s===s.trim()&&s.length<=max&&(empty||s.length>0)&&!/[\u0000-\u001f\u007f]/.test(s)&&!/(?:https?:|www\.|@\w|(?:[\w-]+\.)+(?:com|nl|net|org|io|gg)\b|\b(?:discord|telegram|snapchat|whatsapp)\b|\+?\d[\d ()-]{7,}\d)/i.test(s);
const protectedAllowed=(b,...fields)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>fields.includes(k));
const protectedOne=async(db,s,p=[])=> (await db.query(s,p)).rows[0];
const protectedRows=async(db,s,p=[])=> (await db.query(s,p)).rows;
const protectedRun=(db,s,p=[])=>db.query(s,p);
async function protectedQuota(db,id,kind,max){
 const x=await protectedOne(db,"INSERT INTO protected_teen_limits(actor,kind,bucket,hits) VALUES($1,$2,floor(extract(epoch from now())/3600)::bigint,1) ON CONFLICT(actor,kind,bucket) DO UPDATE SET hits=protected_teen_limits.hits+1 WHERE protected_teen_limits.hits<$3 RETURNING hits",[id,kind,max]);
 return !!x;
}
const protectedSelection="p.id,p.display_name,COALESCE(t.bio,'') AS bio,COALESCE(t.avatar,'initials') AS avatar";
async function protectedProfile(db,id){return protectedOne(db,`SELECT ${protectedSelection} FROM protected_members p LEFT JOIN protected_teen_profiles t ON p.id=t.id WHERE p.id=$1 AND protected_social_teen(p.id)`,[id]);}
async function protectedPeople(db,id){return protectedRows(db,`SELECT ${protectedSelection} FROM protected_members p LEFT JOIN protected_teen_profiles t ON p.id=t.id WHERE protected_social_connected($1,p.id) ORDER BY lower(p.display_name),p.id LIMIT 100`,[id]);}
async function protectedConnected(db,id,peer){return typeof peer==='string'&&!!(await protectedOne(db,'SELECT protected_social_connected($1,$2) AS v',[id,peer]))?.v;}
const protectedSocialRoutes=new Set(['/api/teen/profile','/api/teen/people','/api/teen/connections','/api/teen/feed','/api/teen/posts','/api/teen/messages','/api/teen/block','/api/teen/report']);
export async function protectedSocialRoute({db,actor,method,path,body,query={}}){
 const url=new URL(path,'http://local.invalid'),route=url.pathname;
 const postDelete=route.match(/^\/api\/teen\/posts\/([^/]+)$/);
 const dmDelete=route.match(/^\/api\/teen\/messages\/([^/]+)$/);
 if(!protectedSocialRoutes.has(route)&&!postDelete&&!dmDelete)return null;
 if(!actor)return protectedSocialNo(401,'Sign in required.');
 if(actor.role!=='teen'||actor.verified!==true||actor.active!==true)return protectedSocialNo();
 return db.transaction(async tx=>{
  const id=actor.id;
  // Serialize all social writes with the same database lock, including checks before mutation.
  if(method!=='GET')await protectedRun(tx,"SELECT pg_advisory_xact_lock(794824)",[]);
  if(!(await protectedOne(tx,'SELECT protected_social_teen($1) AS active',[id]))?.active)return protectedSocialNo();
  if(method==='GET'&&route==='/api/teen/profile')return protectedSocialOK({profile:await protectedProfile(tx,id)});
  if(method==='POST'&&route==='/api/teen/profile'){
   if(!protectedAllowed(body,'display_name','bio','avatar')||!protectedTextOnly(body.display_name,32)||!protectedTextOnly(body.bio,120,true)||!protectedAvatars.has(body.avatar))return protectedSocialNo(400,'Choose a built-in avatar and valid nickname/bio.');
   if(!await protectedQuota(tx,id,'profile',10))return protectedSocialNo(429);
   await protectedRun(tx,'UPDATE protected_members SET display_name=$2 WHERE id=$1 AND protected_social_teen(id)',[id,body.display_name]);
   await protectedRun(tx,'INSERT INTO protected_teen_profiles(id,bio,avatar) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET bio=excluded.bio,avatar=excluded.avatar',[id,body.bio,body.avatar]);
   return protectedSocialOK({profile:await protectedProfile(tx,id)});
  }
  if(method==='GET'&&route==='/api/teen/people')return protectedSocialOK({people:await protectedPeople(tx,id)});
  if(method==='GET'&&route==='/api/teen/connections'){
   const requests=await protectedRows(tx,`SELECT p.id,p.display_name FROM protected_teen_connections c JOIN protected_members p ON p.id=c.requester WHERE NOT c.accepted AND c.requester<>$1 AND $1 IN(c.a,c.b) AND c.created>now()-interval '7 days' AND protected_social_unblocked($1,p.id) ORDER BY c.created DESC LIMIT 50`,[id]);
   return protectedSocialOK({requests,people:await protectedPeople(tx,id)});
  }
  if(method==='POST'&&route==='/api/teen/connections'){
   if(!protectedAllowed(body,'action','peer','code'))return protectedSocialNo(400);
   const {action,peer,code}=body;
   if(action==='generate'){
    if(!await protectedQuota(tx,id,'code',5))return protectedSocialNo(429);
    const token=Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join('');
    await protectedRun(tx,'DELETE FROM protected_teen_codes WHERE owner=$1 OR expires<now()',[id]);
    await protectedRun(tx,"INSERT INTO protected_teen_codes(hash,owner,expires) VALUES($1,$2,now()+interval '10 minutes')",[await protectedSocialHash(token),id]);return protectedSocialOK({code:token});
   }
   if(action==='request'){
    if(typeof code!=='string'||code.length>100)return protectedSocialNo(400);
    if(!await protectedQuota(tx,id,'request',8))return protectedSocialNo(429);
    const c=await protectedOne(tx,'SELECT owner FROM protected_teen_codes WHERE hash=$1 AND expires>now()',[await protectedSocialHash(code)]);
    if(!c||!(await protectedOne(tx,'SELECT protected_social_unblocked($1,$2) AS v',[id,c.owner]))?.v)return protectedSocialNo(404);
    const n=await protectedOne(tx,'SELECT count(*)::int AS n FROM protected_teen_connections WHERE $1 IN(a,b)',[id]);const n2=await protectedOne(tx,'SELECT count(*)::int AS n FROM protected_teen_connections WHERE $1 IN(a,b)',[c.owner]);if(n.n>=100||n2.n>=100)return protectedSocialNo(429);
    await protectedRun(tx,'DELETE FROM protected_teen_codes WHERE hash=$1',[await protectedSocialHash(code)]);
    await protectedRun(tx,'INSERT INTO protected_teen_connections(a,b,requester) VALUES(least($1,$2),greatest($1,$2),$1) ON CONFLICT(a,b) DO NOTHING',[id,c.owner]);return protectedSocialOK();
   }
   if(typeof peer!=='string'||!['approve','reject','remove'].includes(action))return protectedSocialNo(400);
   if(action==='approve'){
    const c=await protectedOne(tx,"UPDATE protected_teen_connections SET accepted=true WHERE a=least($1,$2) AND b=greatest($1,$2) AND requester=$2 AND NOT accepted AND created>now()-interval '7 days' AND protected_social_unblocked($1,$2) RETURNING a",[id,peer]);
    return c?protectedSocialOK():protectedSocialNo(404);
   }
   await protectedRun(tx,'DELETE FROM protected_teen_connections WHERE a=least($1,$2) AND b=greatest($1,$2) AND ($3=\'remove\' OR (requester=$2 AND NOT accepted))',[id,peer,action]);
   // Disconnect immediately removes past private communications both ways.
   if(action==='remove')await protectedRun(tx,'DELETE FROM protected_teen_messages WHERE (author=$1 AND recipient=$2) OR (author=$2 AND recipient=$1)',[id,peer]);
   return protectedSocialOK();
  }
  if(method==='GET'&&route==='/api/teen/feed'){
   const posts=await protectedRows(tx,`SELECT n.id,n.body AS text,n.created,json_build_object('id',p.id,'display_name',p.display_name,'bio',COALESCE(t.bio,''),'avatar',COALESCE(t.avatar,'initials')) AS author FROM protected_teen_posts n JOIN protected_members p ON p.id=n.author LEFT JOIN protected_teen_profiles t ON t.id=p.id WHERE protected_social_post_visible($1,n.author) AND n.created>now()-interval '30 days' ORDER BY n.created DESC LIMIT 100`,[id]);return protectedSocialOK({posts});
  }
  if(method==='POST'&&route==='/api/teen/posts'){
   if(!protectedAllowed(body,'text','audience')||body.audience!=='followers'||!protectedTextOnly(body.text,500))return protectedSocialNo(400,'Only follower-only text posts are available.');
   if(!await protectedQuota(tx,id,'post',12))return protectedSocialNo(429);
   const uid=crypto.randomUUID();await protectedRun(tx,'INSERT INTO protected_teen_posts(id,author,body,audience) VALUES($1,$2,$3,$4)',[uid,id,body.text,'followers']);return protectedSocialResponse(201,{id:uid});
  }
  if(method==='DELETE'&&postDelete){
   await protectedRun(tx,'DELETE FROM protected_teen_posts WHERE id=$1 AND author=$2',[postDelete[1],id]);return protectedSocialOK();
  }
  if(method==='GET'&&route==='/api/teen/messages'){
   const peer=query.peer??url.searchParams.get('peer');if(!await protectedConnected(tx,id,peer))return protectedSocialNo(404);
   return protectedSocialOK({messages:await protectedRows(tx,`SELECT id,author,recipient,body AS text,created FROM protected_teen_messages WHERE ((author=$1 AND recipient=$2) OR (author=$2 AND recipient=$1)) AND protected_social_connected(author,recipient) AND created>now()-interval '7 days' ORDER BY created DESC LIMIT 100`,[id,peer])});
  }
  if(method==='POST'&&route==='/api/teen/messages'){
   if(!protectedAllowed(body,'peer','text')||!protectedTextOnly(body.text,500))return protectedSocialNo(400);
   if(!await protectedConnected(tx,id,body.peer))return protectedSocialNo(404);
   if(!await protectedQuota(tx,id,'message',60))return protectedSocialNo(429);
   const uid=crypto.randomUUID();await protectedRun(tx,'INSERT INTO protected_teen_messages(id,author,recipient,body) VALUES($1,$2,$3,$4)',[uid,id,body.peer,body.text]);return protectedSocialResponse(201,{id:uid});
  }
  if(method==='DELETE'&&dmDelete){await protectedRun(tx,'DELETE FROM protected_teen_messages WHERE id=$1 AND author=$2',[dmDelete[1],id]);return protectedSocialOK();}
  if(method==='POST'&&route==='/api/teen/block'){
   if(!protectedAllowed(body,'peer')||typeof body.peer!=='string'||body.peer===id)return protectedSocialNo(400);
   // Do not turn block into an oracle for guessed member IDs. Only a visible connection/request or an existing block can be acted on.
   const eligible=await protectedOne(tx,"SELECT 1 WHERE protected_social_teen($2) AND (EXISTS(SELECT 1 FROM protected_teen_connections WHERE a=least($1,$2) AND b=greatest($1,$2) AND (accepted OR requester=$2)) OR EXISTS(SELECT 1 FROM protected_teen_blocks WHERE actor=$1 AND peer=$2))",[id,body.peer]);if(!eligible)return protectedSocialNo(404);
   if(!await protectedQuota(tx,id,'block',40))return protectedSocialNo(429);
   await protectedRun(tx,'INSERT INTO protected_teen_blocks(actor,peer) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,body.peer]);
   await protectedRun(tx,'DELETE FROM protected_teen_connections WHERE a=least($1,$2) AND b=greatest($1,$2)',[id,body.peer]);
   await protectedRun(tx,'DELETE FROM protected_teen_messages WHERE (author=$1 AND recipient=$2) OR (author=$2 AND recipient=$1)',[id,body.peer]);return protectedSocialOK();
  }
  if(method==='POST'&&route==='/api/teen/report'){
   if(!protectedAllowed(body,'type','target','reason')||!protectedTextOnly(body.reason,240)||typeof body.target!=='string')return protectedSocialNo(400);
   let visible=false; const target=body.target;
   if(body.type==='profile')visible=await protectedConnected(tx,id,target);
   if(body.type==='post')visible=!!(await protectedOne(tx,"SELECT 1 FROM protected_teen_posts WHERE id=$1 AND author<>$2 AND protected_social_post_visible($2,author) AND created>now()-interval '30 days'",[target,id]));
   if(body.type==='message')visible=!!(await protectedOne(tx,"SELECT 1 FROM protected_teen_messages WHERE id=$1 AND recipient=$2 AND protected_social_connected(author,recipient) AND created>now()-interval '7 days'",[target,id]));
   if(!visible)return protectedSocialNo(404);
   if(!await protectedQuota(tx,id,'report',15))return protectedSocialNo(429);
   const uid=crypto.randomUUID();await protectedRun(tx,'INSERT INTO protected_teen_reports(id,reporter,type,target,reason) VALUES($1,$2,$3,$4,$5)',[uid,id,body.type,target,body.reason]);return protectedSocialResponse(201,{id:uid});
  }
  return protectedSocialNo(404);
 });
}
