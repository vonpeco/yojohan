// Cache only public anime metadata, never account identifiers, progress or notes.
const KEY="yojohan:challenge-anime-metadata:v1",LIMIT=500;
function clean(value){
 const out={};
 if(!value||typeof value!=="object"||Array.isArray(value))return out;
 for(const [key,v] of Object.entries(value).slice(-LIMIT)){
  if(!/^[1-9][0-9]*$/.test(key)||!Number.isSafeInteger(Number(key))||typeof v?.title!=="string"||!v.title.trim()||v.title.length>500)continue;
  try{const u=new URL(v.posterUrl);if(u.protocol!=="https:"||u.hostname!=="cdn.myanimelist.net"||u.username||u.password||u.port||!u.pathname.startsWith("/images/anime/")||u.search||u.hash)continue;
   out[key]={title:v.title,posterUrl:u.href};
  }catch{}
 }
 return out;
}
export function loadChallengeAnimeCache(storage){
 try{return clean(JSON.parse((storage??globalThis.localStorage).getItem(KEY)||"{}"));}catch{return {};}
}
export function storeChallengeAnimeCache(value,storage){
 try{(storage??globalThis.localStorage).setItem(KEY,JSON.stringify(clean(value)));}catch{/* Storage unavailable: the in-memory result still works. */}
}
