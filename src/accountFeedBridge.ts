import type {FeedPost} from "./AnimeFeed";
import type {CloudImage} from "./feedMedia";

export type AccountMedia={upload:(file:File,signal:AbortSignal)=>Promise<CloudImage>;read:(image:CloudImage,signal:AbortSignal)=>Promise<Blob>};
const endpoint="https://vonpeco-challenges-sync.madcapsoru.workers.dev/api/account-publication";
function canonical(value:unknown):unknown{if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,canonical(item)]));return value;}
export function publicFeedPost(draft:FeedPost):FeedPost{
 const id=draft.id.replace(/^private-feed:/,"");
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id))throw Error("Identificador de borrador inválido.");
 return JSON.parse(JSON.stringify(canonical({...draft,id,createdAt:new Date(draft.createdAt).toISOString(),visibility:"public",draft:false,pinned:false})));
}
export function createAccountFeedBridge(getToken:()=>Promise<string>){
 async function request(payload:object,signal?:AbortSignal){
  const token=await getToken();
  if(signal?.aborted)throw Error("Operación cancelada.");
  const res=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload),credentials:"omit",cache:"no-store",redirect:"error",signal});
  if(!res.ok)throw Error("El Worker no confirmó la operación ("+res.status+").");
  return res;
 }
 return {
  async manageFeed(expected:FeedPost,operation:"edit"|"pin"|"unpin"|"delete",text:string|undefined,signal:AbortSignal){
   const b=await (await request({action:"feedManage",operation,expected,...(operation==="edit"?{text}:{})},signal)).json();
   if(b.ok!==true||!Array.isArray(b.publication?.feedPosts)||!Array.isArray(b.publication?.challenges))throw Error("Operación no confirmada.");
   const saved=b.publication.feedPosts.find((p:FeedPost)=>p.id===expected.id);
   if(operation==="delete"?!!saved:!saved||(operation==="edit"?saved.text!==text:saved.pinned!==(operation==="pin")))throw Error("Cambio no confirmado.");
   return b.publication;
  },
  async readStack(id:string,signal?:AbortSignal){
   const b=await (await request({action:"stackRead",id},signal)).json();
   if(b.ok!==true||!(b.stack===null||b.stack?.id===id))throw Error("Stack público no confirmado.");
   return b.stack;
  },
  async publishStack(id:string,expected:unknown,value:unknown,signal?:AbortSignal){
   const b=await (await request({action:"stackPublish",id,expected,value},signal)).json();
   if(b.ok!==true||JSON.stringify(canonical(b.stack))!==JSON.stringify(canonical(value)))throw Error("Publicación no confirmada.");
  },
  async analyzeChallenge(source:string,signal:AbortSignal){
   const b=await (await request({action:"challengeAnalyze",source},signal)).json();
   if(b.ok!==true||!b.blueprint||b.blueprint.rules!==source)throw Error("Análisis no confirmado.");
   return b.blueprint as unknown;
  },
  async createChallenge(value:{id:string;name:string;categories:unknown[]},signal?:AbortSignal){
   const b=await (await request({action:"challengeCreate",value},signal)).json();
   if(b.ok!==true||!Array.isArray(b.publication?.challenges)||!b.publication.challenges.some((c:{id:string})=>c.id===value.id&&JSON.stringify(canonical(c))===JSON.stringify(canonical(value))))throw Error("Publicación no confirmada.");
   return b.publication;
  },
  async publishSeasonal(expected:unknown,value:unknown,signal?:AbortSignal){
   const b=await (await request({action:"seasonalPublish",expected,value},signal)).json();
   if(b.ok!==true||!Array.isArray(b.publication?.challenges)||JSON.stringify(canonical(b.publication.seasonalPlanner))!==JSON.stringify(canonical(value)))throw Error("Selección pública no confirmada.");
   return b.publication;
  },
  async publishFavorites(expected:unknown[],value:unknown[],signal?:AbortSignal){
   const b=await (await request({action:"favoritesPublish",expected,value},signal)).json();
   if(b.ok!==true||!Array.isArray(b.publication?.favorites)||JSON.stringify(canonical(b.publication.favorites))!==JSON.stringify(canonical(value)))throw Error("Favoritos no confirmados.");
   return b.publication;
  },
  async reorderChallenges(expected:string[],ids:string[],signal?:AbortSignal){
   const b=await (await request({action:"challengeReorder",expected,ids},signal)).json();
   if(b.ok!==true||!Array.isArray(b.publication?.challenges)||JSON.stringify(b.publication.challenges.map((c:{id:string})=>c.id))!==JSON.stringify(ids))throw Error("Orden público no confirmado.");
   return b.publication;
  },
  async unpublishChallenge(expected:{id:string},signal?:AbortSignal){
   const b=await (await request({action:"challengeUnpublish",expected},signal)).json();
   if(b.ok!==true||!Array.isArray(b.publication?.challenges)||b.publication.challenges.some((c:{id:string})=>c.id===expected.id))throw Error("Retiro no confirmado.");
   return b.publication;
  },
  async publishChallenge(expected:unknown,patch:{id:string;name:string;categories:unknown[]},signal?:AbortSignal){
   const b=await (await request({action:"challengePublish",expected,patch},signal)).json();
   if(b.ok!==true||!Array.isArray(b.publication?.challenges))throw Error("Publicación no confirmada.");
   const saved=b.publication.challenges.find((c:{id:string})=>c.id===patch.id);
   if(!saved||saved.name!==patch.name)throw Error("Challenge no confirmado.");
   return b.publication;
  },
  async ask(action:string,data:Record<string,unknown>,signal?:AbortSignal){
   const map={inbox:"askInbox",settings:"askSettings",moderate:"askModerate",delete:"askDelete"} as const;
   if(!Object.hasOwn(map,action))throw Error("Acción no válida.");
   const payload=action==="inbox"?{action:map.inbox}:action==="settings"?{action:map.settings,accepting:data.accepting}:action==="delete"?{action:map.delete,id:data.id,expectedStatus:data.expectedStatus}:{action:map.moderate,id:data.id,status:data.status,expectedStatus:data.expectedStatus,...(data.status==="answered"?{answer:data.answer}:{})};
   const result=await (await request(payload,signal)).json();
   if(result.ok!==true)throw Error("Operación no confirmada.");
   if(action==="delete"&&(result.deleted!==true||result.id!==data.id))throw Error("Eliminación no confirmada.");
   if(action==="inbox"&&(!Array.isArray(result.questions)||typeof result.accepting!=="boolean"))throw Error("Bandeja no disponible.");
   return result;
  },
  async check(signal?:AbortSignal){const b=await (await request({action:"check"},signal)).json();return {feed:b.ok===true&&b.feed===true,media:b.ok===true&&b.feed===true&&b.media===true};},
  async publish(post:FeedPost,signal?:AbortSignal){const b=await (await request({action:"publish",post},signal)).json();if(b.ok!==true||!Array.isArray(b.publication?.challenges)||!Array.isArray(b.publication?.feedPosts)||!b.publication.feedPosts.some((p:FeedPost)=>p.id===post.id&&JSON.stringify(canonical(p))===JSON.stringify(canonical(post))))throw Error("Publicación no confirmada.");return b.publication;},
  async upload(file:File,signal:AbortSignal):Promise<CloudImage>{
   if(file.size>5*1024*1024)throw Error("La imagen supera los 5 MiB.");
   const data=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(",")[1]);r.onerror=()=>reject(Error("No se pudo leer el archivo."));r.readAsDataURL(file);});
   const b=await (await request({action:"upload",data,nonce:crypto.randomUUID().replaceAll("-","")},signal)).json();
   if(b.kind!=="cloudinary"||!/^feed\/[a-f0-9]{32}\/[a-f0-9-]{36}$/.test(b.mediaId)||!["jpg","png","gif","webp"].includes(b.format))throw Error("Imagen no confirmada.");
   return {kind:b.kind,mediaId:b.mediaId,format:b.format};
  },
  async read(image:CloudImage,signal:AbortSignal){return (await request({action:"read",data:image},signal)).blob();}
 };
}
