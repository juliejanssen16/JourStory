/* A deliberately small, read-only listening pilot. No Spotify audio,
   embeds, external artwork requests, listening history or playback controls. */
let spotifyItems=[],spotifyBusy=false,spotifyLast=0,spotifyTimer=null,spotifyUnavailable=false,spotifyGeneration=0;
const spotifyIcon='<img class="spotify-icon" src="./spotify-icon.png" alt="Spotify" width="24" height="24">';
function spotifySection(where){
 if(!state.spotifyPilot)return '';
 return '<section class="panel spotify-panel spotify-'+where+'" data-spotify-section><div class="spotify-heading"><span class="spotify-title">'+spotifyIcon+'<strong>Listening now</strong></span><button type="button" class="text-button spotify-manage" data-spotify-action="manage">Manage</button></div><p class="fineprint">Only mutual followers in the private listening group.</p><div data-spotify-items></div></section>';
}
function spotifyProfile(u,own){
 if(!state.spotifyPilot)return '';
 return '<div class="spotify-profile" data-spotify-profile="'+e(u.id)+'" '+(own?'':'hidden')+'></div>';
}
function spotifyRow(item,profile=false){
 if(!/^[A-Za-z0-9]{22}$/.test(item.track_id||''))return '';
 const name=item.id===state.me?.id?'You':item.display_name;
 return '<div class="spotify-row">'+(!profile?'<button class="spotify-person" data-person="'+e(item.id)+'">'+avatar({...item,id:item.id})+'<span>'+e(name)+'</span></button>':'')+'<div class="spotify-track"><span class="spotify-live-dot" aria-hidden="true"></span><div><strong>'+e(item.track_name)+(item.explicit?' <span class="spotify-explicit" aria-label="Explicit content">E</span>':'')+'</strong><small>'+e(item.artist_name)+'</small></div></div><a class="spotify-open text-button" href="https://open.spotify.com/track/'+e(item.track_id)+'" target="_blank" rel="noopener noreferrer">Open Spotify ↗</a></div>';
}
function paintSpotify(){
 const items=spotifyUnavailable?[]:spotifyItems.filter(i=>Number.isFinite(i.checked_at)&&Date.now()-i.checked_at<90000);
 document.querySelectorAll('[data-spotify-items]').forEach(n=>{
  const list=items.filter(i=>i.id!==state.me?.id);
  const markup=spotifyUnavailable?'<p class="fineprint">Spotify activity temporarily unavailable.</p>':list.length?list.map(i=>spotifyRow(i)).join(''):'<p class="fineprint">All quiet here. Shared songs will appear while friends are listening.</p>';if(n.dataset.spotifyMarkup!==markup){n.dataset.spotifyMarkup=markup;n.innerHTML=markup;}
 });
 document.querySelectorAll('[data-spotify-profile]').forEach(n=>{
  const item=items.find(i=>i.id===n.dataset.spotifyProfile),own=n.dataset.spotifyProfile===state.me?.id;
  n.hidden=!item&&!own;
  const markup=item?'<div class="spotify-heading"><span class="spotify-title">'+spotifyIcon+'<strong>Listening now</strong></span>'+(own?'<button type="button" class="text-button spotify-manage" data-spotify-action="manage">Manage</button>':'')+'</div>'+spotifyRow(item,true):own?'<div class="spotify-heading"><span class="spotify-title">'+spotifyIcon+'<strong>Listening activity</strong></span><button type="button" class="text-button spotify-manage" data-spotify-action="manage">Manage</button></div><p class="fineprint">'+(spotifyUnavailable?'Spotify activity temporarily unavailable.':'Optional · mutual followers only')+'</p>':'';if(n.dataset.spotifyMarkup!==markup){n.dataset.spotifyMarkup=markup;n.innerHTML=markup;}
 });
}
async function refreshSpotify(force=false){
 if(!state.spotifyPilot||state.termsRequired||state.privacyPaused||state.suspension||state.communityPaused||document.hidden){spotifyInvalidate();return}
 paintSpotify();
 if(!Array.from(document.querySelectorAll('[data-spotify-items],[data-spotify-profile]')).some(node=>node.getClientRects().length||node.hasAttribute('data-spotify-profile'))||spotifyBusy||(!force&&Date.now()-spotifyLast<45000))return;
 spotifyBusy=true;spotifyLast=Date.now();const member=state.me?.id,generation=spotifyGeneration;
 try{const d=await api('/spotify/live');if(member!==state.me?.id||generation!==spotifyGeneration||document.hidden||state.termsRequired||state.privacyPaused||state.suspension||state.communityPaused||!state.spotifyPilot)return;spotifyItems=Array.isArray(d.items)?d.items:[];spotifyUnavailable=!!d.temporarilyUnavailable}
 catch{if(generation===spotifyGeneration&&member===state.me?.id){spotifyItems=[];spotifyUnavailable=true}}
 finally{spotifyBusy=false;paintSpotify()}
}
function spotifyInvalidate(){spotifyGeneration++;spotifyItems=[];spotifyLast=0;spotifyUnavailable=false;paintSpotify()}
function spotifySettingRow(){return state.spotifyPilot?'<div class="settings-item"><div><h3>Listening activity</h3><p>Share your current Spotify song with approved mutual followers in the small music pilot. Off unless you connect and consent.</p></div><button type="button" class="secondary" data-spotify-action="manage">Manage</button></div>':''}
async function spotifyDialog(){
 const d=await api('/spotify/status');
 dialog('Listening activity','<p>Optional and limited to the small approved Spotify group. Your current song title and artist can be seen by people you mutually follow within this group. Spotify private sessions, paused music and podcasts are not shown. Updates are approximately every 90 seconds while someone is viewing this feature, including while you listen outside JourStory. No audio, playback controls or listening history. Choose a short four-day connection or opt in to keep your account connected for up to 180 days without reconnecting every four days. Spotify requires a new authorization after that. We verify the longer connection periodically without reading music, and it stops if revoked, no longer eligible, or we cannot verify it within four days. You can disconnect anytime.</p><p><a href="https://www.spotify.com/account/apps/" target="_blank" rel="noopener noreferrer">Manage access in Spotify</a> · <button type="button" class="text-button" data-legal-action="docs">Privacy notice</button></p>'+
 (d.temporarilyUnavailable?'<p class="notice-box">Spotify activity temporarily unavailable. You can still disconnect if you are connected.</p>':'')+
 (d.connected?'<p class="notice-box">'+(d.authorizationExpires?'Connected. Your longer-term authorization is valid until '+e(new Date(d.authorizationExpires).toLocaleDateString())+' at the latest, unless you disconnect or Spotify access cannot be verified.':'Connected with the original four-day permission until '+e(new Date(d.expires).toLocaleDateString())+'. Disconnect and reconnect if you want to grant the new longer-term permission.')+' The last status may remain visible for around 90 seconds after pausing or activating Spotify Private Session.</p><button type="button" class="danger-button" data-spotify-action="disconnect">Disconnect Spotify &amp; stop sharing</button>':
 '<form id="spotify-consent" data-version="'+e(d.consentVersion)+'" data-long-version="'+e(d.longConsentVersion||'')+'"><label class="legal-check sharing-check"><input type="checkbox" name="consent" required> I explicitly consent to JourStory reading and displaying my current song title and artist to approved mutual followers in the small music pilot. Music can reveal personal information, beliefs or preferences. I understand the provider receives requests to retrieve my status, and I can disconnect at any time without losing any other site features.</label>'+(d.longConsentVersion?'<label class="legal-check sharing-check"><input type="checkbox" name="retainConnection"> Keep me connected for up to 180 days (until I disconnect, Spotify revokes/expires access or verification cannot be completed). I explicitly agree to encrypted token storage and periodic authorization checks without collecting songs in the background. Leave unchecked for a four-day connection.</label>':'')+'<details class="fineprint"><summary>Spotify integration terms</summary><p>JourStory is responsible for this independent integration, not Spotify. To the extent allowed by law, no warranties are made on Spotify’s behalf; implied warranties of merchantability, fitness for a particular purpose and non-infringement are disclaimed for the Spotify platform, service and content. Spotify and other third parties are not liable for this integration to the extent allowed by law. Do not modify or create derivative works from Spotify materials, or reverse engineer, decompile, disassemble or reduce them to source code or human-readable form to the extent prohibited by law. Spotify is a third-party beneficiary entitled to enforce these terms. Mandatory consumer rights remain unaffected.</p></details><label class="legal-check sharing-check"><input type="checkbox" name="spotifyTerms" required> I accept the Spotify integration terms above.</label><p class="error-text" role="alert"></p><button class="primary" type="submit">Connect Spotify &amp; share activity</button></form>'));
 const form=document.querySelector('#spotify-consent');
 if(form)bindPolicyForm(form,async f=>{
  const retain=f.querySelector('[name=retainConnection]')?.checked===true&&!!f.dataset.longVersion; const d=await api('/spotify/start','POST',{explicitConsent:f.querySelector('[name=consent]').checked===true,agreeSpotifyTerms:f.querySelector('[name=spotifyTerms]').checked===true,version:retain?f.dataset.longVersion:f.dataset.version,retainConnection:retain});
  const u=new URL(d.url);if(u.origin!=='https://accounts.spotify.com'||u.pathname!=='/authorize')throw Error('Invalid Spotify authorization link.');
  location.assign(u.href);
 });
}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-spotify-action]');if(!b)return;ev.preventDefault();ev.stopImmediatePropagation();
 try{if(b.dataset.spotifyAction==='manage')await spotifyDialog();else if(b.dataset.spotifyAction==='disconnect'){b.disabled=true;await api('/spotify/disconnect','POST',{});spotifyInvalidate();dismiss();toast('Spotify disconnected. Your listening activity is no longer shared.');await refreshSpotify(true)}}catch(error){b.disabled=false;toast(error.message)}
});
async function spotifyCompleteRedirect(){
 const q=new URLSearchParams(location.search);if(q.get('spotify')!=='1')return;
 const code=q.get('code'),oauthState=q.get('state'),denied=q.has('error');
 history.replaceState(null,'',location.pathname+'#settings');
 if(denied||!code||!oauthState){toast('Spotify connection cancelled.');return}
 if(!state.spotifyPilot){toast('Spotify is not enabled for this account.');return}
 try{await api('/spotify/finish','POST',{code,state:oauthState});toast('Spotify connected. Your current song can now appear to mutual followers.');spotifyInvalidate()}catch(error){toast(error.message)}
}
function startSpotifyRefresh(){
 if(spotifyTimer)return;
 spotifyTimer=setInterval(()=>{if(!document.hidden)refreshSpotify()},15000);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){spotifyInvalidate()}else refreshSpotify(true)});
}
