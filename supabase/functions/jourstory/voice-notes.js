const vnFirst=(db,s,...p)=>db.prepare(s).bind(...p).first();
const vnRows=async(db,s,...p)=>(await db.prepare(s).bind(...p).all()).results||[];
const vnRun=(db,s,...p)=>db.prepare(s).bind(...p).run();
const vnDay=86400000,vnMiB=1048576;
const vnReply=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private,no-store'}});
const vnError=(error,status=400)=>vnReply({error},status);
const vnThrow=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
const vnId=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
export function voiceDecode(data){
 if(typeof data!=='string')vnThrow('Record a valid voice note.');
 const m=data.match(/^data:audio\/wav;base64,([A-Za-z0-9+/]+={0,2})$/);
 if(!m||m[1].length>1280060)vnThrow('Voice notes must be 30 seconds or shorter.');
 let bytes;try{bytes=Uint8Array.from(atob(m[1]),c=>c.charCodeAt(0))}catch{vnThrow('Voice note could not be decoded.')}
 const n=bytes.length;if(n<46||n>960044||(n-44)%2)vnThrow('Voice note size is invalid.');
 const v=new DataView(bytes.buffer),tag=(i,x)=>[...x].every((c,j)=>bytes[i+j]===c.charCodeAt(0));
 // Only one canonical PCM fmt chunk plus one data chunk. No extra metadata, trailing
 // chunks, compressed codecs, arbitrary MIME, or hidden attachments.
 if(!tag(0,'RIFF')||v.getUint32(4,true)!==n-8||!tag(8,'WAVE')||!tag(12,'fmt ')||v.getUint32(16,true)!==16||v.getUint16(20,true)!==1||v.getUint16(22,true)!==1||v.getUint32(24,true)!==16000||v.getUint32(28,true)!==32000||v.getUint16(32,true)!==2||v.getUint16(34,true)!==16||!tag(36,'data')||v.getUint32(40,true)!==n-44)vnThrow('Voice note must be canonical mono 16 kHz PCM audio.');
 return {bytes,durationMs:Math.ceil((n-44)/32)};
}
async function vnGate(db,env){
 const g=await vnFirst(db,'SELECT v.enabled,v.reviewed_at,c.mode,c.instant_operated,c.community_paused,c.controller_reviewed_at,c.controller_review_version,c.policy_version,c.safety_checked_at FROM voice_control v CROSS JOIN signup_control c WHERE v.slot=1 AND c.slot=1');
 return {g,available:!!g?.enabled&&!!g.reviewed_at&&g.mode==='invite'&&!g.instant_operated&&!g.community_paused&&!env.JOURSTORY_COMMUNITY_PAUSED&&!!g.controller_reviewed_at&&g.controller_review_version===g.policy_version&&g.safety_checked_at>Date.now()-vnDay};
}
export async function voiceAvailable(env,me){return !!me&&!!(await vnGate(env.DB,env)).available;}
export async function voiceControl(request,env,admin,helpers){
 if(!admin)return vnError('Owner only.',403);
 const db=env.DB,status=await vnGate(db,env),g=status.g;
 if(request.method==='GET')return vnReply({enabled:!!g?.enabled,available:status.available,reviewedAt:g?.reviewed_at||null});
 const d=await helpers.body(request);
 if(request.method!=='POST'||typeof d.enabled!=='boolean')return vnError('Choose a voice-note setting.');
 if(d.enabled&&(d.reviewed!==true||d.monitor!==true||!g||g.mode!=='invite'||g.instant_operated||g.community_paused||env.JOURSTORY_COMMUNITY_PAUSED||!g.controller_reviewed_at||g.controller_review_version!==g.policy_version||!g.safety_checked_at||g.safety_checked_at<=Date.now()-vnDay))return vnError('Complete the invited-adult audio and current daily safety review first.',403);
 await vnRun(db,'UPDATE voice_control SET enabled=?,reviewed_at=? WHERE slot=1',d.enabled,d.enabled?Date.now():null);return vnReply({ok:true});
}
export async function voicePrepare(env,me,d){
 if(d.voice==null)return null;
 if(!await voiceAvailable(env,me)||d.voiceReviewed!==true)vnThrow('Voice notes require the owner’s current safety review and your audio privacy confirmation.');
 if(!env.BUCKET)vnThrow('Voice-note storage is unavailable.',507);
 const decoded=voiceDecode(d.voice),db=env.DB,id=me.id,t=Date.now();
 await vnFirst(db,"SELECT pg_advisory_xact_lock(hashtext('jourstory-voice-upload'))");
 const use=await vnFirst(db,'SELECT COALESCE(sum(bytes),0) AS total,COALESCE(sum(bytes) FILTER(WHERE owner=?),0) AS own FROM voice_assets',id);
 if(Number(use.total)+decoded.bytes.length>64*vnMiB||Number(use.own)+decoded.bytes.length>16*vnMiB)vnThrow('Voice-note storage is full. Delete some old voice notes and try later.',507);
 const bucket=Math.floor(t/vnDay)*vnDay,limited=await vnFirst(db,"INSERT INTO interaction_limits(actor,kind,bucket,hits) VALUES(?,'voice-write',?,1) ON CONFLICT(actor,kind,bucket) DO UPDATE SET hits=interaction_limits.hits+1 WHERE interaction_limits.hits<20 RETURNING hits",id,bucket);
 if(!limited)vnThrow('Daily voice-note limit reached. Try tomorrow.',400);
 if(!await voiceAvailable(env,me))vnThrow('Voice notes are paused.');
 const asset=crypto.randomUUID(),key='voice/'+asset;
 await env.BUCKET.put(key,decoded.bytes,{httpMetadata:{contentType:'audio/wav'}});
 await vnRun(db,'INSERT INTO voice_assets(id,owner,object_key,bytes,duration_ms,created) VALUES(?,?,?,?,?,?)',asset,id,key,decoded.bytes.length,decoded.durationMs,t);
 return {id:asset,durationMs:decoded.durationMs};
}
const vnColumn=kind=>({post:'post',comment:'comment_id',message:'message'}[kind]);
export async function voiceAttach(db,kind,ref,asset){if(asset){const col=vnColumn(kind);if(!col)throw Error('Invalid voice source');await vnRun(db,'INSERT INTO voice_notes(asset,'+col+') VALUES(?,?)',asset.id,ref);}}
export async function voiceMeta(db,kind,items){
 const col=vnColumn(kind),refs=items.map(x=>x.id);if(!col||!refs.length)return items;
 const map=await vnRows(db,'SELECT n.'+col+' AS ref,a.id,a.duration_ms FROM voice_notes n JOIN voice_assets a ON a.id=n.asset WHERE n.'+col+' IN ('+refs.map(()=>'?').join(',')+')',...refs);
 for(const x of items){const a=map.find(m=>m.ref===x.id);x.voice=a?{id:a.id,durationMs:Number(a.duration_ms)}:null}return items;
}
export async function voiceHas(db,kind,ref){const col=vnColumn(kind);return !!(col&&await vnFirst(db,'SELECT 1 FROM voice_notes WHERE '+col+'=?',ref));}
export async function voiceCaptureReport(db,kind,ref,report){const col=vnColumn(kind);if(col)await vnRun(db,'INSERT INTO voice_report_evidence(report,asset,expires) SELECT ?,asset,? FROM voice_notes WHERE '+col+'=? ON CONFLICT(report) DO NOTHING',report,Date.now()+30*vnDay,ref);}
export async function voiceCleanup(env){
 const db=env.DB,t=Date.now(),month=new Date(t).toISOString().slice(0,7);
 await vnRun(db,'DELETE FROM voice_report_evidence WHERE expires<=?',t);
 await vnRun(db,'DELETE FROM voice_egress WHERE month_utc<?',month);await vnRun(db,'DELETE FROM voice_egress_total WHERE month_utc<?',month);
}
async function vnSource(db,asset){return vnFirst(db,`SELECT a.id,a.owner,a.object_key,a.bytes,a.duration_ms,n.post,n.comment_id,n.message,
 p.author AS post_author,p.hidden AS post_hidden,c.author AS comment_author,c.hidden AS comment_hidden,c.post AS comment_post,
 m.author AS message_author,m.recipient,m.hidden AS message_hidden,m.expires
 FROM voice_assets a JOIN voice_notes n ON n.asset=a.id LEFT JOIN posts p ON p.id=n.post LEFT JOIN comments c ON c.id=n.comment_id LEFT JOIN direct_messages m ON m.id=n.message WHERE a.id=?`,asset);}
