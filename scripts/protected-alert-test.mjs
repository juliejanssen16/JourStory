import assert from 'node:assert/strict';
import {sendTeenVerificationAlert} from '../supabase/functions/jourstory/access-waitlist.js';
let calls=0,payload;
const fetcher=async (url,options)=>{calls++;assert.equal(url,'https://api.brevo.com/v3/smtp/email');payload=JSON.parse(options.body);return {ok:true}};
assert.equal(await sendTeenVerificationAlert({ready:false},fetcher),false);assert.equal(calls,0);
assert.equal(await sendTeenVerificationAlert({ready:true,key:'test-only-not-real',sender:'no-reply@notify.jourstory.nl'},fetcher),true);
assert.equal(calls,1);assert.deepEqual(payload.to,[{email:'jourhelp@icloud.com'}]);assert.match(payload.textContent,/No applicant information/);assert.match(payload.textContent,/https:\/\/jourstory.nl\/#moderation/);assert.equal('attachment' in payload,false);
console.log('Verified generic owner email alert: no applicant data or attachment, no real email sent.');
