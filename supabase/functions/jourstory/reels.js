/* Private beta short clips: conservative MP4 validation; no external URLs or transcoding service. */
const reelLimit=12*1024*1024, reelMaxSeconds=60, reelGlobal=30, reelMember=30, reelMonth=1024**3, reelStorage=240*1024*1024;
const reelInvalid=()=>new Error('Choose a standard, non-fragmented H.264 MP4 (optional AAC sound), up to 60 seconds, 1080p and 12 MiB. Export a small MP4 if your camera format is unsupported.');
export function reelBytes(data){
 if(typeof data!=='string'||!/^data:video\/mp4;base64,[A-Za-z0-9+/]+={0,2}$/.test(data)||data.length>Math.ceil(reelLimit/3)*4+32)throw reelInvalid();
 let bytes;try{const raw=atob(data.slice('data:video/mp4;base64,'.length));bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)}catch{throw reelInvalid()}
 if(!bytes.length||bytes.length>reelLimit)throw reelInvalid();
 const dv=new DataView(bytes.buffer), u32=o=>dv.getUint32(o), u16=o=>dv.getUint16(o), txt=(o,l=4)=>String.fromCharCode(...bytes.slice(o,o+l));
 let count=0;
 function boxes(start,end){
  const found=[];let p=start;
  while(p<end){
   if(end-p<8||++count>3000)throw reelInvalid();let size=u32(p),type=txt(p+4),header=8;
   if(size===1){if(end-p<16||u32(p+8)!==0)throw reelInvalid();size=u32(p+12);header=16}
   if(size< header||p+size>end||!(/^[\x20-\x7e]{4}$/.test(type)||type==='©xyz'))throw reelInvalid();
   found.push({type,start:p,p:p+header,end:p+size,header});p+=size;
  }
  return found;
 }
 function only(list,name,required=true){const v=list.filter(x=>x.type===name);if(v.length>1||(required&&!v.length))throw reelInvalid();return v[0]}
 // Clear optional metadata and padding in place so absolute sample offsets remain valid.
 // No original file name, editor, location or creation timestamps are retained.
 function clearBox(x){bytes.set([102,114,101,101],x.start+4);bytes.fill(0,x.p,x.end)}
 function allow(list,types){for(const x of list){if(['free','skip','wide','udta','meta','uuid','©xyz','loci'].includes(x.type)){clearBox(x);continue}if(!types.includes(x.type))throw reelInvalid()}}
 function duration(x,track=false,scale=0){
  const v=bytes[x.p];if(![0,1].includes(v))throw reelInvalid();
  // movie/media header: v0 creation+modification (4B each), v1 (8 each)
  const time=x.p+(v?20:12), dur=track?x.p+(v?28:20):time+4;
  if(dur+(v?8:4)>x.end)throw reelInvalid();
  const timescale=track?scale:u32(time);if(!timescale)throw reelInvalid();
  const ticks=v?Number(dv.getBigUint64(dur)):u32(dur),sec=ticks/timescale;
  if(!Number.isFinite(sec)||sec<=0||sec>reelMaxSeconds)throw reelInvalid();
  bytes.fill(0,x.p+4,x.p+(v?20:12));return {sec,timescale};
 }
 const top=boxes(0,bytes.length);allow(top,['ftyp','moov','mdat']);
 const f=only(top,'ftyp'),moov=only(top,'moov'),mdat=only(top,'mdat');
 if(f.p!==8||f.end-f.p<8||!['isom','iso2','mp41','mp42','avc1','M4V ','MSNV'].includes(txt(f.p))||mdat.end<=mdat.p)throw reelInvalid();
 const movie=boxes(moov.p,moov.end);allow(movie,['mvhd','trak']);const mv=duration(only(movie,'mvhd'));
 const tracks=movie.filter(x=>x.type==='trak');if(tracks.length<1||tracks.length>2)throw reelInvalid();
 let videos=0,sounds=0,seconds=mv.sec;
 for(const t of tracks){
  const track=boxes(t.p,t.end);allow(track,['tkhd','edts','mdia']);const tkhd=only(track,'tkhd'),tk=duration(tkhd,true,mv.timescale);
  seconds=Math.max(seconds,tk.sec);
  const mdia=only(track,'mdia'),media=boxes(mdia.p,mdia.end);allow(media,['mdhd','hdlr','minf']);
  const md=duration(only(media,'mdhd'));seconds=Math.max(seconds,md.sec);
  const handler=only(media,'hdlr');if(handler.end-handler.p<24)throw reelInvalid();
  const kind=txt(handler.p+8);bytes.fill(0,handler.p+24,handler.end);
  if(kind==='vide')videos++;else if(kind==='soun')sounds++;else throw reelInvalid();
  if(videos>1||sounds>1)throw reelInvalid();
  // Restrict edit lists to the ordinary forward-playback mapping.
  let mediaTrim=0;const edts=only(track,'edts',false);if(edts){const es=boxes(edts.p,edts.end);allow(es,['elst']);const elst=only(es,'elst');const version=bytes[elst.p],n=u32(elst.p+4),width=version===0?12:version===1?20:0;if(!width||n<1||n>2||elst.p+8+n*width!==elst.end)throw reelInvalid();let total=0,trim=Infinity;for(let i=0;i<n;i++){const o=elst.p+8+i*width,d=version?Number(dv.getBigUint64(o)):u32(o),med=version?Number(dv.getBigInt64(o+8)):dv.getInt32(o+4);if(med< -1||med/md.timescale>reelMaxSeconds||u16(o+width-4)!==1||u16(o+width-2)!==0)throw reelInvalid();if(med>=0)trim=Math.min(trim,med);total+=d}if(total/mv.timescale>reelMaxSeconds||!Number.isFinite(trim))throw reelInvalid();mediaTrim=trim}
  const minf=only(media,'minf'),mi=boxes(minf.p,minf.end);allow(mi,['vmhd','smhd','dinf','stbl']);
  only(mi,kind==='vide'?'vmhd':'smhd');
  // Data references must be local, not an external network URL.
  const dinf=only(mi,'dinf'),di=boxes(dinf.p,dinf.end);allow(di,['dref']);const dr=only(di,'dref');
  if(dr.end-dr.p<8||u32(dr.p+4)!==1)throw reelInvalid();
  const refs=boxes(dr.p+8,dr.end);if(refs.length!==1||refs[0].type!=='url '||refs[0].end-refs[0].p!==4||u32(refs[0].p)!==1)throw reelInvalid();
  const stbl=only(mi,'stbl'),st=boxes(stbl.p,stbl.end);allow(st,['stsd','stts','ctts','stsc','stsz','stco','co64','stss','sdtp','sgpd','sbgp']);
  const sd=only(st,'stsd');if(sd.end-sd.p<8||u32(sd.p+4)!==1)throw reelInvalid();const entries=boxes(sd.p+8,sd.end);
  if(entries.length!==1)throw reelInvalid();const se=entries[0];
  if(se.end-se.p<8||u16(se.p+6)!==1)throw reelInvalid();
  if(kind==='vide'){
   if(se.type!=='avc1'||se.end-se.p<78)throw reelInvalid();
   const w=u16(se.p+24),h=u16(se.p+26);if(!w||!h||Math.max(w,h)>1920||Math.min(w,h)>1080)throw reelInvalid();
   bytes.fill(0,se.p+42,se.p+74); // compressor name
   const codec=boxes(se.p+78,se.end);allow(codec,['avcC','pasp','colr','clap','btrt']);const avc=only(codec,'avcC');if(avc.end-avc.p<7||bytes[avc.p]!==1)throw reelInvalid();
  }else{
   if(se.type!=='mp4a'||se.end-se.p<28||u16(se.p+8)!==0)throw reelInvalid();
   const codec=boxes(se.p+28,se.end);allow(codec,['esds','btrt']);only(codec,'esds');
  }
  // Sample timing independently corroborates the container durations, and
  // sample tables must describe media within the single local mdat payload.
  const ts=only(st,'stts');if(ts.end-ts.p<8)throw reelInvalid();
  const n=u32(ts.p+4);if(n<1||n>100000||ts.p+8+n*8!==ts.end)throw reelInvalid();let sampleCount=0,ticks=0;
  for(let i=0;i<n;i++){const c=u32(ts.p+8+i*8),dt=u32(ts.p+12+i*8);if(!c||!dt)throw reelInvalid();sampleCount+=c;ticks+=c*dt}
  if(!Number.isSafeInteger(ticks)||sampleCount>100000||ticks/md.timescale>reelMaxSeconds||!sampleCount)throw reelInvalid();
  seconds=Math.max(seconds,ticks/md.timescale);
  const cts=only(st,'ctts',false);if(cts){if(cts.end-cts.p<8||![0,1].includes(bytes[cts.p]))throw reelInvalid();const cn=u32(cts.p+4);if(!cn||cn>sampleCount||cts.p+8+cn*8!==cts.end)throw reelInvalid();let ct=0,stIndex=0,remain=u32(ts.p+8),decode=0,maxPresentation=0;for(let i=0;i<cn;i++){let c=u32(cts.p+8+i*8),off=bytes[cts.p]===0?u32(cts.p+12+i*8):dv.getInt32(cts.p+12+i*8);if(!c||Math.abs(off)/md.timescale>reelMaxSeconds)throw reelInvalid();ct+=c;if(ct>sampleCount)throw reelInvalid();while(c){const take=Math.min(c,remain),delta=u32(ts.p+12+stIndex*8);decode+=take*delta;maxPresentation=Math.max(maxPresentation,decode+off);c-=take;remain-=take;if(!remain&&stIndex<n-1){stIndex++;remain=u32(ts.p+8+stIndex*8)}}}const visibleEnd=Math.max(0,maxPresentation-mediaTrim)/md.timescale;if(ct!==sampleCount||visibleEnd>reelMaxSeconds)throw reelInvalid();seconds=Math.max(seconds,visibleEnd)}

  const sz=only(st,'stsz');if(sz.end-sz.p<12||u32(sz.p+8)!==sampleCount)throw reelInvalid();const common=u32(sz.p+4);
  if(sz.p+12+(common?0:sampleCount*4)!==sz.end)throw reelInvalid();
  const co=only(st,'stco',false),c64=only(st,'co64',false),offsets=co||c64;if(!offsets||co&&c64||offsets.end-offsets.p<8)throw reelInvalid();
  const chunks=u32(offsets.p+4),stride=co?4:8;if(!chunks||chunks>sampleCount||offsets.p+8+stride*chunks!==offsets.end)throw reelInvalid();
  const sc=only(st,'stsc');if(sc.end-sc.p<8)throw reelInvalid();const rn=u32(sc.p+4);if(!rn||rn>chunks||sc.p+8+12*rn!==sc.end)throw reelInvalid();
  let rules=[];
  for(let i=0;i<rn;i++){const o=sc.p+8+i*12,from=u32(o),per=u32(o+4);if((i===0?from!==1:from<=rules[i-1].from)||from>chunks||!per||u32(o+8)!==1)throw reelInvalid();rules.push({from,per})}
  let idx=0,r=0;
  for(let i=0;i<chunks;i++){if(r+1<rules.length&&rules[r+1].from===i+1)r++;let pos=co?u32(offsets.p+8+i*4):Number(dv.getBigUint64(offsets.p+8+i*8));if(pos<mdat.p||pos>=mdat.end)throw reelInvalid();for(let j=0;j<rules[r].per;j++){if(idx>=sampleCount)throw reelInvalid();const len=common||u32(sz.p+12+idx*4);if(!len||pos+len>mdat.end)throw reelInvalid();pos+=len;idx++}}
  if(idx!==sampleCount)throw reelInvalid();
 }
 if(videos!==1||!Number.isFinite(seconds)||seconds>reelMaxSeconds)throw reelInvalid();
 return {bytes,seconds:Math.ceil(seconds*1000)/1000};
}
export const reelLimits={maxBytes:reelLimit,maxSeconds:reelMaxSeconds,globalCount:reelGlobal,memberCount:reelMember,monthlyBytes:reelMonth,storageBytes:reelStorage};
