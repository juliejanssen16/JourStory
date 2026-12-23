/* Passwords are never stored. A user may explicitly keep only their Supabase
   session in this browser for up to 30 days, without extending it on refresh. */
export const REMEMBER_TTL=30*86400000;
export function createAuthStorage(window,sessionKey,{now=Date.now,forceTemporary=false}={}){
 const key=sessionKey+'-remembered-v1',memory=new Map();
 let rememberedId=null;
 const readTab=k=>{if(memory.has(k))return memory.get(k);try{return window.sessionStorage.getItem(k)}catch{return null}};
 const writeTab=(k,v)=>{try{window.sessionStorage.setItem(k,v);memory.delete(k)}catch{memory.set(k,v)}};
 const removeTab=k=>{memory.delete(k);try{window.sessionStorage.removeItem(k)}catch{}};
 const removeLocal=()=>{try{window.localStorage.removeItem(key)}catch{}};
 const readLocal=()=>{
  try{
   const raw=window.localStorage.getItem(key);if(!raw)return null;
   const record=JSON.parse(raw);
   if(typeof record.id==='string'&&typeof record.value==='string'&&Number.isFinite(record.expires)&&record.expires>now()&&record.expires<=now()+REMEMBER_TTL)return record;
   removeLocal();
  }catch{removeLocal()}
  return null;
 };
 const previous=readLocal();
 if(forceTemporary){if(previous)removeLocal()}
 else if(previous){rememberedId=previous.id;removeTab(sessionKey)}
 const owned=()=>{const r=readLocal();return r&&r.id===rememberedId?r:null};
 function writeLocal(record){
  try{window.localStorage.setItem(key,JSON.stringify(record));return window.localStorage.getItem(key)===JSON.stringify(record)}catch{return false}
 }
 function clearRemembered(){if(rememberedId&&owned())removeLocal();rememberedId=null}
 const storage={
  getItem(k){
   if(k!==sessionKey||!rememberedId)return readTab(k);
   return owned()?.value??null;
  },
  setItem(k,v){
   if(k!==sessionKey||!rememberedId){writeTab(k,v);return}
   const r=owned();
   // An expired, replaced or signed-out session must not be re-created by
   // another tab's in-flight refresh.
   if(!r)return;
   if(!writeLocal({...r,value:v})){clearRemembered();writeTab(k,v)}
  },
  removeItem(k){removeTab(k);if(k===sessionKey)clearRemembered()}
 };
 function temporary(){clearRemembered();removeTab(sessionKey)}
 function remember(){
  const value=storage.getItem(sessionKey);if(!value)return false;
  let id;try{id=window.crypto.randomUUID()}catch{return false}
  const r={id,expires:now()+REMEMBER_TTL,value};
  if(!writeLocal(r)){removeLocal();return false}
  rememberedId=r.id;removeTab(sessionKey);return true;
 }
 function onStorageChange(event){
  if(rememberedId&&(!event||event.key===key||event.key===null)&&!owned()){
   rememberedId=null;removeTab(sessionKey);return true;
  }
  return false;
 }
 return {storage,temporary,remember,remembered:()=>!!rememberedId&&!!owned(),onStorageChange,clear:()=>{storage.removeItem(sessionKey)}};
}
