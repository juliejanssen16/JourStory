/* Fragments never enter HTTP requests. Capture only the invitation fragment before
   Supabase examines OAuth fragments; strip it from browser history immediately. */
export function captureInviteFragment(location,history){
 const value=typeof location.hash==='string'?location.hash:'';
 if(!value.startsWith('#invite='))return null;
 history.replaceState(null,'',location.pathname+location.search);
 const raw=value.slice(8);return /^[a-f0-9]{64}$/.test(raw)?raw:null;
}
export async function inviteProof(raw){
 if(!/^[a-f0-9]{64}$/.test(raw||''))return null;
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
 return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
