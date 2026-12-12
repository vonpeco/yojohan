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
 chrome.storage.onChanged.addListener(changes=>{
   if(changes.note)status.textContent=changes.note.newValue
 })
 const check=document.createElement('button')
 check.textContent='Comprobar Feed sin publicar'
 check.style.marginBottom='8px'
 button.before(check)
 check.onclick=async()=>{
   try{
     const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
       const feed=document.querySelector('.public-shell .feed-timeline')
       if(!feed)return null
       return Array.from(feed.querySelectorAll('a.feed-x-source'),a=>a.pathname.split('/').pop())
     }})
     if(!result.result){status.textContent='Abrí el Feed público de yojohan.';return}
     const found=ids.filter(id=>result.result.includes(id))
     status.textContent=found.length+' de '+ids.length+' pendientes ya visibles. '+(found.length?'Se omitirán si siguen visibles.':'Revisá también los borradores.')
   }catch{status.textContent='No pude comprobar el Feed.'}
 }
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
 async function addXTag(){
   const find=async selector=>{
     for(let i=0;i<30;i++){
       const element=form.querySelector(selector)
       if(element)return element
       await sleep(50)
     }
   }
   form.querySelector('.feed-more[aria-expanded="false"]')?.click()
   const toggle=await find('.feed-tag-editor > button')
   if(!toggle)return false
   if(toggle.getAttribute('aria-expanded')==='false')toggle.click()
   const input=await find('.feed-tag-input input')
   if(!input||input.value)return false
   if(!form.querySelector('[aria-label="Quitar etiqueta X"]')){
     Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'X')
     input.dispatchEvent(new Event('input',{bubbles:true}))
     const add=await find('.feed-tag-input button:enabled')
     add?.click()
   }
   return !!await find('[aria-label="Quitar etiqueta X"]')
 }
 const form=document.querySelector('.public-shell form.feed-composer-compact')
 const field=form?.querySelector('textarea[aria-label="Publicación"]')
 const send=form?.querySelector('button.feed-send')
 if(!field||!send||!document.querySelector('.feed-timeline'))return 'Abrí el Feed público de yojohan con permiso para publicar.'
 return navigator.locks.request('yojohan-x',{ifAvailable:true},async lock=>{
   if(!lock)return 'Ya hay una importación en curso.'
   const panel=document.getElementById('yojohan-import')||document.createElement('div')
   panel.id='yojohan-import'
   panel.setAttribute('role','status')
   panel.style.cssText='padding:12px;background:#282036;color:#eedfff;border-radius:10px;overflow-wrap:anywhere'
   form.before(panel)
   const report=async note=>{
     panel.textContent=note
     await chrome.storage.local.set({note})
     return note
   }
   let count=0,held=0
   for(const [index,id] of ids.entries()){
     const url='https://x.com/i/web/status/'+id
     const exists=()=>document.querySelector('.feed-timeline a.feed-x-source[href="'+url+'"]')
     if((await chrome.storage.local.get(id))[id]?.done)continue
     const progress=(index+1)+' de '+ids.length+' · '+id
     if(!exists()){
       if((await chrome.storage.local.get(id))[id]?.attempted){held++;continue}
       if(!form.isConnected||field.value||!send.disabled||send.textContent!=='Post'||field.disabled||
           form.querySelector('fieldset:disabled,.feed-anime,.feed-picker,.selected,[role="alert"]'))
         return report('Pausa. Abrí el Feed con el editor limpio y sin ediciones pendientes.')
       const visibility=form.querySelector('.feed-visibility')
       if(visibility?.title==='Privado'){visibility.click();await sleep(200)}
       if(visibility?.title!=='Público')return report('Seleccioná visibilidad pública.')
       if(!await addXTag()||field.value)return report('Pausa. Revisá la etiqueta #X y el editor antes de publicar.')
       Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,url)
       field.dispatchEvent(new Event('input',{bubbles:true}))
       await sleep(200)
       if(!form.querySelector('[aria-label="Quitar etiqueta X"]')||field.value!==url||send.disabled||send.textContent!=='Post'||visibility.title!=='Público'||!form.isConnected)
         return report('Revisá el editor antes de continuar.')
       await chrome.storage.local.set({[id]:{at:Date.now(),attempted:true}})
       send.click()
       let start=Date.now(),confirmed=false,last=-1
       while(true){
         if(!confirmed&&exists()){
           confirmed=true
           start=Date.now()
           last=-1
           await chrome.storage.local.set({[id]:{done:true}})
         }
         const seconds=Math.floor((Date.now()-start)/1000)
         const error=form.querySelector('[role="alert"]')?.textContent
         if(error)return report(progress+' · Pausa. '+error)
         if(confirmed&&form.isConnected&&!field.value&&send.textContent==='Post'&&!form.querySelector('fieldset:disabled'))break
         if(seconds>=240||!form.isConnected){
           return report(progress+(confirmed?' · Publicado. Cuando el editor esté libre, pulsá Publicar todos para seguir con los pendientes.':' · Sin confirmación. Revisá Feed y borradores antes de continuar.'))
         }
         if(seconds!==last){
           await report(progress+' · '+(confirmed?'Publicado. Esperando que el editor quede libre':'Esperando confirmación')+' · '+seconds+' s')
           last=seconds
         }
         await sleep(500)
       }
       count++
     }
     await chrome.storage.local.set({[id]:{done:true},note:count+' publicados.'})
     await sleep(1500)
   }
   if(held)return report(count+' publicados. '+held+' sin confirmar. Revisá Feed y borradores. No se reenvió ningún enlace dudoso.')
   return report('Listo. '+count+' publicados. Se omitieron los repetidos.')
 })
}
