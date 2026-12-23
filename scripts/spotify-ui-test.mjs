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