async function vnVisible(db,s,id,ownExport=false){
 if(!s)return false;
 if(s.post)return ownExport?s.post_author===id&&!s.post_hidden:!!await vnFirst(db,'SELECT 1 WHERE post_visible(?,?)',id,s.post);
 if(s.comment_id)return ownExport?s.comment_author===id&&!s.comment_hidden:!!await vnFirst(db,'SELECT 1 FROM posts p WHERE p.id=? AND post_visible(?,p.id) AND comment_thread_visible(?,?,p.author)',s.comment_post,id,id,s.comment_id);
 if(!s.message||s.message_hidden||s.expires<=Date.now()||id!==s.message_author&&id!==s.recipient)return false;
 if(ownExport&&id===s.message_author)return true;
 return !!await vnFirst(db,'SELECT 1 FROM dm_control d JOIN profiles a ON a.id=? JOIN profiles b ON b.id=? CROSS JOIN signup_control c WHERE d.slot=1 AND c.slot=1 AND d.enabled AND d.reviewed_at IS NOT NULL AND a.dm_enabled AND b.dm_enabled AND a.age_confirmed=1 AND b.age_confirmed=1 AND a.accepted_version=c.policy_version AND b.accepted_version=c.policy_version AND approved_viewer(a.id,b.id) AND approved_viewer(b.id,a.id)',s.message_author,s.recipient);
}
export async function voiceExport(env,id){
 const db=env.DB,candidates=await vnRows(db,'SELECT a.id FROM voice_assets a JOIN voice_notes n ON n.asset=a.id LEFT JOIN direct_messages m ON m.id=n.message WHERE a.owner=? OR m.recipient=? ORDER BY a.created',id,id),out=[];
 for(const a of candidates){const s=await vnSource(db,a.id);if(await vnVisible(db,s,id,true))out.push({id:s.id,durationMs:Number(s.duration_ms),post:s.post,comment:s.comment_id,message:s.message,media:'/media/export/voice/'+s.id})}return out;
}
async function vnEgress(db,id,bytes){
 const month=new Date().toISOString().slice(0,7);await vnFirst(db,"SELECT pg_advisory_xact_lock(hashtext('jourstory-voice-egress'))");
 const total=await vnFirst(db,'SELECT bytes FROM voice_egress_total WHERE month_utc=?',month),own=await vnFirst(db,'SELECT bytes FROM voice_egress WHERE profile_id=? AND month_utc=?',id,month);
 if(Number(total?.bytes||0)+bytes>512*vnMiB||Number(own?.bytes||0)+bytes>128*vnMiB)return false;
 await vnRun(db,'INSERT INTO voice_egress_total(month_utc,bytes) VALUES(?,?) ON CONFLICT(month_utc) DO UPDATE SET bytes=voice_egress_total.bytes+excluded.bytes',month,bytes);
 await vnRun(db,'INSERT INTO voice_egress(profile_id,month_utc,bytes) VALUES(?,?,?) ON CONFLICT(profile_id,month_utc) DO UPDATE SET bytes=voice_egress.bytes+excluded.bytes',id,month,bytes);return true;
}
export async function voiceMedia(request,env,me,admin,{exporting=false,reports=false}={}){
 const db=env.DB,id=me.id,ref=new URL(request.url).pathname.split('/').pop();if(!vnId(ref)||!env.BUCKET)return vnError('Voice note unavailable.',404);
 let s;
 if(reports){if(!admin)return vnError('Voice note unavailable.',404);s=await vnFirst(db,'SELECT a.id,a.object_key,a.bytes FROM voice_report_evidence e JOIN voice_assets a ON a.id=e.asset WHERE e.report=? AND e.expires>?',ref,Date.now());}
 else{s=await vnSource(db,ref);if(!await vnVisible(db,s,id,exporting)||(!exporting&&!await voiceAvailable(env,me)))return vnError('Voice note unavailable.',404);}
 if(!s)return vnError('Voice note unavailable.',404);
 if(!reports&&s.message){await vnFirst(db,"SELECT pg_advisory_xact_lock(hashtextextended(least(?,?) || ':' || greatest(?,?),0))",s.message_author,s.recipient,s.message_author,s.recipient);s=await vnSource(db,ref);if(!await vnVisible(db,s,id,exporting))return vnError('Voice note unavailable.',404)}
 if(!await vnEgress(db,id,Number(s.bytes)))return vnError('The monthly voice playback allowance is reached.',429);
 if(reports){if(!await vnFirst(db,'SELECT 1 FROM voice_report_evidence WHERE report=? AND expires>?',ref,Date.now()))return vnError('Voice note unavailable.',404)}else{const latest=await vnSource(db,ref);if(!await vnVisible(db,latest,id,exporting)||(!exporting&&!await voiceAvailable(env,me)))return vnError('Voice note unavailable.',404)}
 const o=await env.BUCKET.get(s.object_key);if(!o)return vnError('Voice note unavailable.',404);
 return new Response(o.body,{headers:{'content-type':'audio/wav','content-disposition':exporting?'attachment; filename="voice-note.wav"':'inline','cache-control':'private,no-store','x-content-type-options':'nosniff'}});
}
