import {useEffect,useRef,useState,type ReactNode} from "react";
import {FeedTimeline,type FeedPost} from "./AnimeFeed";
import {getVerifiedFeedSession} from "./GoogleAccount";
import {openOriginalFeed} from "../account-sync/destination/original-feed.mjs";

type Snapshot={revision:number;posts:FeedPost[]};
export default function OriginalAccountFeed({children}:{children:ReactNode}){
 const client=useRef<ReturnType<typeof openOriginalFeed>|null>(null);
 const generation=useRef(0),busyRef=useRef(false);
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [prompt,setPrompt]=useState(false),[busy,setBusy]=useState(false),[editable,setEditable]=useState(false),[blocked,setBlocked]=useState(false),[status,setStatus]=useState("");
 const [editId,setEditId]=useState<string|undefined>(),[text,setText]=useState("");
 const keyInput=useRef<HTMLInputElement>(null);
 function lock(){
  generation.current++;client.current?.lock();client.current=null;busyRef.current=false;
  if(keyInput.current)keyInput.current.value="";
  setSnapshot(null);setPrompt(false);setEditable(false);setBlocked(false);setStatus("");setBusy(false);setEditId(undefined);setText("");
 }
 useEffect(()=>{
  const hide=()=>lock();
  window.addEventListener("pagehide",hide);
  return()=>{window.removeEventListener("pagehide",hide);generation.current++;client.current?.lock();client.current=null;busyRef.current=false;};
 },[]);
 async function unlock(){
  const code=keyInput.current?.value.trim()??"";
  if(!code||busyRef.current)return;
  if(keyInput.current)keyInput.current.value="";
  busyRef.current=true;setBusy(true);setStatus("Abriendo tu Feed cifrado…");
  const current=++generation.current;
  try{
   const session=await getVerifiedFeedSession();
   if(current!==generation.current)return;
   const next=openOriginalFeed(session);client.current=next;
   const data=await next.unlock(code);
   if(current!==generation.current){next.lock();return;}
   setSnapshot(data);setEditable(session.draftEditsEnabled);setPrompt(false);setStatus("");
  }catch{if(current===generation.current){client.current?.lock();client.current=null;setStatus("No se pudo abrir la cuenta. Revisá tu clave e intentá nuevamente.");}}
  finally{if(current===generation.current){busyRef.current=false;setBusy(false);}}
 }
 async function save(){
  if(!snapshot||!editable||blocked||busyRef.current||!client.current||!text.trim()||text.length>5000)return;
  const current=generation.current;busyRef.current=true;setBusy(true);setStatus("Guardando…");
  try{
   const result=await client.current.save({id:editId,text,expectedRevision:snapshot.revision});
   if(current!==generation.current)return;
   if(!result.ok){setBlocked(true);setStatus("Hay una versión más reciente. Copiá tu texto antes de cerrar y volver a abrir el Feed cifrado.");return;}
   setSnapshot(result);setEditId(undefined);setText("");setStatus("Borrador privado guardado.");
  }catch{if(current===generation.current){setBlocked(true);setStatus("No se pudo confirmar el guardado. Conservá tu texto antes de volver a abrir el Feed cifrado.");}}
  finally{if(current===generation.current){busyRef.current=false;setBusy(false);}}
 }
 if(!snapshot)return <><div className="feed-shell"><button type="button" className="feed-chip" onClick={()=>{if(!busy){setPrompt(!prompt);setStatus("");}}} disabled={busy}> {prompt?"Cancelar":"Abrir mi Feed cifrado"} </button>{prompt&&<form className="feed-composer" onSubmit={e=>{e.preventDefault();void unlock();}}><div className="feed-composer-content"><label htmlFor="private-feed-key">Clave definitiva de cuenta</label><input id="private-feed-key" ref={keyInput} type="password" autoComplete="off" spellCheck={false} disabled={busy} required/><button type="submit" className="feed-chip" disabled={busy}>Desbloquear</button><p className="feed-notice" role="status">{status}</p></div></form>}</div>{children}</>;
 return <><div className="feed-shell"><div className="feed-options"><button type="button" className="feed-chip" onClick={()=>{if(text.trim()&&!window.confirm("Cerrar el Feed cifrado y descartar el texto sin guardar?"))return;lock();}} disabled={busy}>Volver al Feed público</button><small>Vista privada · no publica cambios</small></div>{editable&&<form className="feed-composer" onSubmit={e=>{e.preventDefault();void save();}}><div className="feed-composer-content"><textarea aria-label={editId?"Editar texto":"Nueva publicación privada"} placeholder="Qué estás viendo?" value={text} onChange={e=>setText(e.target.value)} maxLength={5000} rows={3} disabled={busy||blocked}/><div className="feed-options"><button type="submit" className="feed-chip" disabled={busy||blocked||!text.trim()}>Guardar borrador privado</button>{editId&&<button type="button" className="feed-chip" disabled={busy||blocked} onClick={()=>{setEditId(undefined);setText("");}}>Cancelar edición</button>}</div><p className="feed-notice" role="status">{status}</p></div></form>}</div><FeedTimeline streamlined privateAccount posts={snapshot.posts} onEdit={editable?p=>{if(busyRef.current||blocked)return;if(!p.text.trim()){setStatus("Este adjunto no tiene texto editable todavía.");return;}if(text.trim()&&!window.confirm("Descartar el texto sin guardar?"))return;setEditId(p.id);setText(p.text);setStatus("");}:undefined}/></>;
}
