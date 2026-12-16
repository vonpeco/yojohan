const origin='https://yojohan.net';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function share(id){
 const tab=await chrome.tabs.create({url:origin+'/',active:false});
 try{
  for(let i=0;i<100;i++){const t=await chrome.tabs.get(tab.id);if(t.status==='complete'&&t.url?.startsWith(origin+'/'))break;if(i===99)throw Error('No se pudo abrir yojohan');await sleep(300);}
  const token='desktop-'+crypto.randomUUID();
  await chrome.scripting.executeScript({target:{tabId:tab.id},func:async(id,token)=>{
   const cache=await caches.open('yojohan-share-v1');
   await cache.put(new URL('receive-x/'+token,location.href).href,new Response(JSON.stringify({id,time:Date.now()})));
   const url=new URL(location.href);url.searchParams.set('share-x',token);location.assign(url.href);
  },args:[id,token]});
  for(let i=0;i<100;i++){
   await sleep(600);
   try{
    const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>Array.from(document.querySelectorAll('.feed-notice [role="status"]')).map(x=>x.textContent).join(' ')});
    if(/Publicado en el Feed|ya está en el Feed/.test(result)){await chrome.tabs.remove(tab.id);return {ok:true};}
    if(/Iniciá sesión|No se pudo confirmar|Si venció/.test(result))break;
   }catch{}
  }
  await chrome.tabs.update(tab.id,{active:true});return {ok:false,error:'Revisá el estado en yojohan'};
 }catch(e){await chrome.tabs.update(tab.id,{active:true}).catch(()=>{});return {ok:false,error:String(e.message||e)};}
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
 if(!sender.url||!/^https:\/\/(x\.com|twitter\.com)\//.test(sender.url)||msg?.type!=='share'||typeof msg.id!=='string'||!/^[1-9]\d{0,19}$/.test(msg.id))return;
 share(msg.id).then(respond,()=>respond({ok:false,error:'No confirmado'}));return true;
});
