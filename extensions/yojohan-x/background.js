const origin='https://yojohan.net';
const allowedPaths=new Set(['/','/feed','/challenges','/schedule','/seasonal-planner','/stacks','/ask-peco','/statistics','/history','/favorites-by-year']);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function appTab(tab){
 try{const url=new URL(tab.url);return url.origin===origin&&allowedPaths.has(url.pathname.replace(/\/$/,'')||'/')&&!url.searchParams.has('backup-inventory')&&!url.searchParams.has('share-x')&&!/^#(?:share-x|android-share-x)=/.test(url.hash);}catch{return false;}
}
async function inspect(tabId){
 const [{result}]=await chrome.scripting.executeScript({target:{tabId},func:()=>{
  const bridge=document.querySelector('[data-yojohan-share-bridge="2"]');
  return bridge?{ready:bridge.dataset.shareReady==='true',pending:bridge.dataset.sharePending==='true',token:bridge.dataset.shareToken,state:bridge.dataset.shareState}:null;
 }});
 return result;
}
async function chooseTab(){
 // Do not reload or close a tab the owner was already using; retain its live session.
 const tabs=(await chrome.tabs.query({url:origin+'/*'})).filter(t=>t.status==='complete'&&appTab(t));
 tabs.sort((a,b)=>Number(b.active)-Number(a.active)||(b.lastAccessed??0)-(a.lastAccessed??0));
 for(const tab of tabs){
  try{const bridge=await inspect(tab.id);if(bridge?.ready&&!bridge.pending)return {tab,created:false};}catch{}
 }
 const tab=await chrome.tabs.create({url:origin+'/',active:false});
 return {tab,created:true};
}
async function share(id){
 const {tab,created}=await chooseTab();
 try{
  if(created){
   for(let i=0;i<100;i++){const t=await chrome.tabs.get(tab.id);if(t.status==='complete'&&appTab(t))break;if(i===99)throw Error('No se pudo abrir yojohan');await sleep(300);}
  }
  const token='desktop-'+crypto.randomUUID();
  const [{result:sent}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:async(id,token,reuse)=>{
   if(location.origin!=='https://yojohan.net')return false;
   const url=new URL(location.href);
   if(url.searchParams.has('share-x')||/^#(?:share-x|android-share-x)=/.test(url.hash))return false;
   if(reuse){
    const bridge=document.querySelector('[data-yojohan-share-bridge="2"]');
    if(!bridge||bridge.dataset.shareReady!=='true'||bridge.dataset.sharePending==='true')return false;
   }
   const cache=await caches.open('yojohan-share-v1');
   const payload=JSON.stringify({id,time:Date.now()});
   // Both the new root-key protocol and the legacy root navigation use this key.
   await cache.put(new URL('/receive-x/'+token,location.origin).href,new Response(payload));
   url.searchParams.set('share-x',token);
   if(reuse){
    history.replaceState(history.state,'',url.href);
    window.dispatchEvent(new PopStateEvent('popstate',{state:history.state}));
   }else{
    // Old bundles still handle the original query-based entry on a new tab.
    location.assign(url.href);
   }
   return true;
  },args:[id,token,!created]});
  if(!sent)throw Error('Ya hay otro envío pendiente o la sesión cambió.');
  for(let i=0;i<150;i++){
   await sleep(600);
   try{
    const status=await inspect(tab.id);
    if(status?.token===token){
     if(status.state==='success'){if(created)await chrome.tabs.remove(tab.id);return {ok:true};}
     if(status.state==='error')break;
    }else if(created&&!status){
     // Compatibilidad con un sitio todavía en su versión anterior.
     const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>Array.from(document.querySelectorAll('.feed-notice [role="status"]')).map(x=>x.textContent).join(' ')});
     if(/Publicado en el Feed|ya está en el Feed/.test(result)){await chrome.tabs.remove(tab.id);return {ok:true};}
     if(/Iniciá sesión|No se pudo confirmar|Si venció/.test(result))break;
    }
   }catch{}
  }
  await chrome.tabs.update(tab.id,{active:true});return {ok:false,error:'Revisá el estado en yojohan (el envío no fue confirmado)'};
 }catch(e){await chrome.tabs.update(tab.id,{active:true}).catch(()=>{});return {ok:false,error:String(e.message||e)};}
}
// Serialize clicks: don't replace a pending token with a different post.
let queue=Promise.resolve();
function enqueue(id){
 const job=queue.then(()=>share(id));queue=job.catch(()=>{});return job;
}
function xUrl(value){
 try{const url=new URL(value);return url.protocol==='https:'&&/^(?:(?:www|mobile)\.)?(?:x\.com|twitter\.com)$/i.test(url.hostname)?url:null;}catch{return null;}
}
function currentPostId(value){
 return xUrl(value)?.pathname.match(/^\/(?:[\w]+|i\/web)\/status\/([1-9]\d{0,19})(?:\/(?:photo|video)\/\d+)?\/?$/)?.[1]??null;
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
 if(!sender.url||!xUrl(sender.url)||msg?.type!=='share'||typeof msg.id!=='string'||!/^[1-9]\d{0,19}$/.test(msg.id))return;
 if(msg.route===true&&currentPostId(sender.url)!==msg.id)return;
 const job=enqueue(msg.id);
 job.then(respond,()=>respond({ok:false,error:'No confirmado'}));return true;
});

// Backup entry point: one click on the toolbar while the exact post is open.
chrome.action.onClicked.addListener(async tab=>{
 if(!Number.isInteger(tab.id))return;
 const id=currentPostId(tab.url);
 const update=async(text,title)=>{
  await chrome.action.setBadgeText({tabId:tab.id,text}).catch(()=>{});
  await chrome.action.setTitle({tabId:tab.id,title}).catch(()=>{});
 };
 if(!id){await update('!', 'Abrí un post individual de X y volvé a hacer clic');return;}
 await update('…','Compartiendo en yojohan');
 try{
  const result=await enqueue(id);
  await update(result.ok?'✓':'!',result.ok?'Publicado en yojohan':result.error||'No confirmado; revisá yojohan');
 }catch{await update('!','No se pudo confirmar; revisá yojohan');}
});
