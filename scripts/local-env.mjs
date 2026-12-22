import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const migrations=fileURLToPath(new URL('../drizzle/',import.meta.url));
export function makeEnv(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('PRAGMA foreign_keys=ON;');for(const name of readdirSync(migrations).filter(x=>x.endsWith('.sql')).sort())sqlite.exec(readFileSync(migrations+name,'utf8'));
 function prepared(sql,args=[]){return {sql,args,bind(...a){return prepared(sql,a)},async first(){return sqlite.prepare(sql).get(...args)||null},async all(){return {results:sqlite.prepare(sql).all(...args)}},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}}}}}
 const objects=new Map();
 return {JOURSTORY_OPEN_REGISTRATION:'1',DB:{prepare:sql=>prepared(sql),async batch(stmts){sqlite.exec('BEGIN');try{let result=[];for(const s of stmts)result.push(await s.run());sqlite.exec('COMMIT');return result}catch(e){sqlite.exec('ROLLBACK');throw e}}},BUCKET:{async put(key,bytes,opts){objects.set(key,{bytes:new Uint8Array(bytes),httpMetadata:opts?.httpMetadata,uploaded:new Date()})},async get(key){const o=objects.get(key);return o?{body:o.bytes,httpMetadata:o.httpMetadata}:null},async delete(keys){for(const k of Array.isArray(keys)?keys:[keys])objects.delete(k)},async list({limit=100,cursor}={}){const keys=[...objects.keys()].sort().filter(k=>!cursor||k>cursor);const slice=keys.slice(0,limit);return {objects:slice.map(key=>({key,uploaded:objects.get(key).uploaded})),truncated:keys.length>limit,cursor:slice.at(-1)}}},sqlite,objects};
}
