import {useEffect,useMemo,useRef,useState} from "react";
import FavoritesByYear,{type Favorites,type FavoriteYear} from "./FavoritesByYear";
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
export default function AccountFavorites({published,onPublished}:{published:PublicFavorites;onPublished:(value:Publication)=>void}){
 const account=useGoogleAccount();
 const [entries,setEntries]=useState<Entry[]|null>(null),[loadError,setLoadError]=useState(false),[retry,setRetry]=useState(0),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState(false);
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
 const value=useMemo(()=>{const fallback:Favorites={};for(const row of published)fallback[String(row.year)]={candidateIds:row.anime.map(a=>a.id),winnerId:row.winnerId};return {...fallback,...saved};},[published,saved]);
 const catalog=useMemo(()=>{const byId=new Map<number,Entry>();for(const row of published)for(const a of row.anime)byId.set(a.id,{node:{id:a.id,title:a.title,main_picture:{medium:a.posterUrl}}});const extra=account.snapshot?.projection.workspace.externalEntries;if(Array.isArray(extra))for(const e of extra)if(validId(e?.node?.id)&&typeof e.node.title==="string")byId.set(e.node.id,e);for(const e of entries??[])byId.set(e.node.id,e);return [...byId.values()];},[entries,published,account.snapshot]);
 async function change(next:Favorites){
  if(!account.snapshot||!account.verified||!saved||inFlight.current||blocked)return;
  const diff=Object.entries(next).filter(([year,v])=>JSON.stringify(v)!==JSON.stringify(value[year]));
  if(diff.length!==1)return;
  const [year,yearValue]=diff[0];inFlight.current=true;setBusy(true);setNotice("");
  try{const result=await account.workspace.edit("favoriteYear",{year:Number(year),value:yearValue,expectedRevision:account.snapshot.revision});if(!result.ok)throw Error("Conflict");if(alive.current)setNotice("Favoritos guardados en tu cuenta.");}
  catch{if(alive.current){setBlocked(true);setNotice("No se confirmó el guardado. Actualizá los favoritos antes de reintentar.");}}
  finally{inFlight.current=false;if(alive.current)setBusy(false);}
 }
 async function publish(){
  if(!account.snapshot||!account.verified||!saved||inFlight.current||blocked)return;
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
 <div className="public-filters"><button type="button" disabled={busy||blocked||!account.snapshot} onClick={()=>void publish()}>Publicar / actualizar favoritos</button>{blocked&&<button type="button" disabled={busy} onClick={()=>{if(inFlight.current)return;inFlight.current=true;setBusy(true);void account.workspace.refresh().then(()=>{setBlocked(false);setNotice("Favoritos actualizados.");}).catch(()=>setNotice("No se pudieron actualizar.")).finally(()=>{inFlight.current=false;if(alive.current)setBusy(false);});}}>Actualizar favoritos</button>}<small>Los cambios se guardan en tu cuenta; la página pública se actualiza al publicar.</small></div>
 {notice&&<p role="status">{notice}</p>}
 <fieldset disabled={busy||blocked||!account.verified||!account.snapshot} style={{border:0,padding:0,margin:0,minWidth:0}}><FavoritesByYear entries={catalog} value={value} onChange={next=>void change(next)}/></fieldset>
 </div>;
}
