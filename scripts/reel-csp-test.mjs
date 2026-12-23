import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
const parse=s=>new Map(s.split(';').map(d=>d.trim().split(/\s+/)).filter(x=>x[0]).map(([k,...v])=>[k,v]));
const html=read('web/page.html');
const meta=html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/i)?.[1];
const header=read('web/_headers').match(/Content-Security-Policy:\s*([^\n]+)/i)?.[1];
assert.ok(meta&&header,'Both independently enforced CSP policies must exist');
const toml=read('netlify.toml').match(/Content-Security-Policy\s*=\s*"([^"]+)"/i)?.[1];
assert.ok(toml);
for(const [name,policy] of [['HTML meta',meta],['Netlify headers',header],['Netlify configuration',toml]]){
 const p=parse(policy);
 assert.deepEqual(p.get('media-src'),["'self'",'blob:'],name+' must permit local authenticated Blob playback, not arbitrary video sites');
 assert.deepEqual(p.get('default-src'),["'self'"]);
 assert.deepEqual(p.get('object-src'),["'none'"]);
 assert.ok(!p.get('media-src').includes('https:')&&!p.get('media-src').includes('*'));
}
assert.match(html,/client\.js\?v=video-csp-1/);
console.log('Verified every enforced CSP permits local Blob video playback without allowing third-party video sources; refreshed frontend asset URLs.');
