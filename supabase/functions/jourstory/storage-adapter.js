export const BUCKET_NAME='jourstory-private-media';
export function storageAdapter(client,db){
 const bucket=client.storage.from(BUCKET_NAME);
 const requireOk=(result)=>{if(result.error)throw new Error('Private media storage failed');return result.data};
 return {
   async put(key,bytes,options){requireOk(await bucket.upload(key,bytes,{contentType:options?.httpMetadata?.contentType||'image/jpeg',upsert:false,cacheControl:'0'}))},
   async get(key){const r=await bucket.download(key);if(r.error||!r.data)return null;return {body:r.data,httpMetadata:{contentType:r.data.type||'image/jpeg'}}},
   async delete(keys){requireOk(await bucket.remove(Array.isArray(keys)?keys:[keys]))},
   async list({limit=100,cursor}={}){
    // Read metadata only; mutate objects solely via the Storage API.
    const all=(await db.prepare("SELECT name AS key, created_at AS uploaded FROM storage.objects WHERE bucket_id=? AND name>? ORDER BY name LIMIT ?").bind(BUCKET_NAME,cursor||'',limit+1).all()).results;
    const items=all.slice(0,limit);return {objects:items,truncated:all.length>limit,cursor:items.at(-1)?.key};
   }
 };
}
