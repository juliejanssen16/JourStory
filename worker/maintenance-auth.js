/* Only the named repository's maintenance workflow on main can invoke a public cleanup job. */
const MAINT_ISSUER='https://token.actions.githubusercontent.com';
const MAINT_AUD='urn:jourstory:retention-maintenance';
const MAINT_REPO_ID='1507537058',MAINT_OWNER_ID='113016607';
const MAINT_WORKFLOW='juliejanssen16/JourStory/.github/workflows/retention-maintenance.yml@refs/heads/main';
let maintJwks=null,maintJwksUntil=0;
function fromBase64Url(s){
 if(typeof s!=='string'||!s.length||!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error('Invalid JWT segment');
 return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
}
function validMaintenanceClaims(c,seconds){
 return c?.iss===MAINT_ISSUER&&c.aud===MAINT_AUD&&c.repository==='juliejanssen16/JourStory'&&String(c.repository_id)===MAINT_REPO_ID&&String(c.repository_owner_id)===MAINT_OWNER_ID&&c.ref==='refs/heads/main'&&c.workflow_ref===MAINT_WORKFLOW&&['schedule','workflow_dispatch'].includes(c.event_name)&&
 Number.isInteger(c.iat)&&Number.isInteger(c.nbf)&&Number.isInteger(c.exp)&&c.iat<=seconds+60&&c.nbf<=seconds+60&&c.exp>seconds&&c.exp-c.iat<=900&&c.iat>=seconds-900;
}
async function loadMaintenanceJwks(force=false){
 if(!force&&maintJwks&&maintJwksUntil>Date.now())return maintJwks;
 const response=await fetch(MAINT_ISSUER+'/.well-known/jwks',{redirect:'error',headers:{accept:'application/json'}});
 if(!response.ok)throw Error('OIDC unavailable');
 const data=await response.json();if(!Array.isArray(data.keys)||data.keys.length>30)throw Error('OIDC keys unavailable');
 maintJwks=data.keys;maintJwksUntil=Date.now()+10*60*1000;return maintJwks;
}
async function verifyMaintenanceOidc(token,loadKeys=loadMaintenanceJwks){
 if(typeof token!=='string'||token.length>12000)return false;
 try{
  const parts=token.split('.');if(parts.length!==3)return false;
  const parse=s=>JSON.parse(new TextDecoder().decode(fromBase64Url(s))),h=parse(parts[0]),c=parse(parts[1]);
  if(h.alg!=='RS256'||typeof h.kid!=='string'||h.kid.length>100||h.crit||!validMaintenanceClaims(c,Math.floor(Date.now()/1000)))return false;
  let key=(await loadKeys()).find(k=>k.kid===h.kid&&k.kty==='RSA'&&(k.use===undefined||k.use==='sig')&&(k.alg===undefined||k.alg==='RS256'));
  if(!key)key=(await loadKeys(true)).find(k=>k.kid===h.kid&&k.kty==='RSA'&&(k.use===undefined||k.use==='sig')&&(k.alg===undefined||k.alg==='RS256'));
  if(!key)return false;
  const publicKey=await crypto.subtle.importKey('jwk',key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',publicKey,fromBase64Url(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
 }catch{return false}
}
