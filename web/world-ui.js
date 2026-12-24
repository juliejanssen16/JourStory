/* A calm, member-only home for the three shared-moment features. */
const worldViews=Object.freeze(['world','letters','scrapbooks','plans']);
const worldFeatures=Object.freeze([
 {view:'letters',icon:'💌',name:'Open When letters',desc:'A little surprise for someone you care about. Choose a future day for your letter to unlock.',tag:'Something to look forward to',label:'Open letter box'},
 {view:'scrapbooks',icon:'📸',name:'Shared scrapbooks',desc:'Collect your favourite photos, little stories and memories together in a private album.',tag:'Made together',label:'Open scrapbooks'},
 {view:'plans',icon:'🗓️',name:'JourPlans',desc:'Invite your favourite people to a little get-together, RSVP and count down to the day.',tag:'Make time for each other',label:'Open plans'}
]);
function worldSelected(view){return worldViews.includes(view)}
function worldView(){
 const cards=worldFeatures.map(item=>'<article class="panel world-feature"><div class="world-feature-icon" aria-hidden="true">'+item.icon+'</div><p class="world-tag">'+item.tag+'</p><h2>'+item.name+'</h2><p>'+item.desc+'</p><button class="primary" type="button" data-view="'+item.view+'">'+item.label+' →</button></article>').join('');
 main.innerHTML=head('Our little world','A space for the people who make your world a little brighter.')+
 '<section class="world-hero panel"><span class="world-hero-sparkle" aria-hidden="true">✦</span><p class="eyebrow">JOURSTORY · TOGETHER</p><h2>Make little moments <em>mean more.</em></h2><p>Things to look forward to, memories to keep, and plans to make together. Go at your own pace.</p></section>'+
 '<div class="world-features">'+cards+'</div>'+(typeof memoryLauncher==='function'?'<section class="panel memory-world-card"><div><p class="eyebrow">A little break</p><h2>Memory tiles</h2><p>Match cute pictures in a quiet solo game.</p></div>'+memoryLauncher('Play')+'</section>':'')+'<section class="world-privacy panel"><span aria-hidden="true">♡</span><div><h2>Just between you and your people</h2><p>These spaces are never public. You choose who you invite, and each person controls their own participation.</p></div></section>';
}
