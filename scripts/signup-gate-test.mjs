import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const pg=new PGlite();
await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE supabase_auth_admin; CREATE SCHEMA jourstory; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid);');
await pg.exec(readFileSync('supabase/migrations/20261222195100_signup_gate.sql','utf8'));
const event={user:{email:'test@example.test',app_metadata:{provider:'email'},user_metadata:{jourstory_age_confirmed:true,jourstory_terms_accepted:true,jourstory_privacy_acknowledged:true,jourstory_policy_version:'2026-12-22-email-2'}}};
async function check(e){return (await pg.query('SELECT public.jourstory_before_user_created($1::jsonb) AS result',[JSON.stringify(e)])).rows[0].result}
assert.equal((await check(event)).error.http_code,403);
await pg.exec("UPDATE jourstory.signup_control SET mode='invite'");
assert.equal((await check(event)).error.http_code,403);
await pg.exec("INSERT INTO jourstory.signup_invites(email,expires_at) VALUES('test@example.test',now()+interval '1 day')");
assert.deepEqual(await check(event),{});
assert.equal((await check({...event,user:{...event.user,user_metadata:{}}})).error.http_code,400);
await pg.exec("UPDATE jourstory.signup_control SET mode='public',max_accounts=1; INSERT INTO auth.users VALUES(gen_random_uuid());");
assert.equal((await check(event)).error.http_code,429);
await pg.close();console.log('Verified closed, invite-only, policy affirmation and membership-cap controls.');
