/* An isolated, untimed solo game. All state stays in memory; no requests or storage. */
const memoryFaces=Object.freeze([['🌷','Tulip'],['🦋','Butterfly'],['🍓','Strawberry'],['☁️','Cloud'],['🌙','Moon'],['🧸','Teddy bear'],['🍄','Mushroom'],['🐚','Shell'],['🍒','Cherries'],['⭐','Star'],['🎀','Ribbon'],['🌻','Sunflower']]);
const memoryLevels=Object.freeze({easy:4,classic:8,hard:12});
function memoryCreate(level='classic',random=Math.random){
 if(!Object.hasOwn(memoryLevels,level))level='classic';
 const count=memoryLevels[level],cards=Array.from({length:count*2},(_,i)=>i%count);
 for(let i=cards.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[cards[i],cards[j]]=[cards[j],cards[i]]}
 return {level,cards,matched:new Set(),open:[],moves:0,waiting:false,note:'Turn over any two tiles to find a pair.'};
}
function memoryFlip(game,index){
 if(game.waiting||!Number.isInteger(index)||index<0||index>=game.cards.length||game.matched.has(index)||game.open.includes(index))return 'ignored';
 game.open.push(index);
 if(game.open.length===1){game.note=memoryFaces[game.cards[index]][1]+' — find its match.';return 'first'}
 game.moves++;
 const [a,b]=game.open;
 if(game.cards[a]===game.cards[b]){game.matched.add(a);game.matched.add(b);game.open=[];
  if(game.matched.size===game.cards.length){game.note='Lovely work! You found every pair in '+game.moves+' turns.';return 'complete'}
  game.note='A perfect pair! '+memoryFaces[game.cards[a]][1]+' matched.';return 'match';
 }
 game.waiting=true;game.note=memoryFaces[game.cards[a]][1]+' and '+memoryFaces[game.cards[b]][1]+'. Not a match. Try again!';return 'miss';
}
function memoryHideMiss(game){if(!game.waiting)return;game.open=[];game.waiting=false;game.note='Try another pair whenever you’re ready.'}
let memoryGame=null,memoryTimeout=null,memoryOrigin=null;
function memoryAllowed(){return !!(state.signedIn&&(state.protectedEnrollment?state.protectedActive&&state.protectedProfile:state.me&&!state.termsRequired&&!state.suspension&&!state.privacyPaused&&!state.communityPaused))}
function memoryLauncher(label='Memory tiles'){return '<button type="button" class="secondary memory-launch" data-memory-action="open"><span aria-hidden="true">▦</span> '+label+'</button>'}
function memoryMarkup(){return '<div class="memory-heading"><div><p class="eyebrow">JOURSTORY · A LITTLE BREAK</p><h2 id="memory-title">Memory tiles</h2></div><button type="button" class="icon-btn" data-memory-action="close" aria-label="Close memory tiles">×</button></div><p class="memory-intro" id="memory-help">Flip two cards and find the matching pictures. Take your time: there’s no countdown.</p><div class="memory-difficulty" role="group" aria-label="Difficulty">'+Object.keys(memoryLevels).map(level=>'<button type="button" data-memory-action="level" data-level="'+level+'" aria-pressed="false"><strong>'+({easy:'Easy',classic:'Classic',hard:'Hard'}[level])+'</strong><small>'+memoryLevels[level]+' pairs</small></button>').join('')+'</div><div class="memory-stats"><div><small>Pairs found</small><strong data-memory-stat="pairs">0</strong></div><div><small>Turns</small><strong data-memory-stat="moves">0</strong></div><div><small>Progress</small><progress data-memory-stat="progress" value="0" max="100" aria-label="Pairs completed"></progress></div></div><div class="memory-grid" role="group" aria-label="Memory tiles board"></div><p class="memory-note" data-memory-note role="status" aria-live="polite"></p><div class="memory-footer"><span>Just for fun · private solo play</span><button type="button" class="secondary" data-memory-action="restart">↻ New board</button></div>'}
function memoryPaint(){
 const root=document.getElementById('memory-dialog');if(!root?.open||!memoryGame)return;
 const game=memoryGame;root.querySelector('[data-memory-stat="pairs"]').textContent=(game.matched.size/2)+' / '+game.cards.length/2;
 root.querySelector('[data-memory-stat="moves"]').textContent=game.moves;
 root.querySelector('[data-memory-stat="progress"]').value=100*game.matched.size/game.cards.length;
 root.querySelector('[data-memory-note]').textContent=game.note;
 root.classList.toggle('memory-won',game.matched.size===game.cards.length);
 for(const tile of root.querySelectorAll('[data-memory-action="tile"]')){const i=Number(tile.dataset.index),matched=game.matched.has(i),shown=matched||game.open.includes(i),face=memoryFaces[game.cards[i]];
  tile.classList.toggle('revealed',shown);tile.classList.toggle('matched',matched);tile.setAttribute('aria-disabled',String(matched||game.waiting||shown));
  tile.setAttribute('aria-label','Tile '+(i+1)+': '+(shown?face[1]+(matched?', matched':''):'face down'));
  tile.querySelector('.memory-face').textContent=shown?face[0]:'✳';
  tile.querySelector('.memory-check').hidden=!matched;
 }
}
function memoryNew(level){
 clearTimeout(memoryTimeout);memoryTimeout=null;memoryGame=memoryCreate(level);
 const root=document.getElementById('memory-dialog'),grid=root.querySelector('.memory-grid');
 grid.dataset.level=memoryGame.level;
 grid.innerHTML=memoryGame.cards.map((_,i)=>'<button type="button" class="memory-tile" data-memory-action="tile" data-index="'+i+'"><span class="memory-face" aria-hidden="true">✳</span><span class="memory-check" aria-hidden="true" hidden>✓</span></button>').join('');
 root.querySelectorAll('[data-memory-action="level"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.level===memoryGame.level)));memoryPaint();
}
function memoryClose(){
 clearTimeout(memoryTimeout);memoryTimeout=null;memoryGame=null;
 const root=document.getElementById('memory-dialog');if(root?.open)root.close();
 const old=memoryOrigin;memoryOrigin=null;if(old?.isConnected)old.focus();
}
function memoryOpen(origin){
 if(!memoryAllowed())return;
 const root=document.getElementById('memory-dialog');if(!root||root.open||document.querySelector('#dialog')?.open||document.querySelector('#cookie-dialog')?.open)return;
 memoryOrigin=origin;root.innerHTML=memoryMarkup();root.showModal();memoryNew('classic');root.querySelector('[data-memory-action="level"][data-level="classic"]').focus();
}
document.addEventListener('click',ev=>{
 const button=ev.target.closest('[data-memory-action]');if(!button)return;
 ev.preventDefault();ev.stopImmediatePropagation();const action=button.dataset.memoryAction;
 if(action==='open'){memoryOpen(button);return}
 if(action==='close'){memoryClose();return}
 const root=document.getElementById('memory-dialog');if(!root?.open||!memoryGame||!root.contains(button))return;
 if(action==='level'){if(Object.hasOwn(memoryLevels,button.dataset.level)&&button.dataset.level!==memoryGame.level)memoryNew(button.dataset.level);return}
 if(action==='restart'){memoryNew(memoryGame.level);return}
 if(action!=='tile')return;
 const game=memoryGame,result=memoryFlip(game,Number(button.dataset.index));if(result==='ignored')return;memoryPaint();
 if(result==='miss')memoryTimeout=setTimeout(()=>{if(memoryGame!==game||!root.open)return;memoryHideMiss(game);memoryTimeout=null;memoryPaint()},950);
},true);
document.addEventListener('cancel',ev=>{if(ev.target.id==='memory-dialog'){ev.preventDefault();memoryClose()}},true);
