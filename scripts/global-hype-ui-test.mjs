import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code=fs.readFileSync('web/client.js','utf8');
const start=code.indexOf('// The Hype widget'),end=code.indexOf('function postCard(',start);
assert.ok(start>0&&end>start);
const post={id:'p1',revision:4,audience:'global',hype:{score:0,mine:0}};
const state={view:'home',mode:'global',seq:1,me:{id:'b'}};
const score={textContent:'0'};
const button=vote=>({dataset:{id:'p1',vote:String(vote),revision:'4'},disabled:false,classList:{toggle(k,v){this[k]=v}},setAttribute(k,v){this[k]=v},closest(sel){return sel==='.post'?card:widget}});
const buttons=[button(1),button(-1)];
const widget={querySelector(q){return score},querySelectorAll(q){return buttons}};
const card={dataset:{},isConnected:true,querySelector(q){return widget}};
const calls=[];let next={score:1,mine:1};
const ctx={state,e:String,postById:()=>post,api:async(path,method,data)=>{assert.ok(buttons.every(x=>x.disabled));calls.push({path,method,vote:data.vote,revision:data.revision});return next}};
vm.createContext(ctx);vm.runInContext(code.slice(start,end)+';globalThis.markup=globalHypeMarkup;globalThis.act=globalHypeAction;globalThis.apply=globalHypeApply;',ctx);
assert.match(ctx.markup(post),/aria-label="Upvote Hype" aria-pressed="false"/);assert.match(ctx.markup(post),/aria-label="Downvote Hype"/);
assert.equal(ctx.markup({...post,audience:'followers'}),'');assert.equal(ctx.markup({...post,hype:null}),'');
for(const view of ['person','saved','post','reels','explore']){state.view=view;assert.equal(ctx.markup(post),'')}
state.view='home';for(const mode of ['all','following']){state.mode=mode;assert.equal(ctx.markup(post),'')}
state.mode='global';await ctx.act(buttons[0]);assert.deepEqual(calls[0],{path:'/global-hype/p1',method:'POST',vote:1,revision:4});assert.equal(score.textContent,'+1');assert.equal(buttons[0]['aria-pressed'],'true');assert.equal(buttons[1]['aria-pressed'],'false');assert.ok(buttons.every(x=>!x.disabled));
next={score:0,mine:0};await ctx.act(buttons[0]);assert.equal(calls[1].vote,0);
next={score:-1,mine:-1};await ctx.act(buttons[1]);assert.equal(calls[2].vote,-1);assert.equal(score.textContent,'-1');assert.equal(buttons[1]['aria-pressed'],'true');
ctx.apply(card,post,{hype:{score:3,mine:-1}});assert.equal(score.textContent,'+3');
state.mode='following';await ctx.act(buttons[0]);assert.equal(calls.length,3);state.mode='global';card.dataset.liveStale='true';await ctx.act(buttons[0]);assert.equal(calls.length,3);
assert.match(code,/globalHypeMarkup\(p\)\+'<\/div><div id="comments-/);assert.match(code,/data-action="like"/);assert.match(code,/state.mode==='global'\)globalHypeApply/);assert.match(code,/state.mode==='global'\?\{mode:'global'\}/);assert.match(code,/\['like','hype-vote'/);
const css=fs.readFileSync('web/style.css','utf8');assert.match(css,/min-width:44px/);assert.match(css,/\.post-actions:has\(\.global-hype\)\{flex-wrap:wrap\}/);assert.match(css,/var\(--rose-dark\)/);
console.log('Verified Global-only accessible Hype UI, unchanged likes, toggle/change/undo, live count updates, stale/other-page guards and mobile/theme styles.');
