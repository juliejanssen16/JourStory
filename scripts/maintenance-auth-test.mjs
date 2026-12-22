import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const context=vm.createContext({crypto,atob,TextDecoder,TextEncoder,fetch,Date,Uint8Array});
vm.runInContext(fs.readFileSync(new URL('../worker/maintenance-auth.js',import.meta.url),'utf8')+'\nglobalThis.verify=verifyMaintenanceOidc;',context);
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const publicJwk={...(await crypto.subtle.exportKey('jwk',keys.publicKey)),kid:'test-key',use:'sig',alg:'RS256'};
const ts=Math.floor(Date.now()/1000);
const claims={iss:'https://token.actions.githubusercontent.com',aud:'urn:jourstory:retention-maintenance',repository:'juliejanssen16/JourStory',repository_id:'1507537058',repository_owner_id:'113016607',ref:'refs/heads/main',workflow_ref:'juliejanssen16/JourStory/.github/workflows/retention-maintenance.yml@refs/heads/main',event_name:'schedule',iat:ts,nbf:ts,exp:ts+300};
const b64=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
async function sign(c,header={alg:'RS256',kid:'test-key'}){
 const input=b64(header)+'.'+b64(c);
 const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(input));
 return input+'.'+Buffer.from(signature).toString('base64url');
}
const load=async()=>[publicJwk];
assert.equal(await context.verify(await sign(claims),load),true);
assert.equal(await context.verify(await sign({...claims,event_name:'workflow_dispatch'}),load),true);
for(const wrong of [{aud:'other'},{repository_id:'1'},{repository_owner_id:'2'},{ref:'refs/heads/evil'},{event_name:'pull_request'},{workflow_ref:'juliejanssen16/JourStory/.github/workflows/other.yml@refs/heads/main'},{exp:ts-1},{nbf:ts+600},{exp:ts+5000}]){
 assert.equal(await context.verify(await sign({...claims,...wrong}),load),false);
}
assert.equal(await context.verify(await sign(claims,{alg:'none',kid:'test-key'}),load),false);
const token=await sign(claims);const bad=token.split('.');bad[1]=b64({...claims,event_name:'workflow_dispatch'});assert.equal(await context.verify(bad.join('.'),load),false);
assert.equal(await context.verify(token,async()=>[]),false);
console.log('Verified cryptographic maintenance JWT signature, exact repository/owner/workflow/ref/audience/issuer, time and event restrictions.');
