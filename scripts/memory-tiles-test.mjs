import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync('web/memory-ui.js','utf8');
const state={signedIn:true,me:{id:'fixture'},termsRequired:false};
const ctx=vm.createContext({state,document:{addEventListener(){}},clearTimeout(){},setTimeout(){}});vm.runInContext(src,ctx);
const r=expr=>vm.runInContext(expr,ctx);
for(const [level,n] of [['easy',4],['classic',8],['hard',12]]){
 r(`var g=memoryCreate('${level}',()=>.5)`);assert.equal(r('g.cards.length'),n*2);assert.equal(r('new Set(g.cards).size'),n);assert.ok(r('g.cards.every(x=>g.cards.filter(y=>y===x).length===2)'));
 assert.equal(r('memoryFlip(g,-1)'),'ignored');assert.equal(r('memoryFlip(g,0)'),'first');assert.equal(r('memoryFlip(g,0)'),'ignored');assert.equal(r('g.moves'),0);
 assert.equal(r('memoryFlip(g,g.cards.findIndex(x=>x!==g.cards[0]))'),'miss');assert.equal(r('g.moves'),1);assert.equal(r('memoryFlip(g,1)'),'ignored');r('memoryHideMiss(g)');assert.equal(r('g.open.length'),0);
 for(let k=0;k<n;k++){assert.equal(r(`memoryFlip(g,g.cards.indexOf(${k}))`),'first');assert.equal(r(`memoryFlip(g,g.cards.lastIndexOf(${k}))`),k+1===n?'complete':'match');assert.equal(r(`memoryFlip(g,g.cards.indexOf(${k}))`),'ignored')}
 assert.equal(r('g.matched.size'),n*2);assert.equal(r('g.moves'),n+1);assert.match(r('g.note'),/every pair/);
}
assert.equal(r('memoryCreate("invalid").level'),'classic');assert.equal(r('memoryAllowed()'),true);
state.termsRequired=true;assert.equal(r('memoryAllowed()'),false);state.termsRequired=false;state.privacyPaused=true;assert.equal(r('memoryAllowed()'),false);state.privacyPaused=false;
state.protectedEnrollment=true;state.me=null;state.protectedActive=false;assert.equal(r('memoryAllowed()'),false);state.protectedProfile={id:'teen-fixture'};state.protectedActive=true;assert.equal(r('memoryAllowed()'),true);state.signedIn=false;assert.equal(r('memoryAllowed()'),false);
assert.doesNotMatch(src,/\b(fetch|api|localStorage|sessionStorage|XMLHttpRequest)\s*\(/);assert.match(r('memoryMarkup()'),/aria-live="polite"/);assert.match(r('memoryMarkup()'),/no countdown/);
const html=fs.readFileSync('web/page.html','utf8');assert.match(html,/id="memory-dialog" aria-labelledby="memory-title"/);
for(const f of ['client.js','world-ui.js','protected-ui.js'])assert.match(fs.readFileSync('web/'+f,'utf8'),/memoryLauncher\(/);
assert.match(fs.readFileSync('scripts/build-supabase.mjs','utf8'),/'memory-ui.js'/);assert.match(fs.readFileSync('web/style.css','utf8'),/prefers-reduced-motion:reduce\)\{\.memory-tile/);
console.log('Verified all three shuffled boards, mismatch lock, repeat flips, win count, membership guards, no API or storage, and integration.');
// Exercise actual event listeners against a minimal, deterministic DOM fixture.
const events={},timers=new Map();let timerId=0;
function element(dataset={}){return {dataset,attrs:{},classList:{toggle(){}},isConnected:true,textContent:'',hidden:false,focus(){this.focused=true},setAttribute(k,v){this.attrs[k]=v},closest(selector){return selector==='[data-memory-action]'&&this.dataset.memoryAction?this:null}}}
const levels=Object.keys({easy:1,classic:1,hard:1}).map(level=>element({memoryAction:'level',level}));
const stats={'[data-memory-stat="pairs"]':element(),'[data-memory-stat="moves"]':element(),'[data-memory-stat="progress"]':element(),'[data-memory-note]':element()};
let tiles=[];const grid=element();Object.defineProperty(grid,'innerHTML',{set(html){tiles=[...html.matchAll(/data-index="(\d+)"/g)].map(m=>{const t=element({memoryAction:'tile',index:m[1]}),face=element(),check=element();t.querySelector=s=>s==='.memory-face'?face:check;return t})}});
const root={...element(),open:false,id:'memory-dialog',showModal(){this.open=true},close(){this.open=false},contains(){return true},querySelector(s){return s==='.memory-grid'?grid:s.includes('data-level="classic"')?levels[1]:stats[s]},querySelectorAll(s){return s.includes('tile')?tiles:levels}};
const adult={signedIn:true,me:{id:'fixture'},termsRequired:false};
const browser=vm.createContext({state:adult,document:{addEventListener:(name,fn)=>events[name]=fn,getElementById:()=>root,querySelector:()=>({open:false})},setTimeout:fn=>{timers.set(++timerId,fn);return timerId},clearTimeout:id=>timers.delete(id)});vm.runInContext(src,browser);
const click=target=>events.click({target,preventDefault(){},stopImmediatePropagation(){}});const launch=element({memoryAction:'open'});click(launch);assert.equal(root.open,true);assert.equal(tiles.length,16);assert.equal(levels[1].focused,true);click(levels[0]);assert.equal(tiles.length,8);assert.equal(levels[0].attrs['aria-pressed'],'true');assert.equal(tiles[0].attrs['aria-label'],'Tile 1: face down');click(tiles[0]);assert.match(tiles[0].attrs['aria-label'],/Tile 1: (?!face down)/);const miss=vm.runInContext('memoryGame.cards.findIndex(x=>x!==memoryGame.cards[0])',browser);click(tiles[miss]);assert.equal(stats['[data-memory-stat="moves"]'].textContent,1);assert.equal(timers.size,1);const fn=[...timers.values()][0];timers.clear();fn();assert.equal(tiles[0].attrs['aria-label'],'Tile 1: face down');for(let i=0;i<4;i++){const a=vm.runInContext(`memoryGame.cards.indexOf(${i})`,browser),b=vm.runInContext(`memoryGame.cards.lastIndexOf(${i})`,browser);click(tiles[a]);click(tiles[b])}assert.equal(stats['[data-memory-stat="progress"]'].value,100);assert.match(stats['[data-memory-note]'].textContent,/every pair/);click(element({memoryAction:'restart'}));assert.equal(stats['[data-memory-stat="moves"]'].textContent,0);click(levels[2]);assert.equal(tiles.length,24);events.cancel({target:root,preventDefault(){}});assert.equal(root.open,false);assert.equal(launch.focused,true);
console.log('Verified actual game UI click handlers, board, stats, focus restoration, difficulty, restart and Escape.');
