import {useState,useRef,useEffect} from "react";
import { Layers } from "lucide-react";
import "./stacks.css";
import {parseSyncCode,hashWorkspaceSnapshot,deriveWorkspaceAuthKey,signWorkspaceUpdate} from "./cloudSync.js";
import {syncStacks,stacksCredentials} from "./stacksSync.js";
import {getVerifiedFeedSession} from "./GoogleAccount";
import {createAccountFeedBridge} from "./accountFeedBridge";
type Item={id:number;title:string;image:string;note:string;format?:string;year?:number;completed?:boolean};
type Stack={id:string;title:string;description:string;items:Item[];cover?:number;published?:boolean};
const KEY="yojohan:stacks:local:v1";
const MAX_BATCH=100;
function parseLinks(raw:string){
 const matches=Array.from(raw.matchAll(/https?:\/\/(?:www\.)?myanimelist\.net\/anime\/(\d+)(?=[/?#\s)\]<>,"';]|$)/gi),m=>Number(m[1])).filter(id=>Number.isSafeInteger(id)&&id>0);
 return {ids:[...new Set(matches)],repeated:matches.length-new Set(matches).size};
}
type State={selections:Record<string,Stack>;baseline:Record<string,Stack>;version:number};
function decode(value:unknown):Record<string,Stack>{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Datos de Stacks inválidos.");
 const out:Record<string,Stack>=Object.create(null);
 for(const [id,v] of Object.entries(value)){
  if(!/^[a-f0-9-]{36}$/.test(id)||!v||v.id!==id||typeof v.title!=="string"||typeof v.description!=="string"||!Array.isArray(v.items)||v.items.some((x:Item)=>!x||!Number.isSafeInteger(x.id)||x.id<=0||typeof x.title!=="string"||typeof x.image!=="string"||typeof x.note!=="string")||new Set(v.items.map((x:Item)=>x.id)).size!==v.items.length)throw Error("Stack inválido. No se reemplazaron los datos.");
  out[id]=v;
 }
 return out;
}
function read(key:string):State{
 const raw=JSON.parse(localStorage.getItem(key)||"null");
 if(raw===null)return {selections:{},baseline:{},version:0};
 if(Array.isArray(raw))return {selections:decode(Object.fromEntries(raw.map(s=>[s.id,s]))),baseline:{},version:0};
 if(!Number.isSafeInteger(raw.version)||raw.version<0)throw Error("Versión local inválida.");
 return {selections:decode(raw.selections),baseline:decode(raw.baseline),version:raw.version};
}
async function publicSlug(slug:string){return "stacks-"+(await hashWorkspaceSnapshot("yojohan:stacks:publication:v1:"+slug)).slice(0,32)}
function publicCopy(s:Stack,completed:number[]):Stack{return {id:s.id,title:s.title,description:s.description,cover:s.cover,items:s.items.map(({id,title,image,note,format,year})=>({id,title,image:/^https:\/\//.test(image)?image:"",note,format,year,completed:completed.includes(id)}))}}
export type StackAccountStorage={stacks:unknown;save:(id:string,value:Stack|null)=>Promise<void>;refresh:()=>Promise<void>};
function AccountText({value,label,multiline=false,onSave}:{value:string;label:string;multiline?:boolean;onSave:(value:string)=>void}){
 const [draft,setDraft]=useState(value);
 useEffect(()=>setDraft(value),[value]);
 return <>{multiline?<textarea aria-label={label} value={draft} onChange={e=>setDraft(e.target.value)}/>:<input aria-label={label} value={draft} onChange={e=>setDraft(e.target.value)}/>}<button type="button" disabled={draft===value||(!multiline&&!draft.trim())} onClick={()=>onSave(multiline?draft:draft.trim())}>Guardar</button></>;
}
function StackItemFace({item,completed,publicView=false}:{item:Item;completed:boolean;publicView?:boolean}){
 const image=item.image&&(!publicView||/^https:\/\//.test(item.image));
 return <div className="stack-item-face"><div className="stack-item-cover">{image?<img src={item.image} alt="" loading="lazy"/>:<span className="stack-item-no-cover" aria-hidden="true"/>}{completed&&<strong className="stack-item-completed" title="Completed"><span aria-hidden="true">✓</span><span className="stack-item-completed-label"> Completed</span></strong>}</div><a className="stack-item-title" href={"https://myanimelist.net/anime/"+item.id} target="_blank" rel="noreferrer" title={item.title}>{item.title}</a><small className="stack-item-meta">{[item.format,item.year].filter(Boolean).join(" · ")}</small></div>;
}
export default function Stacks({editable=false,catalog=[],completed=[],syncCode="",api="",slug="vonpeco-challenges",accountStorage}:{editable?:boolean;catalog?:Item[];completed?:number[];syncCode?:string;api?:string;slug?:string;accountStorage?:StackAccountStorage}){
 const accountMode=!!accountStorage;
 let accountLists:Stack[]|null=null;
 if(accountStorage){try{if(!Array.isArray(accountStorage.stacks))throw Error();const rows=accountStorage.stacks as Stack[];if(new Set(rows.map(x=>x.id)).size!==rows.length)throw Error();accountLists=Object.values(decode(Object.fromEntries(rows.map(x=>[x.id,x]))));}catch{/* Never replace unreadable account data. */}}
 const [accountBlocked,setAccountBlocked]=useState(false);
 const key=KEY+(parseSyncCode(syncCode)?":"+parseSyncCode(syncCode)!.id:"");
 const [localLists,setLists]=useState<Stack[]>(()=>{try{return editable&&!accountMode?Object.values(read(key).selections):[]}catch{return []}}),[selected,setSelected]=useState(()=>editable?"":new URLSearchParams(window.location.search).get("stack")||""),[query,setQuery]=useState(""),[results,setResults]=useState<Item[]>([]),[status,setStatus]=useState(""),[busy,setBusy]=useState(false),[syncBusy,setSyncBusy]=useState(false),[conflict,setConflict]=useState(false);
 const lists=accountMode?(accountLists??[]):localLists;
 const syncing=useRef(false),dragged=useRef<number|null>(null);
 const [importOpen,setImportOpen]=useState(false),[importText,setImportText]=useState(""),[importing,setImporting]=useState(false),[progress,setProgress]=useState(0);
 const importController=useRef<AbortController|null>(null);
 const publicationController=useRef<AbortController|null>(null);
 useEffect(()=>()=>publicationController.current?.abort(),[accountMode,slug]);
 useEffect(()=>()=>{importController.current?.abort()},[key]);
 useEffect(()=>{if(editable||accountMode||!api)return;const ac=new AbortController();setBusy(true);void (async()=>{try{const r=await fetch(api+"/api/publication?slug="+await publicSlug(slug),{signal:ac.signal,cache:"no-store"});if(r.status===404){setLists([]);return}if(!r.ok)throw Error("No se pudieron cargar los Stacks.");const body=await r.json();if(!Array.isArray(body.publication?.stacks))throw Error("Publicación de Stacks inválida.");const data=Object.values(decode(Object.fromEntries(body.publication.stacks.map((x:Stack)=>[x.id,x]))));if(!ac.signal.aborted)setLists(data)}catch(e){if(!ac.signal.aborted)setStatus(e instanceof Error?e.message:"No se pudieron cargar los Stacks.")}finally{if(!ac.signal.aborted)setBusy(false)}})();return()=>ac.abort()},[api,slug,editable,accountMode]);
 function open(id:string){setSelected(id);if(!editable){const u=new URL(window.location.href);if(id)u.searchParams.set("stack",id);else u.searchParams.delete("stack");u.searchParams.set("stacks","1");window.history.replaceState(null,"",u)}}
 async function publish(){if(accountMode||importController.current||syncing.current||!parseSyncCode(syncCode)||!api||!slug)return;syncing.current=true;setSyncBusy(true);setConflict(false);try{const raw=localStorage.getItem(key),local=read(key),result=await syncStacks({api,code:syncCode,local,decode});if(result.conflicts.length){setConflict(true);throw Error("Resolvé los conflictos antes de publicar.")}if(raw!==localStorage.getItem(key))throw Error("Los datos locales cambiaron. Reintentá.");const next={selections:result.selections,baseline:result.selections,version:result.version};localStorage.setItem(key,JSON.stringify(next));setLists(Object.values(next.selections));const creds=await stacksCredentials(syncCode),target=await publicSlug(slug),updatedAt=new Date().toISOString(),publication={title:"Stacks",updatedAt,challenges:[],stacks:Object.values(next.selections).filter(s=>s.published===true).map(s=>publicCopy(s,completed))};const serialized=JSON.stringify(publication);if(serialized.length>500000)throw Error("La publicación supera el tamaño permitido.");const auth=await signWorkspaceUpdate(await deriveWorkspaceAuthKey(creds.secret),0,{updatedAt,iv:target,ciphertext:serialized});const r=await fetch(api+"/api/publication?id="+encodeURIComponent(creds.id),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({slug:target,updatedAt,publication,auth})});if(!r.ok)throw Error("No se pudo publicar. Tus Stacks privados se conservaron.");const body=await r.json();if(body.ok!==true||body.slug!==target)throw Error("No se pudo confirmar la publicación.");setStatus("Stacks publicados correctamente.")}catch(e){setStatus(e instanceof Error?e.message:"No se pudo publicar.")}finally{syncing.current=false;setSyncBusy(false)}}
 async function sync(prefer?:"local"|"remote"){
  if(accountMode||importController.current||syncing.current||!syncCode||!api)return;
  syncing.current=true;setSyncBusy(true);setConflict(false);
  try{
   const raw=localStorage.getItem(key),local=read(key);
   const result=await syncStacks({api,code:syncCode,local,decode,prefer});
   if(result.conflicts.length){setConflict(true);setStatus("Hay conflictos en "+result.conflicts.length+" Stack(s). Elegí qué versión conservar solo para esos Stacks.");return}
   if(raw!==localStorage.getItem(key))throw Error("Los datos locales cambiaron. Reintentá la sincronización.");
   localStorage.setItem(key,JSON.stringify({selections:result.selections,baseline:result.selections,version:result.version}));
   setLists(Object.values(result.selections));setStatus("Stacks sincronizados y cifrados · versión "+result.version);
  }catch(e){setStatus(e instanceof Error?e.message:"No se pudo sincronizar. Se conservaron los datos locales.")}
  finally{syncing.current=false;setSyncBusy(false)}
 }
 const stack=lists.find(s=>s.id===selected);
 async function publishAccountStack(target:Stack,makePublic:boolean){
  if(!accountStorage||!accountLists||accountBlocked||syncing.current||importController.current||slug!=="vonpeco-challenges")return;
  if(!window.confirm(makePublic?"Publicar esta lista con sus notas y progreso?":"Retirar esta lista de la página pública?"))return;
  syncing.current=true;setSyncBusy(true);setStatus("");
  const controller=new AbortController();publicationController.current=controller;
  let privateSaved=false;
  try{
   const session=await getVerifiedFeedSession();
   if(controller.signal.aborted||!session.draftEditsEnabled)throw Error("Sesión no autorizada.");
   const bridge=createAccountFeedBridge(session.getAccessToken);
   const expected=await bridge.readStack(target.id,controller.signal);
   if(controller.signal.aborted)return;
   // Save only the visibility of this one list; never send the private workspace.
   const value={...target,published:makePublic};
   if(makePublic){
    await accountStorage.save(target.id,JSON.parse(JSON.stringify(value)));
    privateSaved=true;
    if(controller.signal.aborted)return;
    await bridge.publishStack(target.id,expected,JSON.parse(JSON.stringify(publicCopy(value,completed))),controller.signal);
   }else{
    await bridge.publishStack(target.id,expected,null,controller.signal);
    if(controller.signal.aborted)return;
    await accountStorage.save(target.id,JSON.parse(JSON.stringify(value)));
    privateSaved=true;
   }
   if(!controller.signal.aborted)setStatus(makePublic?"Stack publicado correctamente.":"Stack retirado de la página pública.");
  }catch(e){if(!controller.signal.aborted){setAccountBlocked(true);setStatus((privateSaved?"Guardado en tu cuenta, pero la publicación no se confirmó. ":"No se confirmó la operación. ")+"Actualizá los Stacks y comprobá la copia pública antes de reintentar. "+(e instanceof Error?e.message:""));}}
  finally{if(publicationController.current===controller){publicationController.current=null;syncing.current=false;setSyncBusy(false);}}
 }
 async function saveAccount(id:string,value:Stack|null){
  if(!accountStorage||!accountLists||accountBlocked||syncing.current)return false;
  syncing.current=true;setSyncBusy(true);setStatus("");
  try{
   if(value?.cover!==undefined&&!value.items.some(x=>x.id===value!.cover)){value={...value};delete value.cover;}
   await accountStorage.save(id,value===null?null:JSON.parse(JSON.stringify(value)));
   setStatus("Guardado en tu cuenta.");return true;
  }catch{setAccountBlocked(true);setStatus("No se confirmó el guardado. Actualizá los Stacks antes de reintentar.");return false;}
  finally{syncing.current=false;setSyncBusy(false);}
 }
 function save(next:Stack[]){if(accountMode){
  if(!accountLists||importController.current||syncing.current||accountBlocked)return;
  const changed=next.filter(s=>JSON.stringify(s)!==JSON.stringify(lists.find(p=>p.id===s.id)));
  const removed=lists.filter(s=>!next.some(p=>p.id===s.id));
  if(changed.length+removed.length!==1)return;
  void saveAccount(changed[0]?.id??removed[0].id,changed[0]??null);return;
 }try{if(importController.current||syncing.current)return;const previous=read(key);localStorage.setItem(key,JSON.stringify({...previous,selections:decode(Object.fromEntries(next.map(s=>[s.id,s])))}));setLists(next);setStatus("")}catch{setStatus("No se pudo guardar. Los datos anteriores se conservan.")}}
 function update(patch:Partial<Stack>){if(stack)save(lists.map(s=>s.id===selected?{...s,...patch}:s))}
 async function search(){setBusy(true);setStatus("");setResults([]);try{const match=query.trim().match(/^https:\/\/(?:www\.)?myanimelist\.net\/anime\/(\d+)(?:\/|$)/);if(!match){const found=catalog.filter(x=>x.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).slice(0,30);setResults(found);if(!found.length)setStatus("No hay coincidencias en tu lista MAL. Podés pegar un enlace de MAL.");return}const url="https://jikan.lucashdo.com/v1/anime/"+match[1];const r=await fetch(url);if(!r.ok)throw Error();const {data}=await r.json();if(!data||!Number.isSafeInteger(data.malId)||typeof data.title!=="string")throw Error();setResults([{id:data.malId,title:data.title,image:typeof data.imageUrl==="string"?data.imageUrl:"",note:"",format:data.type,year:data.aired?.from?Number(String(data.aired.from).slice(0,4)):undefined}])}catch{setStatus("No se pudo consultar el anime. Reintentá.")}finally{setBusy(false)}}
 const preview=parseLinks(importText);
 const existingPreview=new Set(stack?.items.map(x=>x.id)??[]);
 const newCount=preview.ids.filter(id=>!existingPreview.has(id)).length;
 const duplicateCount=preview.repeated+preview.ids.length-newCount;
 function closeImport(){setImportOpen(false);setImportText("");setProgress(0)}
 async function importLinks(){
  if(!stack||busy||syncing.current||importController.current||!preview.ids.length||preview.ids.length>MAX_BATCH)return;
  const controller=new AbortController();importController.current=controller;setImporting(true);setProgress(0);setStatus("");
  try{
   const before=accountMode?null:localStorage.getItem(key),previous=accountMode?null:read(key),target=accountMode?stack:previous!.selections[stack.id];
   if(!target)throw Error("El Stack ya no existe. Volvé a abrirlo.");
   const existing=new Set(target.items.map(x=>x.id)),added:Item[]=[],failed:number[]=[];
   for(const id of preview.ids){
    if(controller.signal.aborted)return;
    if(!existing.has(id)){
     try{
      const cached=catalog.find(x=>x.id===id);
      if(cached)added.push({...cached,note:""});
      else{
       const r=await fetch("https://jikan.lucashdo.com/v1/anime/"+id,{signal:controller.signal});
       if(!r.ok)throw Error();
       const {data}=await r.json();if(data?.malId!==id||typeof data.title!=="string")throw Error();
       const year=Number(String(data.aired?.from??"").slice(0,4));
       added.push({id,title:data.title,image:typeof data.imageUrl==="string"?data.imageUrl:"",note:"",format:typeof data.type==="string"?data.type:undefined,year:year>0?year:undefined});
      }
     }catch{if(controller.signal.aborted)return;failed.push(id)}
    }
    setProgress(n=>n+1);
   }
   if(controller.signal.aborted)return;
   if((!accountMode&&before!==localStorage.getItem(key))||syncing.current)throw Error("Los datos cambiaron durante la importación. Reintentá.");
   if(added.length){
    if(accountMode){if(!await saveAccount(target.id,{...target,items:[...target.items,...added]}))throw Error("No se confirmó la importación. Actualizá los Stacks.");}
    else{const selections=decode({...previous!.selections,[target.id]:{...target,items:[...target.items,...added]}});
    localStorage.setItem(key,JSON.stringify({...previous,selections}));setLists(Object.values(selections));}
   }
   setStatus("Importados: "+added.length+" · Duplicados: "+(preview.repeated+preview.ids.filter(id=>existing.has(id)).length)+(failed.length?" · No importados (MAL ID): "+failed.join(", "):""));
   if(failed.length){setImportText(failed.map(id=>"https://myanimelist.net/anime/"+id).join("\n"));setProgress(0)}else closeImport();
  }catch(e){if(!controller.signal.aborted)setStatus(e instanceof Error?e.message:"No se pudo guardar la importación.")}
  finally{if(importController.current===controller){importController.current=null;if(!controller.signal.aborted)setImporting(false)}}
 }
 function move(i:number,d:number){if(!stack||i+d<0||i+d>=stack.items.length)return;const items=[...stack.items];const [item]=items.splice(i,1);items.splice(i+d,0,item);update({items})}
 return <section className="stacks-panel"><header className="public-section-heading"><h2>Stacks</h2><Layers size={22} aria-hidden="true"/></header>{accountMode&&<div className="stacks-actions"><button type="button" disabled={syncBusy||importing} onClick={()=>{if(!accountStorage||syncing.current)return;syncing.current=true;setSyncBusy(true);void accountStorage.refresh().then(()=>{setAccountBlocked(false);setStatus("Stacks actualizados.");}).catch(()=>setStatus("No se pudieron actualizar los Stacks.")).finally(()=>{syncing.current=false;setSyncBusy(false)})}}>Actualizar Stacks</button>{!accountLists&&<span role="alert">No se pudieron leer los Stacks de la cuenta. No se guardarán cambios.</span>}</div>}{!accountMode&&editable&&syncCode&&<div className="stacks-actions"><button disabled={syncBusy||importing} onClick={()=>void sync()}>Sincronizar Stacks</button>{conflict&&<><button disabled={syncBusy||importing} onClick={()=>void sync("local")}>Preferir este dispositivo</button><button disabled={syncBusy||importing} onClick={()=>void sync("remote")}>Preferir nube</button></>}</div>}<fieldset disabled={syncBusy||importing||accountMode&&(!accountLists||accountBlocked)} className="stacks-editor"><div className="stacks-heading">{editable&&!stack&&<button onClick={()=>{const id=crypto.randomUUID();save([...lists,{id,title:"New Stack",description:"",items:[]}]);setSelected(id)}}>+ New Stack</button>}</div>{!accountMode&&editable&&syncCode&&<button onClick={()=>{if(confirm("Publicar una copia de todos los Stacks marcados como públicos? Los privados no se enviarán."))void publish()}}>Actualizar Stacks públicos</button>}{status&&<p role="status">{status}</p>}{!editable?<div>{busy?<p>Cargando Stacks…</p>:lists.length===0?<p>No hay Stacks publicados.</p>:null}{selected&&!stack&&!busy&&<p>Este Stack no está disponible.</p>}{stack?<><button onClick={()=>open("")}>← All Stacks</button><h3>{stack.title}</h3><p>{stack.description}</p>{stack.items.every(x=>typeof x.completed==="boolean")?<div><strong>{stack.items.filter(x=>x.completed).length}/{stack.items.length} completados · {stack.items.length?Math.round(100*stack.items.filter(x=>x.completed).length/stack.items.length):0}%</strong><progress aria-label="Progreso del Stack" value={stack.items.filter(x=>x.completed).length} max={stack.items.length||1} style={{width:"100%",accentColor:"#a78bfa"}}/></div>:<small>Progreso disponible después de actualizar la publicación.</small>}<small>{stack.items.length} anime</small><div className="stacks-grid">{stack.items.map(item=><article key={item.id}><StackItemFace item={item} completed={item.completed===true} publicView/>{item.note&&<p className="stack-item-note">{item.note}</p>}</article>)}</div></>:lists.map(s=>{const cover=s.items.find(x=>x.id===s.cover)||s.items[0];return <button className="stacks-row" key={s.id} onClick={()=>open(s.id)}>{cover?.image&&/^https:\/\//.test(cover.image)?<img src={cover.image} alt=""/>:<span className="stacks-placeholder"/>}<span><strong>{s.title||"Untitled"}</strong><small>{s.items.length} anime</small><span>{s.description}</span></span><span>›</span></button>})}</div>:stack?<><button onClick={()=>{setSelected("");setResults([]);setQuery("");closeImport()}}>← All Stacks</button><details className="stacks-meta-editor" open={stack.title==="New Stack"||undefined}><summary aria-label="Editar título y descripción" style={{cursor:"pointer"}}>{stack.title||"Untitled"} <span aria-hidden="true">✎</span></summary>{stack.description&&<p>{stack.description}</p>}<div className="stacks-meta"><label>Título{accountMode?<AccountText key={stack.id+":title"} label="Título" value={stack.title} onSave={title=>update({title})}/>:<input value={stack.title} onChange={e=>update({title:e.target.value})}/>}</label><label>Descripción{accountMode?<AccountText key={stack.id+":description"} label="Descripción" multiline value={stack.description} onSave={description=>update({description})}/>:<textarea value={stack.description} onChange={e=>update({description:e.target.value})}/>}</label></div></details><div className="stacks-progress"><strong>{stack.items.filter(x=>completed.includes(x.id)).length}/{stack.items.length} completados · {stack.items.length?Math.round(100*stack.items.filter(x=>completed.includes(x.id)).length/stack.items.length):0}%</strong><progress aria-label="Progreso del Stack" value={stack.items.filter(x=>completed.includes(x.id)).length} max={stack.items.length||1} style={{width:"100%",accentColor:"#a78bfa"}}/></div><small>{stack.items.length} anime · {stack.published?"Marcado para publicar":"Privado"} · {accountMode?"guardado en tu cuenta":"guardado localmente"}</small><button type="button" aria-pressed={stack.published===true} onClick={()=>accountMode?void publishAccountStack(stack,stack.published!==true):update({published:stack.published!==true})}>{stack.published?"Público ✓ · Cambiar a privado":"Privado · Marcar como público"}</button>{accountMode&&stack.published&&<button type="button" onClick={()=>void publishAccountStack(stack,true)}>Actualizar Stack público</button>}{accountMode&&<small>Solo se publica esta lista cuando lo confirmás.</small>}{stack.published&&<a href={new URL(import.meta.env.BASE_URL+"share/"+encodeURIComponent(slug)+"?stack="+stack.id,window.location.origin).href} target="_blank" rel="noreferrer">Enlace público (disponible después de publicar)</a>}<form onSubmit={e=>{e.preventDefault();void search()}}><input aria-label="Buscar anime" placeholder="Título en tu lista MAL o enlace" value={query} onChange={e=>setQuery(e.target.value)}/><button disabled={busy||!query.trim()}>Agregar anime</button></form><button type="button" disabled={busy||syncBusy} aria-expanded={importOpen} aria-controls="stacks-batch-import" onClick={()=>importOpen?closeImport():setImportOpen(true)}>Importar enlaces</button>{importOpen&&<section className="stacks-import" id="stacks-batch-import" aria-labelledby="stacks-import-title"><h3 id="stacks-import-title">Import anime</h3><p>Pegá enlaces de MyAnimeList, uno por línea o dentro de un texto.</p><textarea autoFocus aria-label="Enlaces de MyAnimeList" placeholder={"https://myanimelist.net/anime/1\nhttps://myanimelist.net/anime/5"} value={importText} maxLength={100000} rows={5} onChange={e=>setImportText(e.target.value)}/><small aria-live="polite">{preview.ids.length} anime detectados · {duplicateCount} duplicados · {newCount} nuevos</small>{preview.ids.length>MAX_BATCH&&<p role="alert">Hasta {MAX_BATCH} anime por importación. Dividí la lista en tandas.</p>}{importing&&<p aria-live="polite">Importando {progress} de {preview.ids.length}…</p>}<div className="stacks-import-actions"><button type="button" onClick={closeImport}>Cancelar</button><button type="button" className="stacks-import-primary" disabled={busy||!newCount||preview.ids.length>MAX_BATCH} onClick={()=>void importLinks()}>Importar {newCount} anime</button></div></section>}{results.map(item=><button key={item.id} disabled={stack.items.some(x=>x.id===item.id)} onClick={()=>{update({items:[...stack.items,item]});setResults([]);setQuery("")}}>{item.title}</button>)}<div className="stacks-grid">{stack.items.map((item,i)=><article key={item.id} draggable onDragStart={e=>{dragged.current=i;e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",String(i))}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(dragged.current!==null){move(dragged.current,i-dragged.current);dragged.current=null}}} onDragEnd={()=>{dragged.current=null}}><StackItemFace item={item} completed={completed.includes(item.id)}/>{accountMode?<AccountText key={stack.id+":"+item.id} label={"Nota "+item.title} multiline value={item.note} onSave={note=>update({items:stack.items.map(x=>x.id===item.id?{...x,note}:x)})}/>:<textarea aria-label={"Nota "+item.title} placeholder="Nota opcional" value={item.note} onChange={e=>update({items:stack.items.map(x=>x.id===item.id?{...x,note:e.target.value}:x)})}/>}<div className="stacks-actions"><button disabled={i===0} onClick={()=>move(i,-1)}>↑</button><button disabled={i===stack.items.length-1} onClick={()=>move(i,1)}>↓</button><button onClick={()=>update({cover:item.id})}>{stack.cover===item.id?"Portada ✓":"Portada"}</button><button onClick={()=>update({items:stack.items.filter(x=>x.id!==item.id)})}>Quitar</button></div></article>)}</div><button onClick={()=>{const id=crypto.randomUUID();save([...lists,{...stack,id,title:stack.title+" (copy)",published:false}]);setSelected(id)}}>Duplicar</button> <button onClick={()=>{if(accountMode&&stack.published){setStatus("Primero retiralo de la página pública.");return;}if(confirm("Eliminar este Stack?")){save(lists.filter(s=>s.id!==selected));setSelected("")}}}>Eliminar</button></>:<div>{lists.length===0&&<p>Todavía no tenés Stacks.</p>}{lists.map(s=>{const cover=s.items.find(x=>x.id===s.cover)||s.items[0];return <button className="stacks-row" key={s.id} onClick={()=>open(s.id)}>{cover?.image?<img src={cover.image} alt=""/>:<span className="stacks-placeholder"/>}<span><strong>{s.title||"Untitled"}</strong><small>{s.items.length} anime · {s.published?"Marcado para publicar":"Privado"}</small><span>{s.description}</span></span><span>›</span></button>})}</div>}</fieldset></section>
}
