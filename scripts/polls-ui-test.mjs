import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const listeners={},calls=[],confirmations=[];
const context={document:{querySelector:()=>({}),addEventListener:(k,fn)=>listeners[k]=fn},window:{},JSAuth:{api:async(path,method,payload)=>{calls.push({path,method,payload});return {poll:sample}}},confirm:t=>{confirmations.push(t);return true}};
vm.createContext(context);
vm.runInContext(fs.readFileSync('web/client.js','utf8').replace(/\ninit\(\);\s*$/,''),context);
vm.runInContext("state.me={id:'viewer'}",context);
context.toast=()=>{};
const sample={id:'test',question:'<script>',visibility:'private',closes:Date.now()+3600000,canVote:true,options:[{position:1,label:'<option>',votes:1,selected:true},{position:2,label:'second',votes:0,selected:false}],total:1};
const html=context.pollCard(sample,'post',{author:'owner',revision:2});
assert.match(html,/&lt;script&gt;/);
assert.match(html,/&lt;option&gt;/);
assert.match(html,/data-poll-revision="2"/);
assert.match(html,/aria-pressed="true"/);
assert.match(html,/Remove my vote/);
assert.doesNotMatch(html,/See voters/);
assert.match(context.pollCard({...sample,visibility:'visible',canVote:false},'post',{author:'viewer'}),/See voters/);
assert.match(context.pollComposer('post'),/name="pollHours"/);
assert.doesNotMatch(context.pollComposer('story'),/name="pollHours"/);
assert.match(context.pollComposer('post'),/small groups may infer/);
const f={querySelector:s=>({
 '[name="pollEnabled"]':{checked:true},
 '[name="pollQuestion"]':{value:'What?'},
 '[name="pollOption0"]':{value:'A'},
 '[name="pollOption1"]':{value:'B'},
 '[name="pollVisibility"]':{value:'visible'},
 '[name="pollHours"]':{value:'72'}
 }[s]||null)};
assert.equal(context.pollPayload(f,'post').visibility,'visible');
assert.equal(context.pollPayload(f,'story').hours,24);
context.sample=sample;
vm.runInContext("state.posts=[{id:'test',author:'owner',revision:2,poll:sample}]",context);
const box={dataset:{pollCard:'test',pollKind:'post',pollRevision:'2',pollVisibility:'private'},isConnected:true,outerHTML:''};
await context.pollAction('poll-vote',{closest:()=>box,dataset:{position:'2'}});
assert.match(confirmations[0],/Only totals/);
assert.equal(calls[0].payload.acknowledged,true);
assert.equal(calls[0].payload.position,2);
assert.equal(calls[0].payload.revision,2);
assert.match(box.outerHTML,/poll-card/);
console.log('Verified poll composer, privacy disclosure, escaped output, selected result, author-only voter button and explicit voting ack.');
