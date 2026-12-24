import fs from 'node:fs';
import {build} from 'esbuild';
fs.rmSync('dist',{recursive:true,force:true});fs.mkdirSync('dist',{recursive:true});
for(const f of ['style.css','config.js','favicon.svg','_headers','manifest.webmanifest','app-icon-192.png','app-icon-512.png','app-icon-maskable.png','apple-touch-icon.png','responsive-extra.css','themes.css','world-layout.css','presence.css','loading.css','verified.css','collab.css','guestbook.css','spotify-icon.png','jourstory-youtube-helper.zip','push-worker.js'])fs.copyFileSync('web/'+f,'dist/'+f);
fs.copyFileSync('web/page.html','dist/index.html');
fs.writeFileSync('dist/client.js',['storage.js','theme-ui.js','legal-ui.js','auth-ui.js','birthday-ui.js','guestbook-ui.js','voice-notes-ui.js','protected-ui.js','invite-links-ui.js','access-waitlist-ui.js','gif-catalog.js','custom-art-ui.js','gif-ui.js','emoji-ui.js','install-ui.js','receipt-ui.js','spotify-ui.js','youtube-ui.js','push-ui.js','post-edits-ui.js','mentions-ui.js','group-ui.js','letters-ui.js','plans-ui.js','dm-ui.js','reels-ui.js','reel-collections-ui.js','sidebar-layout.js','scrapbooks-ui.js','world-ui.js','presence-ui.js','verified-ui.js','collab-ui.js','carousels-ui.js','topic-ui.js','quote-reposts-ui.js','profile-shelves-ui.js','memory-ui.js','client.js'].map(x=>fs.readFileSync('web/'+x,'utf8')).join('\n'));
await build({entryPoints:['web/auth.js'],bundle:true,minify:true,format:'iife',platform:'browser',outfile:'dist/auth.js',target:['es2022'],legalComments:'eof'});
fs.writeFileSync('dist/.nojekyll','');fs.copyFileSync('CNAME','dist/CNAME');
// Dashboard-ready single-file version preserves the same tested modules and external npm imports.
// No project key, owner email, connection string or service secret is bundled.
const read=x=>fs.readFileSync('supabase/functions/jourstory/'+x,'utf8');
let api=read('index.ts').replace(/^import .*from \"\.\/access-waitlist\.js\";.*\n/m,'').replace(/^import \{ handler \}.*\n/m,'').replace(/^import \{ pgAdapter \}.*\n/m,'').replace(/^import \{ storageAdapter \}.*\n/m,'').replace(/^import legal from .*\n/m,'');
api=api.replace(/^import .*from \"\.\/push\.js\";.*\n/m,'');
const imports=api.split('\n').slice(0,3).join('\n');api=api.split('\n').slice(3).join('\n');
const code=[imports,'const legal='+read('legal.json')+';',...['birthdays.js','guestbook.js','profile-shelves.js','protected-photo.js','protected-safety.js','protected-social.js','protected-enrollment.js','voice-notes.js','collab-posts.js','verified-badges.js','access-waitlist.js','invite-links.js','mentions.js','online-presence.js','open-when-letters.js','jourplans.js','group-chats.js','post-edits.js','push.js','spotify.js','reels.js','custom-art.js','scrapbooks.js','profile-bells.js','core.js','db-adapter.js','storage-adapter.js'].map(x=>read(x).replace(/^import .*(?:profile-shelves|birthdays|guestbook|protected-photo|protected-safety|protected-social|protected-enrollment|voice-notes|collab-posts|verified-badges|access-waitlist|invite-links|mentions|online-presence|spotify|push|post-edits|group-chats|open-when-letters|jourplans|reels|custom-art|scrapbooks|profile-bells)\.js.*\n/gm,'').replace(/\bexport (?=(?:async )?(?:function|const)\b)/g,'')),api].join('\n');
fs.mkdirSync('dist-edge',{recursive:true});fs.writeFileSync('dist-edge/index.ts',code);
console.log('Built independently hosted frontend and Supabase Edge Function.');
