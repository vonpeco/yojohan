(() => {
 const selector='article[data-testid="tweet"],article[role="article"],[data-testid="tweet"][role="article"]';
 const quoteSelector='[data-testid="quoteTweet"],[data-testid="card.wrapper"],div[role="link"],blockquote';
 const actionSelector='[data-testid="reply"],[data-testid="retweet"],[data-testid="unretweet"],[data-testid="like"],[data-testid="unlike"],[data-testid="bookmark"],[data-testid="removeBookmark"],[data-testid="share"]';
 const version="0.1.3";
 const xHost=/^(?:(?:www|mobile)\.)?(?:x\.com|twitter\.com)$/i;
 function own(article,node){
  const quote=node.closest(quoteSelector);
  return node.closest(selector)===article&&(!quote||quote===article||!article.contains(quote));
 }
 function statusId(link){
  if(!link)return null;
  try{
   const url=new URL(link.getAttribute('href'),location.href);
   if(url.protocol!=='https:'||!xHost.test(url.hostname))return null;
   return url.pathname.match(/^\/(?:[\w]+|i\/web)\/status\/([1-9]\d{0,19})(?:\/)?$/)?.[1]??null;
  }catch{return null;}
 }
 function routeId(){
  try{
   const url=new URL(location.href);
   if(url.protocol!=='https:'||!xHost.test(url.hostname))return null;
   return url.pathname.match(/^\/(?:[\w]+|i\/web)\/status\/([1-9]\d{0,19})(?:\/(?:photo|video)\/\d+)?\/?$/)?.[1]??null;
  }catch{return null;}
 }
 function ids(links){return [...new Set(links.map(statusId).filter(Boolean))];}
 function tweetId(article){
  // The post's author/date header is preferable to links in its quoted media.
  const headers=[...article.querySelectorAll('[data-testid="User-Name"],[data-testid="UserName"]')].filter(node=>own(article,node));
  if(headers.length){
   const header=headers[0];
   const headerIds=ids([...header.querySelectorAll('a[href*="/status/"]')].filter(node=>own(article,node)));
   if(headerIds.length===1)return headerIds[0];
   if(headerIds.length>1)return null;
  }
  const dateIds=ids([...article.querySelectorAll('a[href*="/status/"] time')].filter(node=>own(article,node)).map(node=>node.closest('a')));
  return dateIds.length===1?dateIds[0]:null;
 }
 function actionGroup(article){
  for(const action of article.querySelectorAll(actionSelector)){
   if(!own(article,action))continue;
   const group=action.closest('[role="group"]');
   if(group&&group!==article&&own(article,group))return group;
  }
  const groups=[...article.querySelectorAll('[role="group"]')].filter(group=>own(article,group));
  // If X changes the action layout, keep the control on the verified post.
  return groups.length===1?groups[0]:article;
 }
 function createButton(id,route=false){
  const button=document.createElement('button');
  button.type='button';button.dataset.yojohan=id;button.dataset.yojohanVersion=version;button.textContent=route?'四 Compartir':'四';
  button.title=route?'Compartir post abierto en yojohan':'Compartir en yojohan';button.setAttribute('aria-label',button.title);
  button.style.cssText='color:#a78bfa;background:transparent;border:0;cursor:pointer;font-size:19px;padding:4px 8px;flex:none';
  if(route){
   button.dataset.yojohanRoute=id;
   button.style.cssText+=';position:fixed;bottom:76px;right:20px;z-index:2147483646;background:#171622;border:1px solid #a78bfa;border-radius:20px;padding:9px 15px;font-size:14px;font-weight:600;box-shadow:0 3px 12px #0005';
  }
  button.addEventListener('click',async e=>{
   e.preventDefault();e.stopPropagation();if(!e.isTrusted||button.disabled)return;
   if(route&&routeId()!==id){schedule();return;}
   button.disabled=true;button.textContent='…';
   try{const r=await chrome.runtime.sendMessage({type:'share',id,...(route?{route:true}:{})});button.textContent=r?.ok?'✓':'!';button.title=r?.ok?'Publicado en yojohan':(r?.error||'No confirmado; revisá yojohan');}
   catch{button.textContent='!';button.title='No se pudo confirmar; recargá X y revisá si la extensión está habilitada.';}
   finally{button.disabled=false;button.setAttribute('aria-label',button.title);}
  });
  return button;
 }
 function scan(){
  const current=routeId();let currentHasButton=false;
  for(const article of document.querySelectorAll(selector)){
   // A nested tweet is a quote, not a separate action surface.
   if(article.parentElement?.closest(selector))continue;
   const id=tweetId(article);
   const group=id?actionGroup(article):null;
   const buttons=[...article.querySelectorAll('[data-yojohan]')].filter(button=>button.closest(selector)===article);
   let keep=null;
   for(const button of buttons){
    if(!keep&&group&&button.parentElement===group&&button.dataset.yojohan===id&&button.dataset.yojohanVersion===version)keep=button;
    else button.remove();
   }
   if(group&&!keep)group.append(createButton(id));
   if(group&&id===current)currentHasButton=true;
  }
  // On a detail page X may render the main timestamp without a permalink.
  // Never assume that an unidentifiable article is the active post: a thread
  // can include parent posts, quotes and replies. Use a standalone, explicitly
  // labeled URL-based control, removed as soon as the real inline one exists.
  const fallback=document.querySelector('button[data-yojohan-route]');
  const hasPage=document.querySelector('main,[role="main"],[data-testid="primaryColumn"],'+selector);
  const needsFallback=!!(current&&hasPage&&!currentHasButton&&document.body);
  if(fallback&&(!needsFallback||fallback.dataset.yojohanRoute!==current||fallback.dataset.yojohanVersion!==version))fallback.remove();
  if(needsFallback&&!document.querySelector('button[data-yojohan-route]'))document.body.append(createButton(current,true));
 }
 let scheduled=false;
 const schedule=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;scan();});}};
 new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['href','data-testid','role']});
 // X uses client-side navigation; handle history changes even if the new page
 // has not mutated its DOM yet. Only rescan on URL change, not every tick.
 let lastUrl=location.href;
 const routeChanged=()=>{if(lastUrl!==location.href){lastUrl=location.href;schedule();}};
 addEventListener('popstate',routeChanged);
 addEventListener('hashchange',routeChanged);
 setInterval(routeChanged,1000);
 scan();
})();
