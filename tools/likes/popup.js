async function init(){
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
 const onX=tab.url?.startsWith('https://x.com/')
 let info=''
 if(onX){
   try{
    const [scan]=await chrome.scripting.executeScript({target:{tabId:tab.id},files:['likes.js']})
    info=scan?.result||'No se pudo leer la pestaña. Recargá X.'
   }catch{info='No pude leer X. Revisá el acceso de la extensión a x.com y recargá la pestaña.'}
 }
 const data=await chrome.storage.local.get(null)
 const ids=Object.keys(data).filter(id=>/^\d{1,20}$/.test(id)&&!data[id].done)
   .sort((a,b)=>data[a].at-data[b].at)
 const status=document.querySelector('#status')
 const button=document.querySelector('button')
 status.textContent=data.handle?'@'+data.handle+' · '+ids.length+' pendientes. '+(data.note||''):'Abrí x.com/i/history/likes. Esperá unos segundos y volvé a abrir esta ventana.'
 if(onX){
   status.textContent=info+' '+ids.length+' pendientes.'
   button.textContent='Volver a detectar'
   button.disabled=false
   button.onclick=()=>location.reload()
   return
 }
 if(!ids.length)return

 if(!tab.url?.startsWith('https://')||new URL(tab.url).hostname==='x.com')return
 button.textContent='Publicar todos en '+new URL(tab.url).hostname
 button.disabled=false
 button.onclick=async()=>{
   button.disabled=true
   status.textContent='Publicando… Podés cerrar este panel.'
   try{
    const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:publish,args:[ids]})
    status.textContent=result.result
   }catch{status.textContent='No se pudo acceder al Feed. Revisá la pestaña.'}
 }
}
init()

async function publish(ids){
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 const form=document.querySelector('.public-shell form.feed-composer-compact')
 const field=form?.querySelector('textarea[aria-label="Publicación"]')
 const send=form?.querySelector('button.feed-send')
 if(!field||!send||!document.querySelector('.feed-timeline'))return 'Abrí el Feed público de yojohan con permiso para publicar.'
 return navigator.locks.request('yojohan-x',{ifAvailable:true},async lock=>{
   if(!lock)return 'Ya hay una importación en curso.'
   const report=async note=>{await chrome.storage.local.set({note});return note}
   let count=0
   for(const id of ids){
     const url='https://x.com/i/web/status/'+id
     const exists=()=>document.querySelector('.feed-timeline a.feed-x-source[href="'+url+'"]')
     if((await chrome.storage.local.get(id))[id]?.done)continue
     if(!exists()){
       if(!form.isConnected||field.value||!send.disabled||send.textContent!=='Post'||field.disabled||
           form.querySelector('fieldset:disabled,.feed-anime,.feed-picker,.selected,[role="alert"]'))
         return report('Pausa. Abrí el Feed con el editor limpio y sin ediciones pendientes.')
       const visibility=form.querySelector('.feed-visibility')
       if(visibility?.title==='Privado'){visibility.click();await sleep(200)}
       if(visibility?.title!=='Público')return report('Seleccioná visibilidad pública.')
       Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,url)
       field.dispatchEvent(new Event('input',{bubbles:true}))
       await sleep(200)
       if(field.value!==url||send.disabled||send.textContent!=='Post'||visibility.title!=='Público'||!form.isConnected)
         return report('Revisá el editor antes de continuar.')
       send.click()
       for(let i=0;i<100&&!exists();i++)await sleep(300)
       if(!exists())return report('Sin confirmación. Verificá el último post antes de reintentar.')
       count++
     }
     await chrome.storage.local.set({[id]:{done:true},note:count+' publicados.'})
     await sleep(1500)
   }
   return report('Listo. '+count+' publicados. Se omitieron los repetidos.')
 })
}
