import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const source=fs.readFileSync('web/world-ui.js','utf8'),ctx={main:{innerHTML:''},head:(h,p)=>'<h1>'+h+'</h1><p>'+p+'</p>'};vm.createContext(ctx);vm.runInContext(source,ctx);ctx.worldView();for(const [v,label] of [['letters','Open When letters'],['scrapbooks','Shared scrapbooks'],['plans','JourPlans']]){assert.match(ctx.main.innerHTML,new RegExp('data-view="'+v+'"'));assert.ok(ctx.main.innerHTML.includes(label));assert.equal(ctx.worldSelected(v),true)}
assert.equal(ctx.worldSelected('home'),false);assert.equal(ctx.worldSelected('world'),true);assert.match(ctx.main.innerHTML,/never public/);
const client=fs.readFileSync('web/client.js','utf8'),html=fs.readFileSync('web/page.html','utf8'),css=fs.readFileSync('web/world-layout.css','utf8');
assert.match(client,/\['world','heart','Our little world'\]/);assert.match(client,/state\.view==='world'\)\{worldView\(\)\}/);
for(const [v,fn] of [['letters','lettersView'],['scrapbooks','scrapbooksView'],['plans','plansView']])assert.match(client,new RegExp("state\\.view==='"+v+"'\\)\\{await "+fn+"\\(seq\\)\\}"));
assert.match(html,/class="mobile-world" data-view="world"/);assert.match(css,/grid-template-columns:repeat\(auto-fit/);assert.match(css,/var\(--card\)/);
console.log('Verified all three private hub cards, mobile/desktop navigation, routes, and theme-aware styling.');
