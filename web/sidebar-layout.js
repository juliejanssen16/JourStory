/* Fit long sticky sidebars into the document flow, including at browser zoom.
   A sidebar that is taller than the viewport scrolls with the page until
   its bottom is reachable; it never creates a third independent scroll. */
function sidebarStickyOffset(height,viewport){
 return Math.min(0,Math.floor(viewport-height));
}
function initSidebarLayout(){
 const columns=[...document.querySelectorAll('.shell > .left,.shell > .right')];
 if(!columns.length)return;
 const header=document.querySelector('.mobile-header');
 const adjust=()=>{
  const viewport=document.documentElement.clientHeight||window.innerHeight;
  if(header){const value=header.offsetHeight+'px';if(document.documentElement.style.getPropertyValue('--reel-header-height')!==value)document.documentElement.style.setProperty('--reel-header-height',value);}
  for(const column of columns){
   const top=sidebarStickyOffset(column.offsetHeight,viewport);
   const css=top+'px';
   if(column.style.getPropertyValue('--sidebar-top')!==css)column.style.setProperty('--sidebar-top',css);
  }
 };
 if(typeof ResizeObserver==='function'){
  const observer=new ResizeObserver(adjust);
  columns.forEach(column=>observer.observe(column));if(header)observer.observe(header);
 }
 window.addEventListener('resize',adjust,{passive:true});adjust();
}
initSidebarLayout();
