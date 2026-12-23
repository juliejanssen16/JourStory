import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const e=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
let dialogBody='';const ctx={e,document:{addEventListener(){}},dialog:(title,body)=>{dialogBody=body},Date};vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/access-waitlist-ui.js','utf8'),ctx);
assert.match(ctx.waitlistCapacityMarkup(),/community is full/);assert.match(ctx.waitlistCapacityMarkup(),/Request access/);assert.match(ctx.waitlistCapacityMarkup(),/Already a member/);
ctx.waitlistRequestDialog();assert.match(dialogBody,/type="email"/);assert.match(dialogBody,/name="ageConfirmed"/);assert.match(dialogBody,/name="consented"/);assert.doesNotMatch(dialogBody,/name="password"|name="display_name"/);
const owner=ctx.waitlistOwnerMarkup({used:250,cap:250,full:true,pending:1,waiting:1,emailAlerts:false,requests:[{id:'one',email:'person@example.test',status:'approved_waiting',alert_status:'unconfigured',created_at:Date.now()}]});
assert.match(owner,/250 \/ 250 accounts/);assert.match(owner,/person@example.test/);assert.match(owner,/Try to issue invitation/);assert.match(owner,/not configured/);
console.log('Verified kind capacity panel, sign-in preserved, minimal email/consent form, owner queue and approved-waiting controls.');
