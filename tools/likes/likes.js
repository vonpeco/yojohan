// Only collect IDs from the signed-in profile's Likes tab.
function scan(){
 const path=location.pathname.toLowerCase().replace(/\/$/,'')
 if(path!=='/i/history/likes'&&!/^\/\w{1,15}\/likes$/.test(path))return
 const own=document.querySelector('a[data-testid="AppTabBar_Profile_Link"],nav a[aria-label="Profile"],nav a[aria-label="Perfil"]')
 const handle=own?.pathname.match(/^\/(\w{1,15})\/?$/)?.[1].toLowerCase()
 if(!handle||handle==='i'||(path!=='/i/history/likes'&&path!=='/'+handle+'/likes'))return
 const ids=[]
 for(const article of document.querySelectorAll('main article[data-testid="tweet"]')){
   if(!article.querySelector('[data-testid="unlike"]'))continue
   const link=article.querySelector('time')?.closest('a')
   const id=link?.origin===location.origin&&link.pathname.match(/^\/[\w]{1,15}\/status\/(\d{1,20})$/)?.[1]
   if(id)ids.push(id)
 }
 if(!ids.length)return
 chrome.storage.local.get(null).then(data=>{
   if(data.handle&&data.handle!==handle)return
   const update={handle}
   for(const id of ids)if(!data[id])update[id]={at:Date.now()}
   if(Object.keys(update).length>1)chrome.storage.local.set(update)
 })
}
setInterval(scan,1500)
scan()
