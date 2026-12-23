export const BUCKET_NAME='jourstory-private-media';
export function storageAdapter(client,db){
 const bucket=client.storage.from(BUCKET_NAME);
 const requireOk=(result)=>{if(result.error)throw new Error('Private media storage failed');return result.data};
 return {
   async put(key,bytes,options){await db.prepare("SELECT pg_advisory_xact_lock(4921290002)").bind().first();const usage=await db.prepare("SELECT COALESCE(sum(CASE WHEN metadata->>'size' ~ '^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END),0) AS size FROM storage.objects WHERE bucket_id=?").bind(BUCKET_NAME).first();if(Number(usage?.size||0)+bytes.byteLength>500000000)throw Object.assign(new Error('JourStory has reached its free media storage limit. Please remove unused photos or post text instead.'),{status:507});if(key.startsWith('reels/')){const clips=await db.prepare("SELECT COALESCE(sum(CASE WHEN metadata->>'size' ~ '^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END),0) AS size FROM storage.objects WHERE bucket_id=? AND name LIKE 'reels/%'").bind(BUCKET_NAME).first();if(Number(clips?.size||0)+bytes.byteLength>251658240)throw Object.assign(new Error('Private clip storage is full; remove unused clips and wait for cleanup.'),{status:507});}if(key.startsWith('art/')){const artwork=await db.prepare("SELECT COALESCE(sum(CASE WHEN metadata->>'size' ~ '^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END),0) AS size FROM storage.objects WHERE bucket_id=? AND name LIKE 'art/%'").bind(BUCKET_NAME).first();if(Number(artwork?.size||0)+bytes.byteLength>20971520)throw Object.assign(new Error('Private artwork storage is full; remove unused artwork and wait for cleanup.'),{status:507});}if(key.startsWith('scrapbooks/')){const memories=await db.prepare("SELECT COALESCE(sum(CASE WHEN metadata->>'size' ~ '^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END),0) AS size FROM storage.objects WHERE bucket_id=? AND name LIKE 'scrapbooks/%'").bind(BUCKET_NAME).first();if(Number(memories?.size||0)+bytes.byteLength>20971520)throw Object.assign(new Error('Shared scrapbook storage is full; remove unused memories and wait for cleanup.'),{status:507});}requireOk(await bucket.upload(key,bytes,{contentType:options?.httpMetadata?.contentType||'image/jpeg',upsert:false,cacheControl:'0'}))},
   async get(key){const r=await bucket.download(key);if(r.error||!r.data)return null;return {body:r.data,httpMetadata:{contentType:r.data.type||'image/jpeg'}}},
   async delete(keys){requireOk(await bucket.remove(Array.isArray(keys)?keys:[keys]))},
   async list({limit=100,cursor}={}){
    // Read metadata only; mutate objects solely via the Storage API.
    const all=(await db.prepare("SELECT name AS key, created_at AS uploaded FROM storage.objects WHERE bucket_id=? AND name>? ORDER BY name LIMIT ?").bind(BUCKET_NAME,cursor||'',limit+1).all()).results;
    const items=all.slice(0,limit);return {objects:items,truncated:all.length>limit,cursor:items.at(-1)?.key};
   }
 };
}
