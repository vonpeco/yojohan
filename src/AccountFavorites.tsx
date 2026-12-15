import {useEffect,useMemo,useRef,useState} from "react";
import FavoritesByYear,{type Favorites,type FavoriteEntry} from "./FavoritesByYear";
import {useGoogleAccount,getVerifiedFeedSession} from "./GoogleAccount";
import {createAccountFeedBridge} from "./accountFeedBridge";
import type {Publication} from "./PublicPage";
type Entry={node:{id:number;title:string;media_type?:string;type?:string;start_date?:string;end_date?:string;start_season?:{year?:number};main_picture?:{medium?:string}};list_status?:{status?:string;score?:number}};
type PublicFavorites=NonNullable<Publication["favorites"]>;
const validId=(id:unknown):id is number=>typeof id==="number"&&Number.isSafeInteger(id)&&id>0;
function readFavorites(value:unknown):Favorites{
 const result:Favorites={};
 if(!value||typeof value!=="object"||Array.isArray(value))return result;
 for(const [year,item] of Object.entries(value)){
  if(!/^\d{4}$/.test(year)||Number(year)<1900||Number(year)>2200||!item||!Array.isArray(item.candidateIds)||!item.candidateIds.every(validId)||new Set(item.candidateIds).size!==item.candidateIds.length||!(item.winnerId===null||item.candidateIds.includes(item.winnerId)))throw Error("Favoritos guardados no compatibles.");
  result[year]={candidateIds:[...item.candidateIds],winnerId:item.winnerId};
 }
 return result;
}
function safeCover(value:unknown){if(typeof value!=="string")return undefined;try{const u=new URL(value);if(u.protocol==="https:"&&u.hostname==="cdn.myanimelist.net"&&!u.username&&!u.password)return u.href;}catch{}return undefined;}
async function fetchFavoriteAnime(id:number,signal?:AbortSignal):Promise<Entry>{
 const response=await fetch("https://mal-awc2027.madcapsoru.workers.dev/api/anime/"+id,{signal:signal??AbortSignal.timeout(15000)});
 if(!response.ok)throw Error(response.status===404?"No se encontró ese anime en MAL.":"No se pudo consultar MAL. Reintentá.");
 const data=await response.json();
 if(data?.id!==id||typeof data.title!=="string"||!data.title.trim())throw Error("MAL no devolvió una ficha válida.");
 const medium=safeCover(data.main_picture?.medium)||safeCover(data.main_picture?.large);
 const node:Entry["node"]={id,title:data.title};
 if(medium)node.main_picture={medium};
 if(typeof data.media_type==="string")node.media_type=data.media_type;
 if(typeof data.start_date==="string")node.start_date=data.start_date;
 if(typeof data.end_date==="string")node.end_date=data.end_date;
 if(Number.isInteger(data.start_season?.year))node.start_season={year:data.start_season.year};
 return {node};
}
export default function AccountFavorites({published,onPublished}:{published:PublicFavorites;onPublished:(value:Publication)=>void}){
 const account=useGoogleAccount();
 const [entries,setEntries]=useState<Entry[]|null>(null),[loadError,setLoadError]=useState(false),[retry,setRetry]=useState(0),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState(false);
 const [pending,setPending]=useState<Favorites>({});
 const [resolved,setResolved]=useState<Record<number,Entry>>({});
 const inFlight=useRef(false),alive=useRef(true),publishController=useRef<AbortController|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;publishController.current?.abort();};},[]);
 useEffect(()=>{const controller=new AbortController();setLoadError(false);async function load(){try{
  const all=new Map<number,Entry>();let offset=0;
  for(let page=0;page<100;page++){
   const response=await fetch("https://mal-awc2027.madcapsoru.workers.dev/api/animelist?user=VonPeco&offset="+offset,{signal:controller.signal});
   if(!response.ok)throw Error("MAL");const body=await response.json();if(!Array.isArray(body.data))throw Error("MAL");
   for(const e of body.data)if(validId(e?.node?.id)&&typeof e.node.title==="string")all.set(e.node.id,e);
   if(!body.paging?.next){if(!controller.signal.aborted)setEntries([...all.values()]);return;}
   if(!body.data.length)throw Error("MAL");offset+=body.data.length;
  }throw Error("MAL");
 }catch{if(!controller.signal.aborted)setLoadError(true);}}void load();return()=>controller.abort();},[retry]);
 const saved=useMemo(()=>{try{return readFavorites(account.snapshot?.projection.workspace.favorites);}catch{return null;}},[account.snapshot]);
 const persisted=useMemo(()=>{const fallback:Favorites={};for(const row of published)fallback[String(row.year)]={candidateIds:row.anime.map(a=>a.id),winnerId:row.winnerId};return {...fallback,...saved};},[published,saved]);
 const value={...persisted,...pending};
 const dirty=Object.keys(pending).length;
 useEffect(()=>{if(!dirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[dirty]);
 const catalog=useMemo(()=>{const byId=new Map<number,Entry>();for(const row of published)for(const a of row.anime)byId.set(a.id,{node:{id:a.id,title:a.title,main_picture:{medium:a.posterUrl}}});for(const e of Object.values(resolved))byId.set(e.node.id,e);const extra=account.snapshot?.projection.workspace.externalEntries;if(Array.isArray(extra))for(const e of extra)if(validId(e?.node?.id)&&typeof e.node.title==="string")byId.set(e.node.id,e);for(const e of entries??[])byId.set(e.node.id,e);return [...byId.values()];},[entries,published,account.snapshot,resolved]);
 async function lookupAnime(id:number):Promise<FavoriteEntry>{
  const known=catalog.find(e=>e.node.id===id&&e.node.title!=="MAL #"+id);
  if(known)return known;
  const entry=await fetchFavoriteAnime(id);
  if(alive.current)setResolved(old=>({...old,[id]:entry}));
  return entry;
 }
 // IDs are persisted in the encrypted year records. Hydrate external titles
 // again on reload without ever writing an entry to the user's MAL list.
 const missingIds=[...new Set(Object.values(persisted).flatMap(v=>v.candidateIds))].filter(id=>!catalog.some(e=>e.node.id===id&&e.node.title!=="MAL #"+id)).sort((a,b)=>a-b).join(",");
 useEffect(()=>{
  if(!account.snapshot||(!entries&&!loadError)||!missingIds)return;
  const controller=new AbortController();
  void(async()=>{
   for(const id of missingIds.split(",").map(Number)){
    if(controller.signal.aborted)return;
    try{
     const entry=await fetchFavoriteAnime(id,AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]));
     if(!controller.signal.aborted)setResolved(old=>({...old,[id]:entry}));
    }catch{/* Keep the persisted ID; the user can retry lookup manually. */}
   }
  })();
  return()=>controller.abort();
 },[!!account.snapshot,!!entries,loadError,missingIds]);
 function change(next:Favorites){
  if(!account.snapshot||!account.verified||!saved||inFlight.current)return;
  const staged:Favorites={};
  for(const [year,v] of Object.entries(next)){
   const before=persisted[year]??{candidateIds:[],winnerId:null};
   if(JSON.stringify(v)!==JSON.stringify(before))staged[year]=v;
  }
  setPending(staged);setNotice("");
 }
 async function save(){
  if(!account.snapshot||!account.verified||!saved||inFlight.current||blocked||!dirty)return;
  const edits=Object.entries(pending).map(([year,value])=>({year:Number(year),value}));
  inFlight.current=true;setBusy(true);setNotice("Guardando y verificando los favoritos en tu cuenta…");
  try{
   const result=await account.workspace.edit("favoriteYears",{edits,expectedRevision:account.snapshot.revision});
   if(!result.ok)throw Error("Conflict");
   if(alive.current){setPending({});setNotice("Favoritos guardados en tu cuenta.");}
  }catch{if(alive.current){setBlocked(true);setNotice("No se confirmó el guardado. Tus selecciones siguen aquí. Actualizá los favoritos y volvé a guardar.");}}
  finally{inFlight.current=false;if(alive.current)setBusy(false);}
 }
 async function publish(){
  if(!account.snapshot||!account.verified||!saved||inFlight.current||blocked||dirty)return;
  const controller=new AbortController();publishController.current=controller;inFlight.current=true;setBusy(true);setNotice("");
  try{
   const publicById=new Map(published.flatMap(r=>r.anime.map(a=>[a.id,a] as const))),byId=new Map(catalog.map(e=>[e.node.id,e.node]));
   const rows=Object.entries(value).filter(([,v])=>v.candidateIds.length).sort(([a],[b])=>Number(b)-Number(a)).map(([year,v])=>({year:Number(year),winnerId:v.winnerId,anime:v.candidateIds.map(id=>{const node=byId.get(id),prior=publicById.get(id);const posterUrl=safeCover(node?.main_picture?.medium)||safeCover(prior?.posterUrl);return {id,title:node?.title||prior?.title||"MAL #"+id,...(posterUrl?{posterUrl}:{})};})}));
   const session=await getVerifiedFeedSession();if(!session.draftEditsEnabled||controller.signal.aborted)throw Error("Unauthorized");
   const result=await createAccountFeedBridge(session.getAccessToken).publishFavorites(published,rows,controller.signal);if(!controller.signal.aborted&&alive.current){onPublished(result);setNotice("Favoritos publicados.");}
  }catch{if(!controller.signal.aborted&&alive.current)setNotice("No se confirmó la publicación. Actualizá la página antes de reintentar.");}
  finally{inFlight.current=false;if(alive.current)setBusy(false);}
 }
 if(saved===null)return <p role="alert">No se pudieron verificar los favoritos anteriores. No se guardarán cambios.</p>;
 return <div className="account-favorites">
 {loadError&&<p role="alert">No se pudo cargar la lista completa de MAL. Los favoritos guardados se conservan. <button type="button" onClick={()=>setRetry(n=>n+1)}>Reintentar MAL</button></p>}
 {!entries&&!loadError&&<p role="status">Cargando lista de MAL en modo solo lectura…</p>}
 <div className="favorites-save-bar"><div className="favorites-save-actions"><button type="button" className="favorites-save-primary" disabled={busy||blocked||!dirty} onClick={()=>void save()}>{busy?"Procesando…":dirty?"Guardar cambios ("+dirty+")":"Cambios guardados"}</button><button type="button" disabled={busy||!dirty} onClick={()=>{if(window.confirm("Descartar las selecciones que todavía no guardaste?")){setPending({});setNotice("");}}}>Descartar</button><button type="button" disabled={busy||blocked||dirty>0||!account.snapshot} onClick={()=>void publish()}>Publicar / actualizar favoritos</button>{blocked&&<button type="button" disabled={busy} onClick={()=>{if(inFlight.current)return;inFlight.current=true;setBusy(true);void account.workspace.refresh().then(()=>{setBlocked(false);setNotice("Favoritos actualizados.");}).catch(()=>setNotice("No se pudieron actualizar.")).finally(()=>{inFlight.current=false;if(alive.current)setBusy(false);});}}>Actualizar favoritos</button>}</div><small role="status">{notice|| (dirty?"Tenés selecciones sin guardar. Podés seguir eligiendo candidatas y ganadoras.":"Elegí tus favoritos y guardalos juntos. Publicar actualiza la página pública.")}</small></div>
 <fieldset disabled={busy||!account.verified||!account.snapshot} style={{border:0,padding:0,margin:0,minWidth:0}}><FavoritesByYear hideHeading entries={catalog} value={value} onChange={next=>void change(next)} lookupAnime={lookupAnime}/></fieldset>
 </div>;
}
