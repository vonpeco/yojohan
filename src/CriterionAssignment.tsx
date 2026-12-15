import {useEffect,useRef,useState} from "react";
import {Plus,X} from "lucide-react";
type Anime={id:number;title:string;image?:string};
export function parseMalAnimeId(raw:string):number|null{
 const input=raw.trim();let digits=input;
 if(!/^\d+$/.test(input)){try{const u=new URL(input);if(u.protocol!=="https:"||!["myanimelist.net","www.myanimelist.net"].includes(u.hostname)||u.username||u.password)return null;digits=u.pathname.match(/^\/anime\/(\d+)(?:\/|$)/)?.[1]??"";}catch{return null;}}
 const id=Number(digits);return /^\d+$/.test(digits)&&Number.isSafeInteger(id)&&id>0?id:null;
}
function safeImage(raw:unknown){try{const u=new URL(String(raw));return u.protocol==="https:"&&u.hostname==="cdn.myanimelist.net"&&!u.username&&!u.password?u.href:undefined;}catch{return undefined;}}
export default function CriterionAssignment({title,number,existing,catalog,used,disabled,blockedReason,single=false,onSave}:{title:string;number:number;existing:Anime[];catalog:Anime[];used:number[];disabled:boolean;blockedReason?:string;single?:boolean;onSave:(ids:number[])=>Promise<void>}){
 const [open,setOpen]=useState(false),[raw,setRaw]=useState(""),[selected,setSelected]=useState<Anime[]>([]),[preview,setPreview]=useState<Anime|null>(null),[lookup,setLookup]=useState(false),[error,setError]=useState(""),[saving,setSaving]=useState(false);
 const ref=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),id=parseMalAnimeId(raw);
 useEffect(()=>{if(open){ref.current?.showModal();}else{ref.current?.close();}},[open]);
 useEffect(()=>{
  setPreview(null);setError("");setLookup(false);if(!open||id===null)return;
  if(used.includes(id)){setError("Este anime ya está asignado a otra consigna del challenge.");return;}
  if(selected.some(a=>a.id===id)){setError("Este anime ya está en esta consigna.");return;}
  const local=catalog.find(a=>a.id===id);if(local?.image){setPreview(local);return;}
  const controller=new AbortController();setLookup(true);
  const timer=window.setTimeout(async()=>{let fallback=local;
   for(const base of ["https://jikan.lucashdo.com/v1/anime/","https://api.jikan.moe/v4/anime/"]){if(controller.signal.aborted)return;
    try{const response=await fetch(base+id,{signal:controller.signal});if(!response.ok)continue;const {data}=await response.json();if((data?.malId??data?.mal_id)!==id||typeof data.title!=="string"||!data.title.trim())continue;const image=[data.imageUrl,data.images?.medium,data.images?.large,data.images?.jpg?.image_url].map(safeImage).find(Boolean);fallback={id,title:data.title,image};if(image)break;}catch{if(controller.signal.aborted)return;}
   }
   if(!controller.signal.aborted){setPreview(fallback??null);setError(fallback?"":"No se encontró ese MAL ID. Revisá el enlace.");setLookup(false);}
  },300);
  return()=>{window.clearTimeout(timer);controller.abort();};
 },[open,id,used.join(","),selected.map(a=>a.id).join(",")]);
 function close(){if(saving)return;setOpen(false);trigger.current?.focus();}
 const changed=selected.map(a=>a.id).join(",")!==existing.map(a=>a.id).join(",");
 const ready=preview!==null&&preview.id===id&&!lookup&&!error;
 async function save(){if(disabled||blockedReason||saving||lookup||raw.trim()&&!ready)return;const ids=[...selected.map(a=>a.id),...(ready?[preview!.id]:[])];if(ids.join(",")===existing.map(a=>a.id).join(","))return;setSaving(true);setError("");try{await onSave(ids);setOpen(false);}catch{setError("No se confirmó el guardado. Tus selecciones siguen en esta ventana.");}finally{setSaving(false);}}
 return <><button ref={trigger} className="criterion-assign-trigger" type="button" disabled={disabled} onClick={()=>{setRaw("");setSelected(existing);setPreview(null);setError("");setOpen(true);}}><Plus size={14} aria-hidden="true"/>{existing.length?"Editar anime":"Asignar anime"}</button>
 {open&&<dialog ref={ref} className="criterion-assign-dialog" aria-label={"Asignar anime: "+title} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
 <div className="criterion-assign-panel"><header><span>CRITERION {String(number).padStart(2,"0")}</span><button type="button" aria-label="Cerrar asignación" disabled={saving} onClick={close}><X size={18}/></button></header><h3>{title}</h3>
 {blockedReason?<p role="status">{blockedReason}</p>:<><label>MAL ID / URL<input autoFocus aria-label="MAL ID o enlace" placeholder="Ej. 43 o https://myanimelist.net/anime/43" value={raw} disabled={saving} onChange={e=>setRaw(e.target.value)}/></label>
 {selected.map(a=><div className="criterion-assign-preview" key={a.id}>{a.image&&<img src={a.image} alt=""/>}<div><strong>{a.title}</strong><small>MAL #{a.id}</small></div><button type="button" disabled={saving} aria-label={"Quitar "+a.title} onClick={()=>setSelected(old=>old.filter(b=>b.id!==a.id))}><X size={16}/></button></div>)}
 {lookup?<p role="status">Buscando anime…</p>:ready?<div className="criterion-assign-preview">{preview.image&&<img src={preview.image} alt=""/>}<div><strong>{preview.title}</strong><small>MAL #{preview.id}</small></div>{!single&&<button type="button" disabled={saving} onClick={()=>{setSelected(old=>[...old,preview]);setRaw("");}}>Agregar otro</button>}</div>:null}
 {raw.trim()&&id===null&&<p role="alert">Ingresá un ID positivo o un enlace de anime de MyAnimeList.</p>}{error&&<p role="alert">{error}</p>}
 <small>Guardar en tu cuenta no modifica MyAnimeList ni publica el challenge.</small></>}
 <footer><button type="button" disabled={saving} onClick={close}>Cancelar</button>{!blockedReason&&<button type="button" className="criterion-assign-save" disabled={disabled||saving||lookup||(!changed&&!ready)||!!raw.trim()&&!ready} onClick={()=>void save()}>{saving?"Guardando…":"Guardar asignación"}</button>}</footer></div></dialog>}</>;
}
