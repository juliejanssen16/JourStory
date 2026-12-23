/* Topic browsing is viewer-scoped and asks the server for current authorized posts. */
let topicTag='',topicPrefix='',topicNext=false,topicPageOffset=0;
function validTopic(raw,optional=false){
 const value=String(raw??'').trim().replace(/^#/,'');
 return optional&&!value?'':/^[A-Za-z0-9_]{1,32}$/.test(value)?value.toLowerCase():null;
}
function topicPostMarkup(text,mentions=[]){
 // Escape raw fragments before constructing markup. A URL's #fragment isn't a topic.
 const source=String(text??''),map=new Map((mentions||[]).map(m=>[String(m.handle).toLowerCase(),m.id]));
 const pattern=/(?<![^\s(])#([A-Za-z0-9_]{1,32})(?![\p{L}\p{N}_])|(?<![A-Za-z0-9_@.])@([A-Za-z0-9_]{3,24})(?![A-Za-z0-9_])/gu;
 let last=0,html='';
 for(const m of source.matchAll(pattern)){
  html+=e(source.slice(last,m.index));
  if(m[1])html+='<button type="button" class="mention-link topic-link" data-action="topic-open" data-id="'+e(m[1].toLowerCase())+'" aria-label="Explore topic '+e(m[0])+'">'+e(m[0])+'</button>';
  else if(map.has(m[2].toLowerCase()))html+='<button type="button" class="mention-link text-button" data-person="'+e(map.get(m[2].toLowerCase()))+'">'+e(m[0])+'</button>';
  else html+=e(m[0]);
  last=m.index+m[0].length;
 }
 return html+e(source.slice(last));
}
function topicBrowseButton(){return '<button class="secondary topic-browse-button" type="button" data-view="topics"># Explore topics</button>'}
function topicChip(tag,count=null){
 const safe=validTopic(tag);if(!safe)return '';
 return '<button type="button" class="secondary topic-chip" data-action="topic-open" data-id="'+e(safe)+'"><strong>#'+e(safe)+'</strong>'+(count===null?'': '<small>'+Number(count)+' '+(Number(count)===1?'post':'posts')+'</small>')+'</button>';
}
function topicView(data={}){
 const selected=!!topicTag,query=selected?topicTag:topicPrefix,topics=data.topics||[];
 main.innerHTML=head(selected?'#'+topicTag:'Explore topics',selected?'Latest posts with this topic, visible to you.':'Discover conversations through hashtags.','<button class="secondary" data-view="explore">Back to Discover</button>')+
 '<section class="panel topic-search"><h2>Find a hashtag</h2><form class="search-form" id="topic-search-form"><input class="search-input" name="tag" placeholder="e.g. photography" maxlength="33" aria-label="Hashtag" value="'+e(query)+'"><button class="primary">Search</button></form><p class="fineprint">Use 1–32 letters A–Z, numbers or underscores. Topics never change a post’s audience.</p>'+
 (selected?'<button type="button" class="text-button" data-view="topics">Browse all topics</button>':'')+'</section>'+
 (selected?'<div class="feed-heading"><span>Newest first</span><button class="text-button" data-action="refresh">'+ico('refresh')+' Refresh</button></div>'+(state.posts.length?state.posts.map(postCard).join(''):empty('#','Nothing here yet','No visible posts use this exact hashtag.'))+(topicNext?'<button class="secondary" data-action="topic-more">Load older posts</button>':''):
 '<section class="panel topic-list"><h2>'+ (topicPrefix?'Matching topics':'Recent Global topics')+'</h2><p class="fineprint">Suggestions come from recent Global posts you are allowed to see. Private hashtags never appear in these suggestions; exact search only returns posts you can already see.</p>'+(topicPrefix?'<div class="topic-exact"><p>Open the exact hashtag:</p>'+topicChip(topicPrefix)+'</div>':'')+(topics.length?'<div class="topic-grid">'+topics.map(t=>topicChip(t.tag,t.posts)).join('')+'</div>':'<p class="fineprint topic-empty">No recent Global topics match. You can still search any exact hashtag.</p>')+'</section>');
 if(selected){restoreComments();refreshReceiptObserver()}
}
function topicSetRoute(extra){topicTag=validTopic(extra,true)||'';topicPrefix='';topicNext=false;topicPageOffset=0}
async function topicLoad(seq){
 const tag=topicTag,prefix=topicPrefix,actor=state.me?.id;
 const data=await api('/topics?'+(tag?'tag='+encodeURIComponent(tag):'q='+encodeURIComponent(prefix)));
 if(seq!==state.seq||state.view!=='topics'||state.me?.id!==actor||tag!==topicTag||prefix!==topicPrefix)return;
 state.posts=tag?(data.posts||[]):[];topicNext=!!data.more;topicPageOffset=0;topicView(data);
}
function topicSearch(raw){
 const q=validTopic(raw,true);if(q===null){toast('Choose 1–32 letters A–Z, numbers or underscores.');return}
 if(q){topicPrefix=q;topicTag='';topicNext=false;state.commentOpen.clear();history.replaceState(null,'','#topics');loadView({quiet:true})}
 else go('topics');
}
async function topicLoadMore(button){
 if(!topicTag||!topicNext)return;
 const seq=state.seq,tag=topicTag,actor=state.me?.id,offset=topicPageOffset+25;
 button.disabled=true;
 try{
  const d=await api('/topics?tag='+encodeURIComponent(tag)+'&offset='+offset);
  if(seq!==state.seq||tag!==topicTag||actor!==state.me?.id||state.view!=='topics')return;
  state.posts.push(...(d.posts||[]).filter(p=>!state.posts.some(x=>x.id===p.id)));
  // A concurrent edit/post can shift pages. Dedupe displayed cards while
  // advancing the server offset exactly once per successful page.
  topicPageOffset=offset;topicNext=!!d.more;topicView();
 }finally{if(button.isConnected)button.disabled=false}
}
