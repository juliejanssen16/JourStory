/* Strictly bounded local artwork; no external sticker services. */
const artMaxBytes=524288,artMaxCount=20,artGlobalBytes=20*1024*1024,artDownloadMonth=512*1024*1024;
const artErr=()=>new Error('Choose a small PNG or GIF (up to 256 × 256, 512 KiB, 40 frames and 12 seconds). Export a simpler image if needed.');
const artTokenPattern=/^art:([es]):([pg]):([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
export const artToken=value=>typeof value==='string'?value.match(artTokenPattern):null;
export const artMarker=a=>'art:'+a.kind+':'+a.format+':'+a.id;
export const artLimits={bytes:artMaxBytes,perMember:artMaxCount,globalBytes:artGlobalBytes,monthlyBytes:artDownloadMonth,width:256,height:256,frames:40,seconds:12};
const artCrcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?(0xedb88320^(c>>>1)):c>>>1;return c>>>0});
function artCRC(bytes){let c=0xffffffff;for(const x of bytes)c=artCrcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function artConcat(parts){const out=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let pos=0;for(const part of parts){out.set(part,pos);pos+=part.length}return out}
async function artPNG(bytes){
 const signature=[137,80,78,71,13,10,26,10];if(bytes.length<45||signature.some((x,i)=>bytes[i]!==x))throw artErr();
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),kept=[bytes.slice(0,8)],idats=[];
 let p=8,width=0,height=0,channels=0,ended=false,ihdr=false,idat=false,idatEnded=false,chunks=0;
 while(p<bytes.length){
  if(p+12>bytes.length||++chunks>1024)throw artErr();
  const n=dv.getUint32(p),end=p+n+12,type=String.fromCharCode(...bytes.slice(p+4,p+8));
  if(end>bytes.length||!(/^[a-zA-Z]{4}$/.test(type))||artCRC(bytes.subarray(p+4,p+8+n))!==dv.getUint32(p+8+n))throw artErr();
  if(!ihdr&&type!=='IHDR')throw artErr();
  if(type==='IHDR'){if(ihdr||n!==13)throw artErr();width=dv.getUint32(p+8);height=dv.getUint32(p+12);const depth=bytes[p+16],color=bytes[p+17];
   if(width<1||width>256||height<1||height>256||depth!==8||![2,6].includes(color)||bytes[p+18]||bytes[p+19]||bytes[p+20])throw artErr();channels=color===6?4:3;ihdr=true;kept.push(bytes.slice(p,end));
  }else if(type==='IDAT'){if(idatEnded||!n)throw artErr();idat=true;idats.push(bytes.slice(p+8,p+8+n));kept.push(bytes.slice(p,end))}
  else if(type==='IEND'){if(n||!idat||end!==bytes.length)throw artErr();ended=true;kept.push(bytes.slice(p,end));break}
  else {if(idat)idatEnded=true;if(type[0]===type[0].toUpperCase()||['acTL','fcTL','fdAT','tRNS'].includes(type))throw artErr()}
  p=end;
 }
 if(!ended)throw artErr();
 // Bound the actual decompressed scanlines, not only declared dimensions.
 const expected=height*(width*channels+1),reader=new Blob(idats).stream().pipeThrough(new DecompressionStream('deflate')).getReader();let total=0;
 try{for(;;){const r=await reader.read();if(r.done)break;if(total+r.value.length>expected){await reader.cancel();throw artErr()}for(let j=0;j<r.value.length;j++)if((total+j)%(width*channels+1)===0&&r.value[j]>4){await reader.cancel();throw artErr()}total+=r.value.length}}finally{reader.releaseLock()}
 if(total!==expected)throw artErr();
 return {bytes:artConcat(kept),format:'p',width,height,frames:1};
}
function artLZW(data,min,pixels,paletteSize){
 // Check stream code sequence and output pixel count, bounding dictionary and decode work.
 if(min<2||min>8||!data.length)throw artErr();
 const clear=1<<min,end=clear+1,first=new Uint16Array(4096),len=new Uint32Array(4096);
 let bit=0,size=min+1,next=end+1,old=-1,total=0,ended=false,seenClear=false;
 for(let i=0;i<clear;i++){first[i]=i;len[i]=1}
 const read=()=>{if(bit+size>data.length*8)return -1;let v=0;for(let j=0;j<size;j++)v|=((data[(bit+j)>>3]>>((bit+j)&7))&1)<<j;bit+=size;return v};
 while(bit<data.length*8){const code=read();if(code<0)break;if(code===clear){size=min+1;next=end+1;old=-1;seenClear=true;continue}if(!seenClear)throw artErr();
  if(code===end){ended=true;break}if(code>next||code>=4096||old<0&&code>=clear)throw artErr();
  if(code<clear&&code>=paletteSize)throw artErr();
  let length,symbol;if(code===next){if(old<0||next>=4096)throw artErr();length=len[old]+1;symbol=first[old]}else{length=len[code];symbol=first[code];if(!length)throw artErr()}
  total+=length;if(total>pixels)throw artErr();
  if(old>=0&&next<4096){first[next]=first[old];len[next]=len[old]+1;next++;if(next===(1<<size)&&size<12)size++}
  old=code;
 }
 if(!ended||total!==pixels||Math.ceil(bit/8)!==data.length)throw artErr();
}
function artGIF(bytes){
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),str=(p,n)=>String.fromCharCode(...bytes.slice(p,p+n)),u16=p=>dv.getUint16(p,true);
 if(bytes.length<14||!['GIF87a','GIF89a'].includes(str(0,6)))throw artErr();
 const width=u16(6),height=u16(8);if(width<1||width>256||height<1||height>256)throw artErr();
 const palette=(bytes[10]&128)?2<<(bytes[10]&7):0;
 let p=13+palette*3;if(p>=bytes.length||palette&&bytes[11]>=palette)throw artErr();
 const header=bytes.slice(0,p);header.set([71,73,70,56,57,97]);const kept=[header];let frames=0,duration=0,gce=null,ended=false,blocks=0;
 function subblocks(){let data=[];for(;;){if(p>=bytes.length||++blocks>100000)throw artErr();const n=bytes[p++];if(!n)break;if(p+n>bytes.length)throw artErr();data.push(bytes.slice(p,p+n));p+=n}return artConcat(data)}
 while(p<bytes.length){if(++blocks>100000)throw artErr();const start=p,tag=bytes[p++];
  if(tag===0x3b){if(p!==bytes.length||!frames||gce)throw artErr();kept.push(bytes.slice(start,p));ended=true;break}
  if(tag===0x21){if(p>=bytes.length)throw artErr();const t=bytes[p++];
   if(t===0xf9){if(gce||p+6>bytes.length||bytes[p]!==4||bytes[p+5]!==0||(bytes[p+1]&0xe0)||((bytes[p+1]>>2)&7)>3||(bytes[p+1]&2))throw artErr();gce=bytes.slice(start,p+6);p+=6}
   else if(t===0xff||t===0xfe){if(t===0xff){if(p>=bytes.length||bytes[p]!==11||p+12>bytes.length)throw artErr();p+=12}subblocks();/* discard all application/comment metadata including loop extensions */}
   else throw artErr();
  }else if(tag===0x2c){
   if(p+9>bytes.length||++frames>40)throw artErr();
   const left=u16(p),top=u16(p+2),w=u16(p+4),h=u16(p+6),flags=bytes[p+8],local=(flags&128)?2<<(flags&7):0;
   if(!w||!h||left+w>width||top+h>height||(flags&0x18))throw artErr();
   const colors=local||palette;if(!colors)throw artErr();p+=9+3*local;if(p>=bytes.length)throw artErr();
   const min=bytes[p++],data=subblocks();artLZW(data,min,w*h,colors);
   // Normalize zero/short frame delays to a gentle minimum, and bound total motion.
   const g=gce||Uint8Array.of(0x21,0xf9,4,0,10,0,0,0);if((g[3]&1)&&g[6]>=colors)throw artErr();
   const delay=Math.max(5,g[4]|(g[5]<<8));if(delay>200||(duration+=delay)>1200)throw artErr();
   g[4]=delay&255;g[5]=delay>>8;kept.push(g,bytes.slice(start,p));gce=null;
  }else throw artErr();
 }
 if(!ended)throw artErr();
 return {bytes:artConcat(kept),format:'g',width,height,frames};
}
export async function artBytes(data){
 if(typeof data!=='string'||data.length>Math.ceil(artMaxBytes/3)*4+40)throw artErr();
 const m=data.match(/^data:image\/(png|gif);base64,([A-Za-z0-9+/]+={0,2})$/);if(!m)throw artErr();
 let bytes;try{bytes=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0))}catch{throw artErr()}
 if(!bytes.length||bytes.length>artMaxBytes)throw artErr();
 const r=m[1]==='png'?await artPNG(bytes):artGIF(bytes);if(r.bytes.length>artMaxBytes)throw artErr();return r;
}
const artFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
export async function artReady(db,env){return !env.JOURSTORY_COMMUNITY_PAUSED&&!!(await artFirst(db,'SELECT custom_art_ready() AS ready'))?.ready;}
export async function artShareable(db,env,owner,marker){
 const m=artToken(marker);if(!m||!await artReady(db,env))return false;
 return !!await artFirst(db,'SELECT 1 FROM custom_art WHERE id=? AND owner=? AND kind=? AND format=?',m[3],owner,m[1],m[2]);
}
export async function artVisible(db,env,viewer,id){
 if(!await artReady(db,env))return null;
 const a=await artFirst(db,'SELECT * FROM custom_art WHERE id=?',id);if(!a)return null;
 if(a.owner===viewer)return a;
 const marker=artMarker(a),t=Date.now();
 if(!await artFirst(db,`SELECT 1 WHERE EXISTS(SELECT 1 FROM profiles p JOIN signup_control g ON g.slot=1 WHERE p.id=? AND p.age_confirmed=1 AND p.accepted_version=g.policy_version) AND member_visible(?,?)`,a.owner,viewer,a.owner))return null;
 const ok=await artFirst(db,`SELECT 1 WHERE
 EXISTS(SELECT 1 FROM posts p WHERE p.gif_id=? AND p.author=? AND post_visible(?,p.id))
 OR EXISTS(SELECT 1 FROM comments c JOIN posts p ON p.id=c.post WHERE c.gif_id=? AND c.author=? AND c.hidden=0 AND comment_thread_visible(?,c.id,p.author))
 OR EXISTS(SELECT 1 FROM direct_messages m JOIN profiles sender ON sender.id=m.author JOIN profiles receiver ON receiver.id=m.recipient
 JOIN signup_control g ON g.slot=1 JOIN dm_control dc ON dc.slot=1
 WHERE m.gif_id=? AND m.author=? AND m.recipient=? AND m.hidden=0 AND m.expires>?
 AND sender.dm_enabled AND receiver.dm_enabled AND dc.enabled AND dc.reviewed_at IS NOT NULL
 AND sender.age_confirmed=1 AND receiver.age_confirmed=1 AND sender.accepted_version=g.policy_version AND receiver.accepted_version=g.policy_version
 AND approved_viewer(m.author,m.recipient) AND approved_viewer(m.recipient,m.author))
 OR EXISTS(SELECT 1 FROM chat_group_messages m JOIN chat_groups g ON g.id=m.group_id JOIN chat_group_members u ON u.group_id=g.id
 JOIN dm_control dc ON dc.slot=1
 WHERE m.gif_id=? AND m.author=? AND m.hidden=0 AND m.expires>? AND g.opened IS NOT NULL AND g.closed_at IS NULL
 AND u.profile_id=? AND u.accepted_at IS NOT NULL AND dc.enabled AND dc.reviewed_at IS NOT NULL AND group_roster_eligible(g.id))`,
 marker,a.owner,viewer,marker,a.owner,viewer,marker,a.owner,viewer,t,marker,a.owner,t,viewer);
 return ok?a:null;
}
export async function artCaptureReport(db,env,report,viewer,marker){
 const m=artToken(marker);if(!m)return;
 // Evidence may be recorded only for media the reporting member could access.
 const a=await artVisible(db,env,viewer,m[3]);if(!a||artMarker(a)!==marker)return;
 await db.prepare('INSERT INTO custom_art_reports(report,asset,marker,object_key,format,expires) VALUES(?,?,?,?,?,?)').bind(report,a.id,marker,a.object_key,a.format,Date.now()+30*86400000).run();
}
export async function artOwnExport(db,id){
 const result=await db.prepare('SELECT id,kind,format,label,bytes,width,height,frames,created FROM custom_art WHERE owner=? ORDER BY created DESC,id').bind(id).all();
 return (result.results||[]).map(a=>({...a,marker:artMarker(a),media:'/media/export/art/'+a.id}));
}
