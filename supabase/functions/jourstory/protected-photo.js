// Accept a fixed 128x128 raw RGB pixel array, never arbitrary file bytes.
// The server constructs the PNG itself: no EXIF, active content or arbitrary chunks.
const PROTECTED_PHOTO_SIDE=128;
function protectedU32(n){return new Uint8Array([(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255])}
function protectedJoin(...parts){const out=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let pos=0;for(const part of parts){out.set(part,pos);pos+=part.length}return out}
function protectedCRC(bytes){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return (crc^0xffffffff)>>>0}
function protectedChunk(name,payload){const raw=protectedJoin(new TextEncoder().encode(name),payload);return protectedJoin(protectedU32(payload.length),raw,protectedU32(protectedCRC(raw)))}
export async function protectedPhotoDecode(input){
 const n=PROTECTED_PHOTO_SIDE;
 if(typeof input!=='string'||input.length!==4*n*n||!/^[A-Za-z0-9+/]+$/.test(input))return null;
 let pixel;try{pixel=Uint8Array.from(atob(input),c=>c.charCodeAt(0))}catch{return null}
 if(pixel.length!==n*n*3)return null;
 const scan=new Uint8Array(n*(1+n*3));for(let y=0;y<n;y++)scan.set(pixel.subarray(y*n*3,(y+1)*n*3),y*(1+n*3)+1);
 const packed=new Uint8Array(await new Response(new Blob([scan]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
 const png=protectedJoin(new Uint8Array([137,80,78,71,13,10,26,10]),protectedChunk('IHDR',protectedJoin(protectedU32(n),protectedU32(n),new Uint8Array([8,2,0,0,0]))),protectedChunk('IDAT',packed),protectedChunk('IEND',new Uint8Array()));
 let text='';for(let i=0;i<png.length;i+=4096)text+=String.fromCharCode(...png.subarray(i,i+4096));
 return btoa(text);
}
export async function protectedPhotoRoute(request,env,member,{first,rows,run,json,err,body}){
 const path=new URL(request.url).pathname,db=env.DB;
 if(path==='/api/teen/photo'&&request.method==='GET'){
  const target=new URL(request.url).searchParams.get('member')||member;
  const r=await first(db,`SELECT p.png,p.status,p.revision FROM protected_photos p WHERE member=? AND protected_social_teen(member) AND (member=? OR (p.status='approved' AND protected_social_connected(?,member)))`,target,member,member);
  return r?json({photo:r.png,status:r.status,revision:r.revision}):json({photo:null});
 }
 if(path==='/api/teen/photo'&&request.method==='POST'){
  const d=await body(request,100000);if(!d||Object.keys(d).length!==1||typeof d.pixels!=='string')return err('Choose a profile photo.');
  await first(db,"SELECT pg_advisory_xact_lock(794824)");
  if(!await first(db,'SELECT 1 WHERE protected_social_teen(?)',member))return err('Protected account unavailable.',403);
  const recent=await first(db,"SELECT 1 FROM protected_photos WHERE member=? AND created_at>clock_timestamp()-interval '10 seconds'",member);if(recent)return err('Please wait before replacing your photo.',429);
  const png=await protectedPhotoDecode(d.pixels);if(!png)return err('Invalid profile photo.');
  await run(db,"INSERT INTO protected_photos(member,revision,png,status) VALUES(?,?,?,'pending') ON CONFLICT(member) DO UPDATE SET revision=excluded.revision,png=excluded.png,status='pending',created_at=clock_timestamp()",member,crypto.randomUUID(),png);
  return json({status:'pending'});
 }
 if(path==='/api/teen/photo'&&request.method==='DELETE'){await run(db,'DELETE FROM protected_photos WHERE member=?',member);return json({ok:true})}
 return null;
}
export async function protectedPhotoReview(request,env,{first,rows,run,json,err,body}){
 const db=env.DB;
 if(request.method==='GET')return json({photos:await rows(db,"SELECT member,revision,png,status FROM protected_photos WHERE status='pending' ORDER BY created_at LIMIT 25")});
 if(request.method!=='POST')return err('Method unavailable.',405);
 const d=await body(request);if(typeof d.member!=='string'||typeof d.revision!=='string'||!['approve','reject'].includes(d.action))return err('Choose an exact photo revision.');
 const r=await first(db,"UPDATE protected_photos SET status=? WHERE member=? AND revision=? AND status='pending' AND protected_social_teen(member) RETURNING member",d.action==='approve'?'approved':'rejected',d.member,d.revision);
 return r?json({ok:true}):err('Photo has changed.',409);
}
