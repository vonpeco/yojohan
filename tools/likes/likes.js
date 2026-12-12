(async()=>{
 async function scan(){
  const path=location.pathname.toLowerCase().replace(/\/$/,'')
  const history=path==='/i/history/likes'
  if(!history&&!/^\/\w{1,15}\/likes$/.test(path))return 'Abrí Historial → Me gusta.'
  const profile=document.querySelector('a[data-testid="AppTabBar_Profile_Link"],nav a[aria-label="Profile"],nav a[aria-label="Perfil"]')
  const account=document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]')
  const handle=(profile?.pathname.match(/^\/(?!i\/?$)(\w{1,15})\/?$/i)?.[1]||
    account?.innerText.match(/(?:^|\s)@(\w{1,15})\b/)?.[1]||
    account?.querySelector('[data-testid^="UserAvatar-Container-"]')?.dataset.testid.slice('UserAvatar-Container-'.length))?.toLowerCase()
  if(!handle||! /^\w{1,15}$/.test(handle))return 'No detecté tu cuenta. Ampliá la ventana hasta ver tu @usuario a la izquierda.'
  if(!history&&path!=='/'+handle+'/likes')return 'Abrí tus propios Me gusta.'
  const root=document.querySelector('[data-testid="primaryColumn"]')||document.querySelector('main,[role="main"]')
  if(!root)return 'X todavía no muestra la columna principal.'
  const cards=root.querySelectorAll('article,[data-testid="tweet"],[role="article"]')
  const ids=new Set()
  for(const card of cards){
   if(card.querySelector('[data-testid="placementTracking"],[data-testid="promotedIndicator"]'))continue
   const liked=card.querySelector('[data-testid="unlike"],[aria-label*="Unlike" i],[aria-label*="Quitar Me gusta" i]')
   if(!liked&&(!history||card.querySelector('[data-testid="like"]')))continue
   const link=card.querySelector('time')?.closest('a[href*="/status/"]')||
     card.querySelector('a[href*="/status/"]')
   const id=link?.origin===location.origin&&link.pathname.match(/^\/(?:\w{1,15}|i\/web)\/status\/(\d{1,20})(?:\/|$)/)?.[1]
   if(id)ids.add(id)
  }
  if(!ids.size)return '@'+handle+' · '+cards.length+' tarjetas, 0 enlaces de likes. Desplazate hasta ver una fecha y un corazón rosa.'
  const data=await chrome.storage.local.get(null)
  if(data.handle&&data.handle!==handle)return 'Cuenta distinta. La extensión está vinculada a @'+data.handle+'.'
  const update={handle}
  for(const id of ids)if(!data[id])update[id]={at:Date.now()}
  if(Object.keys(update).length>1)await chrome.storage.local.set(update)
  return ids.size+' likes detectados en pantalla.'
 }
 clearInterval(globalThis.yojohanTimer)
 globalThis.yojohanTimer=setInterval(()=>scan().catch(()=>clearInterval(globalThis.yojohanTimer)),1500)
 return scan()
})()
