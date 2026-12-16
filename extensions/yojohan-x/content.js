const selector='article[data-testid="tweet"]';
function scan(){
 for(const article of document.querySelectorAll(selector)){
  const group=article.querySelector('[role="group"]');
  const link=article.querySelector('a[href*="/status/"] time')?.closest('a');
  const id=link?.getAttribute('href')?.match(/\/status\/([1-9]\d{0,19})(?:\/|$|\?)/)?.[1];
  if(!group||!id)continue;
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
   catch{button.textContent='!';button.title='No se pudo confirmar';}
   finally{button.disabled=false;}
  });group.append(button);
 }
}
let scheduled=false;new MutationObserver(()=>{if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;scan();});}}).observe(document.documentElement,{childList:true,subtree:true});scan();
