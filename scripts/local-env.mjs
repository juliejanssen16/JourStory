import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const migration=fileURLToPath(new URL('../drizzle/0000_jourstory.sql',import.meta.url));
export function makeEnv(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('PRAGMA foreign_keys=ON;');sqlite.exec(readFileSync(migration,'utf8'));
 function prepared(sql,args=[]){return {sql,args,bind(...a){return prepared(sql,a)},async first(){return sqlite.prepare(sql).get(...args)||null},async all(){return {results:sqlite.prepare(sql).all(...args)}},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}}}}}
 const objects=new Map();
 return {DB:{prepare:sql=>prepared(sql),async batch(stmts){sqlite.exec('BEGIN');try{let result=[];for(const s of stmts)result.push(await s.run());sqlite.exec('COMMIT');return result}catch(e){sqlite.exec('ROLLBACK');throw e}}},BUCKET:{async put(key,bytes,opts){objects.set(key,{bytes:new Uint8Array(bytes),httpMetadata:opts?.httpMetadata})},async get(key){const o=objects.get(key);return o?{body:o.bytes,httpMetadata:o.httpMetadata}:null},async delete(keys){for(const k of Array.isArray(keys)?keys:[keys])objects.delete(k)}},sqlite,objects};
}
