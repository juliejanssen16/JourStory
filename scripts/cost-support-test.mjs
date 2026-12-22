import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync('web/page.html','utf8'),css=readFileSync('web/style.css','utf8');
const links=[...html.matchAll(/<a class="coffee-link"[^>]+>Buy me a coffee &lt;3<\/a>/g)].map(m=>m[0]);
assert.equal(links.length,4,'desktop and mobile header and footer');
for(const link of links){assert.match(link,/href="https:\/\/ko-fi\.com\/H2H3BLIXY"/);assert.match(link,/target="_blank"/);assert.match(link,/rel="noopener noreferrer"/);assert.match(link,/optional running-cost support/)}
assert.equal((html.match(/Optional support for JourStory running costs only. No account benefits or paid features./g)||[]).length,2);
assert.equal((html.match(/Optional · running costs only/g)||[]).length,2);
assert.doesNotMatch(html,/<(?:script|iframe|img|link)[^>]+ko-fi/);
assert.match(css,/\.mobile-coffee-header\{display:none\}/);
assert.match(css,/@media \(max-width:650px\)\{\.mobile-header\{flex-wrap:wrap/);
console.log('Verified four direct Ko-fi links, cost-only notices, no embeds, responsive rules.');
