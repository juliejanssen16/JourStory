import {createClient} from '@supabase/supabase-js';
import {createAuthStorage} from './auth-storage.js';
const cfg=window.JOURSTORY_CONFIG;
if(!cfg?.url||!cfg?.key)throw Error('JourStory sign-in is not configured.');
const sessionKey='sb-'+new URL(cfg.url).hostname.split('.')[0]+'-auth-token';
const spotifyRedirect=new URLSearchParams(location.search).get('spotify')==='1';
const authStorage=createAuthStorage(window,sessionKey,{forceTemporary:!spotifyRedirect&&new URLSearchParams(location.search).has('code')});
const auth=createClient(cfg.url,cfg.key,{auth:{persistSession:true,storageKey:sessionKey,storage:authStorage.storage,autoRefreshToken:true,detectSessionInUrl:!spotifyRedirect,flowType:'pkce'}});
const checkRememberedSession=event=>{if(authStorage.onStorageChange(event))location.replace(location.origin+location.pathname)};
window.addEventListener('storage',checkRememberedSession);
window.addEventListener('pageshow',()=>checkRememberedSession());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkRememberedSession()});
setInterval(()=>checkRememberedSession(),60000);
const apiRoot=cfg.url+'/functions/v1/jourstory';
let config={registrationOpen:false,emailRegistration:false,googleReady:false},recovering=false;
auth.auth.onAuthStateChange((event)=>{if(event==='PASSWORD_RECOVERY'){recovering=true;setTimeout(()=>window.dispatchEvent(new CustomEvent('jourstory-recovery')),0)}});
async function authHeaders(){const {data,error}=await auth.auth.getSession();if(error)throw new Error('Please sign in again.');const token=data.session?.access_token;return {'apikey':cfg.key,...(token?{'Authorization':'Bearer '+token}:{})}}
async function api(path,method='GET',data){
 const response=await fetch(apiRoot+'/api'+path,{method,headers:{...await authHeaders(),...(method==='GET'?{}:{'content-type':'application/json','x-jourstory':'1'})},body:method==='GET'?undefined:JSON.stringify(data||{}),cache:'no-store'});
 let result;try{result=await response.json()}catch{result={error:'The server could not respond.'}}if(!response.ok)throw Error(result.error||'Something went wrong.');return result;
}
const currentUrl=()=>location.origin+location.pathname;
function providerError(error){if(error)throw Error(error.message||'Sign-in failed.');}
async function ready(){await auth.auth.getSession();try{config=await api('/config')}catch{};return config}
async function media(path,signal){if(!/^\/media\/(?:avatar\/|banner\/|story\/|reel\/|reel-report\/|art\/|art-report\/|scrapbook\/|scrapbook-report\/|export\/(?:avatar|banner|post|story|reel|art|scrapbook)\/)?[a-f0-9-]{36}$/.test(path))throw Error('Invalid image.');const response=await fetch(apiRoot+path,{headers:await authHeaders(),cache:'no-store',signal});if(!response.ok){if(path.includes('/reel')||path.includes('/art')){const d=await response.json().catch(()=>null);throw Error(d?.error||'Clip no longer available.')}throw Error('Image no longer available.')}return await response.blob()}
const activeImages=new Map();
function refreshPrivateMedia(){
 for(const [img,job] of activeImages){if(!img.isConnected||img.dataset.privateMedia!==job.path){job.abort.abort();if(job.url)URL.revokeObjectURL(job.url);activeImages.delete(img)}}
 for(const img of document.querySelectorAll('img[data-private-media]')){
  if(activeImages.has(img))continue;const path=img.dataset.privateMedia,job={path,abort:new AbortController(),url:null};activeImages.set(img,job);
  media(path,job.abort.signal).then(blob=>{if(!img.isConnected||activeImages.get(img)!==job)return;job.url=URL.createObjectURL(blob);img.src=job.url}).catch(()=>{if(!img.isConnected)return;if((img.classList.contains('avatar-photo')||img.classList.contains('profile-banner-photo')))img.remove();else{const p=document.createElement('p');p.className='error-text';p.textContent='Photo unavailable.';img.replaceWith(p)}})
 }
}
let queued=false;const observer=new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;refreshPrivateMedia()})});observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-private-media']});
function clearMedia(){for(const [img,job] of activeImages){job.abort.abort();if(job.url)URL.revokeObjectURL(job.url);img.removeAttribute('src')}activeImages.clear()}
// Subscribe only to the caller's own private refresh topic. The event has no
// message or typing payload; actual data always passes the normal authenticated API.
async function subscribeDmSignal(onChange,onStatus){
 const {data,error}=await auth.auth.getSession();if(error||!data.session?.user?.id)throw Error('Sign in to receive live messages.');
 await auth.realtime.setAuth(data.session.access_token);
 const channel=auth.channel('jourstory-inbox:'+data.session.user.id,{config:{private:true}});
 channel.on('broadcast',{event:'dm-refresh'},()=>onChange()).subscribe(status=>onStatus(status));
 return ()=>{void auth.removeChannel(channel);};
}
async function subscribeFeedSignal(onChange,onStatus){
 const {data,error}=await auth.auth.getSession();if(error||!data.session?.user?.id)throw Error('Sign in to receive live interactions.');
 await auth.realtime.setAuth(data.session.access_token);
 const channel=auth.channel('jourstory-feed:'+data.session.user.id,{config:{private:true}});
 channel.on('broadcast',{event:'feed-refresh'},()=>onChange()).subscribe(status=>onStatus(status));
 return ()=>{void auth.removeChannel(channel);};
}
window.JSAuth={api,ready,media,refreshPrivateMedia,config:()=>config,recovering:()=>recovering,clearMedia,subscribeDmSignal,subscribeFeedSignal,
 async signIn(email,password,remember=false){authStorage.temporary();const {data,error}=await auth.auth.signInWithPassword({email,password});providerError(error);if(!data?.session)throw Error('No sign-in session was returned. Please try again.');return {remembered:remember===true&&authStorage.remember()};},
 remembered:()=>authStorage.remembered(),
 async signUp(email,password,policy){if(!config.registrationOpen||!config.emailRegistration)throw Error('Email registration is not available yet.');if(!policy?.ageConfirmed||!policy.acceptTerms||!policy.privacyAcknowledged||!policy.version)throw Error('Please review and check all three boxes.');const {data,error}=await auth.auth.signUp({email,password,options:{emailRedirectTo:currentUrl(),data:{jourstory_age_confirmed:true,jourstory_terms_accepted:true,jourstory_privacy_acknowledged:true,jourstory_policy_version:policy.version}}});providerError(error);return !!data.session},
 async google(){if(!config.googleReady)throw Error('Google sign-in is not ready yet.');const {error}=await auth.auth.signInWithOAuth({provider:'google',options:{redirectTo:currentUrl()}});providerError(error)},
 async reset(email){const {error}=await auth.auth.resetPasswordForEmail(email,{redirectTo:currentUrl()});if(error&&error.status===429)throw Error('Please wait before trying again.');if(error&&error.status>=500)throw Error('Email delivery is temporarily unavailable. Please try again later.');return true;},
 async verifyCode(email,token,purpose){authStorage.temporary();const {data,error}=await auth.auth.verifyOtp({email,token,type:purpose==='reset'?'recovery':'email'});providerError(error);if(!data?.session)throw Error('Verification did not return a session. Please try again.');if(purpose==='reset')recovering=true;return true;},
 async resendCode(email){const {error}=await auth.auth.resend({type:'signup',email});providerError(error);return true;},
 async changePassword(password){const {error}=await auth.auth.updateUser({password});providerError(error);recovering=false;return 'Your password has been updated.'},
 async signOut(){clearMedia();try{await auth.auth.signOut({scope:'local'})}finally{authStorage.clear();location.replace(currentUrl())}}
};
