/* Resume only the email-code step, never a password, OTP, invite or age declaration.
   Tab storage can prefill the email after a reload; a non-identifying local hint
   helps a replacement tab recover. Neither record authenticates anyone. */
export const VERIFICATION_TTL=24*60*60*1000;
const KEY='jourstory-email-verification-v1';
export function createVerificationResume(win,{now=Date.now}={}){
 const store=(kind,action,...args)=>{try{return win[kind][action](...args)}catch{return null}};
 const read=kind=>{try{const raw=JSON.parse(store(kind,'getItem',KEY)||'null');if(raw&&Number.isFinite(raw.expires)&&raw.expires>now()&&raw.expires<=now()+VERIFICATION_TTL)return raw;}catch{}store(kind,'removeItem',KEY);return null};
 let memory=null;
 const clear=()=>{memory=null;for(const kind of ['sessionStorage','localStorage'])store(kind,'removeItem',KEY)};
 function save(email){const expires=now()+VERIFICATION_TTL;memory={expires,email:String(email||'').trim().slice(0,254)};store('sessionStorage','setItem',KEY,JSON.stringify(memory));store('localStorage','setItem',KEY,JSON.stringify({expires}));}
 function pending(){const tab=read('sessionStorage');const own=memory?.expires>now()?memory:tab;const hint=read('localStorage');return own?{email:typeof own.email==='string'?own.email:'',sameTab:true}:hint?{email:'',sameTab:false}:null;}
 return {save,pending,clear};
}
