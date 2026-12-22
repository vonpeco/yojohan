const selector='article[data-testid="tweet"],article[role="article"]';
function own(article,node){return node.closest(selector)===article&&!node.closest('[data-testid="quoteTweet"],[data-testid="card.wrapper"]');}
function tweetParts(article){
 const links=[...article.querySelectorAll('a[href*="/status/"] time')].filter(node=>own(article,node)).map(node=>node.closest('a'));
 const ids=new Set(links.map(link=>link?.getAttribute('href')?.match(/\/status\/([1-9]\d{0,19})(?:\/|$|\?)/)?.[1]).filter(Boolean));
 if(ids.size!==1)return null; // Never guess the ID of a quoted post.
 const groups=[...article.querySelectorAll('[role="group"]')].filter(group=>own(article,group));
 const group=groups.find(g=>g.querySelector('[data-testid="reply"],[data-testid="retweet"],[data-testid="unretweet"],[data-testid="like"],[data-testid="unlike"]'))??(groups.length===1?groups[0]:null);
 return group?{group,id:[...ids][0]}:null;
}
function scan(){
 for(const article of document.querySelectorAll(selector)){
  const parts=tweetParts(article);if(!parts)continue;
  const {group,id}=parts;
  let button=group.querySelector('[data-yojohan]');
  if(button?.dataset.yojohan===id)continue;
  button?.remove();
  button=document.createElement('button');
  button.type='button';button.dataset.yojohan=id;button.textContent='四';
  button.title='Compartir en yojohan';button.setAttribute('aria-label',button.title);
  button.style.cssText='color:#a78bfa;background:transparent;border:0;cursor:pointer;font-size:19px;padding:4px 8px';
  button.addEventListener('click',async e=>{
   e.preventDefault();e.stopPropagation();if(!e.isTrusted||button.disabled)return;
   button.disabled=true;button.textContent='…';
   try{const r=await chrome.runtime.sendMessage({type:'share',id});button.textContent=r?.ok?'✓':'!';button.title=r?.ok?'Publicado en yojohan':(r?.error||'No confirmado; revisá yojohan');}
   catch{button.textContent='!';button.title='No se pudo confirmar; revisá si la extensión está habilitada.';}
   finally{button.disabled=false;button.setAttribute('aria-label',button.title);}
  });group.append(button);
 }
}
let scheduled=false;new MutationObserver(()=>{if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;scan();});}}).observe(document.documentElement,{childList:true,subtree:true});scan();
