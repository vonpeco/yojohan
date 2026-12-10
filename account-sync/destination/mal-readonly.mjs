// Public profile reads only. Never send account credentials or follow untrusted paging URLs.
const origin="https://mal-awc2027.madcapsoru.workers.dev";
export async function loadMalCatalog({fetcher=globalThis.fetch,signal}={}){
 const entries=[],seen=new Set();
 let offset=0;
 for(let page=0;page<100;page++){
  const url=origin+"/api/animelist?user=VonPeco&offset="+offset;
  const response=await fetcher(url,{method:"GET",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal});
  if(!response.ok)throw Error("MAL no disponible");
  const data=await response.json();
  if(!Array.isArray(data?.data)||data.data.length>1000)throw Error("Respuesta MAL inválida");
  for(const entry of data.data){
   const n=entry?.node;
   if(!Number.isSafeInteger(n?.id)||n.id<=0||typeof n.title!=="string"||!n.title.trim()||seen.has(n.id))throw Error("Entrada MAL inválida o repetida");
   seen.add(n.id);entries.push(entry);
  }
  if(!data.paging?.next)return entries;
  if(!data.data.length)throw Error("Paginación MAL incompleta");
  offset+=data.data.length;
 }
 throw Error("Límite de paginación MAL alcanzado");
}
