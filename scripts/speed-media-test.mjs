import assert from 'node:assert/strict';
import {createPrivateMediaLoader} from '../web/media-loader.js';
let visible=[],calls=[],revoked=[],nextUrl=0;
const pending=[];
const document={querySelectorAll:()=>visible,createElement:()=>({})};
const URL={createObjectURL:()=>('blob:'+ ++nextUrl),revokeObjectURL:url=>revoked.push(url)};
const loader=createPrivateMediaLoader({document,URL,AbortController,getMedia:(path,signal)=>new Promise((resolve,reject)=>{calls.push({path,signal});pending.push({resolve,reject})})});
function img(path){return {dataset:{privateMedia:path},isConnected:true,src:'',removeAttribute(k){delete this[k]},classList:{contains:()=>true},remove(){this.isConnected=false},replaceWith(){this.isConnected=false}}}
const a=img('/avatar/a'),b=img('/avatar/a'),c=img('/avatar/a'),d=img('/avatar/b');visible=[a,b,c,d];loader.refresh();
assert.equal(calls.length,2,'Four DOM nodes with two paths require two requests, formerly four');
pending[0].resolve({});pending[1].resolve({});await new Promise(r=>setImmediate(r));
assert.equal(a.src,b.src);assert.equal(b.src,c.src);assert.notEqual(d.src,a.src);
a.isConnected=false;visible=[b,c,d];loader.refresh();assert.equal(revoked.length,0);
b.isConnected=false;c.isConnected=false;visible=[d];loader.refresh();assert.deepEqual(revoked,['blob:1']);
// No reuse of an already resolved job in a later render.
const fresh=img('/avatar/b');visible=[d,fresh];loader.refresh();assert.equal(calls.length,3);
loader.clear();assert.equal(calls[2].signal.aborted,true);assert.equal(d.src,undefined);pending[2].resolve({});await new Promise(r=>setImmediate(r));assert.equal(fresh.src,undefined,'Stale request may not attach after clear/account change');assert.deepEqual(revoked,['blob:1','blob:2']);
console.log('Verified four simultaneous image nodes make two authenticated downloads instead of four; shared object URL released exactly once, no resolved-media cache, no stale media after account/navigation clear.');
