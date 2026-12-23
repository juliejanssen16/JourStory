import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const state={spotifyPilot:false,me:{id:'me'}};
const e=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const context={state,e,document:{addEventListener(){}},avatar:()=>'<span class="avatar">X</span>'};
vm.createContext(context);vm.runInContext(fs.readFileSync('web/spotify-ui.js','utf8'),context);
assert.equal(context.spotifySection('sidebar'),'');assert.equal(context.spotifySettingRow(),'');
state.spotifyPilot=true;
assert.match(context.spotifySection('sidebar'),/Listening now/);assert.match(context.spotifySection('mobile'),/spotify-mobile/);
assert.match(context.spotifyProfile({id:'friend'},false),/hidden/);
const row=context.spotifyRow({id:'friend',display_name:'Friend',track_id:'A'.repeat(22),track_name:'<script>Fake</script>',artist_name:'A & B',explicit:true});
assert.ok(row.includes('&lt;script&gt;Fake&lt;/script&gt;'));assert.ok(row.includes('A &amp; B'));assert.match(row,/https:\/\/open\.spotify\.com\/track\/A{22}/);assert.match(row,/rel="noopener noreferrer"/);assert.match(row,/Explicit content/);
assert.equal(context.spotifyRow({track_id:'bad/url'}),'');
console.log('Verified pilot-only cards, mobile layout hook, safe metadata markup, direct Spotify links and no playback controls.');

// An in-flight response must not restore activity after a relationship change.
let resolve; context.document.hidden=false; context.document.querySelectorAll=sel=>sel.startsWith('[data-spotify-items],')?[{getClientRects:()=>[1]}]:[];
context.api=()=>new Promise(r=>resolve=r);
const pending=context.refreshSpotify(true);context.spotifyInvalidate();resolve({items:[{id:'friend',track_id:'A'.repeat(22),checked_at:Date.now()}]});await pending;
assert.equal(vm.runInContext('spotifyItems.length',context),0);
console.log('Verified stale in-flight activity cannot reappear after invalidation.');
// A blocked provider must not display even an overlapping cached track.
const side={dataset:{}},own={dataset:{spotifyProfile:'me'}},other={dataset:{spotifyProfile:'friend'}};
context.document.querySelectorAll=sel=>sel==='[data-spotify-items]'?[side]:sel==='[data-spotify-profile]'?[own,other]:[];
vm.runInContext("spotifyItems=[{id:'me',track_id:'A'.repeat(22),track_name:'Synthetic song',checked_at:Date.now()}];spotifyUnavailable=true;paintSpotify()",context);
assert.match(side.innerHTML,/temporarily unavailable/);assert.match(own.innerHTML,/temporarily unavailable/);assert.ok(!own.innerHTML.includes('Synthetic song'));assert.equal(other.hidden,true);
console.log('Verified quota unavailability message and no stale song display.');

// Long-term permission is separately opted into, never implied by an ordinary
// consent (including old clients which use only consentVersion).
let dialogMarkup='',submitForm,payload;
const LEGACY='2026-12-23-listening-2',LONG='2026-12-23-listening-3';
context.document.querySelector=sel=>sel==='#spotify-consent'?{}:null;
context.dialog=(_title,markup)=>{dialogMarkup=markup};
context.bindPolicyForm=(_form,submit)=>{submitForm=submit};
context.location={assign:()=>{}};
context.URL=URL;
let response={connected:false,consentVersion:LEGACY,longConsentVersion:LONG};
context.api=async(path,method,data)=>{if(path==='/spotify/status')return response;assert.equal(path,'/spotify/start');assert.equal(method,'POST');payload=data;return {url:'https://accounts.spotify.com/authorize'}};
await context.spotifyDialog();
assert.match(dialogMarkup,/data-version="2026-12-23-listening-2" data-long-version="2026-12-23-listening-3"/);
assert.match(dialogMarkup,/name="retainConnection"> Keep me connected for up to 180 days/);
assert.match(dialogMarkup,/Leave unchecked for a four-day connection/);
assert.ok(!/name="retainConnection"[^>]*checked/.test(dialogMarkup));
const fakeForm=retain=>({dataset:{version:LEGACY,longVersion:LONG},querySelector:selector=>({checked:selector==='[name=retainConnection]'?retain:true})});
await submitForm(fakeForm(false));assert.equal(payload.version,LEGACY);assert.equal(payload.retainConnection,false);
await submitForm(fakeForm(true));assert.equal(payload.version,LONG);assert.equal(payload.retainConnection,true);
response={connected:true,expires:Date.now()+86400000,consentVersion:LEGACY,longConsentVersion:LONG};
await context.spotifyDialog();assert.match(dialogMarkup,/original four-day permission/);assert.match(dialogMarkup,/Disconnect and reconnect/);
response={...response,authorizationExpires:Date.now()+180*86400000};
await context.spotifyDialog();assert.match(dialogMarkup,/longer-term authorization is valid until/);assert.match(dialogMarkup,/Disconnect Spotify/);
console.log('Verified explicit, unchecked durable-consent option and legacy connection upgrade instructions.');
