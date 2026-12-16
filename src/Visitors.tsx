import {useEffect,useRef,useState} from "react";
import {ChartNoAxesCombined,LockKeyhole,X} from "lucide-react";
import {getVerifiedFeedSession,useGoogleAccount} from "./GoogleAccount";
import "./visitors.css";

const api="https://yojohan-visitors.madcapsoru.workers.dev";
type Visit={id:number;at:string;page:string;ip:string|null;country:string|null;source:string|null;device:string};
type Summary={today:string;days:{day:string;requests:number}[];uniqueAddresses:number;recent:Visit[];next:number|null};
const fmt=new Intl.DateTimeFormat("es-AR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Argentina/Buenos_Aires"});
const number=new Intl.NumberFormat("es-AR");

function Dashboard({close}:{close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [summary,setSummary]=useState<Summary|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true);
 const [reveal,setReveal]=useState(false),[cursor,setCursor]=useState<number|null>(null),[version,setVersion]=useState(0);
 useEffect(()=>{const element=dialog.current;element?.showModal();return()=>{element?.close();};},[]);
 useEffect(()=>{
  const controller=new AbortController();let active=true;
  setSummary(null);setError("");setBusy(true);
  void (async()=>{
   try{
    const session=await getVerifiedFeedSession(),token=await session.getAccessToken();
    if(!active)return;
    const url=new URL(api+"/api/visitors");
    if(reveal)url.searchParams.set("reveal","1");
    if(cursor!==null)url.searchParams.set("before",String(cursor));
    const response=await fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal});
    if(!response.ok)throw Error("Unavailable");
    const data=await response.json() as Summary;
    if(active)setSummary(data);
   }catch{if(active)setError("No se pudo consultar Visitors. Verificá tu sesión o reintentá.");}
   finally{if(active)setBusy(false);}
  })();
  return()=>{active=false;controller.abort();};
 },[reveal,cursor,version]);
 const daily=summary?.days??[],max=Math.max(1,...daily.map(d=>d.requests));
 const toggle=()=>{setSummary(null);setReveal(v=>!v);setCursor(null);};
 const changePage=(next:number|null)=>{setSummary(null);setCursor(next);};
 return <dialog ref={dialog} className="visitors-dialog" aria-labelledby="visitors-title" onCancel={e=>{e.preventDefault();close();}}>
  <header className="visitors-header"><div><h2 id="visitors-title">Visitors</h2><small><LockKeyhole size={13}/> Private analytics</small></div><button type="button" onClick={close} aria-label="Close Visitors" autoFocus><X size={20}/></button></header>
  <p className="visitors-note">Solicitudes al servidor · no equivalen a personas. Totales por día UTC, horas locales.</p>
  <div className="visitors-actions"><button type="button" onClick={()=>{setSummary(null);setVersion(v=>v+1);}} disabled={busy}>Actualizar</button><button type="button" onClick={toggle} aria-pressed={reveal}>{reveal?"Ocultar IP completas":"Mostrar IP completas"}</button></div>
  {busy&&<p role="status">Cargando visitas…</p>}{error&&<p role="alert">{error}</p>}
  {summary&&<>
   <div className="visitors-metrics">
    <div><small>Requests today</small><strong>{number.format(daily.find(d=>d.day===summary.today)?.requests??0)}</strong></div>
    <div><small>Unique IPs today</small><strong>{number.format(summary.uniqueAddresses)}</strong></div>
    <div><small>Last 7 days</small><strong>{number.format(daily.reduce((total,d)=>total+d.requests,0))}</strong></div>
   </div>
   <div className="visitors-chart" aria-label="Solicitudes diarias">{daily.map(d=><div key={d.day}><span title={String(d.requests)} style={{height:(d.requests/max*100)+"%"}}/><small>{d.day.slice(5)}</small></div>)}</div>
   <h3>Recent requests</h3>
   <div className="visitors-table-wrap"><table><thead><tr><th>Fecha</th><th>IP</th><th>País</th><th>Sección</th><th>Origen</th><th>Dispositivo</th></tr></thead><tbody>{summary.recent.map(row=><tr key={row.id}><td>{fmt.format(new Date(row.at))}</td><td>{row.ip??"—"}</td><td>{row.country??"—"}</td><td>{row.page}</td><td>{row.source??"—"}</td><td>{row.device}</td></tr>)}</tbody></table>{!summary.recent.length&&<p>No hay solicitudes registradas.</p>}</div>
   <div className="visitors-actions">{cursor!==null&&<button onClick={()=>changePage(null)}>Más recientes</button>}{summary.next!==null&&<button onClick={()=>changePage(summary.next)}>Anteriores</button>}</div>
  </>}
  <p className="visitors-note">IP disponibles durante un máximo de 30 días. Las estadísticas históricas no incluyen direcciones IP.</p>
 </dialog>;
}
export default function Visitors(){
 const account=useGoogleAccount(),[open,setOpen]=useState(false);
 const enabled=account.verified&&window.location.origin==="https://yojohan.net"&&import.meta.env.VITE_VISITORS_ENABLED==="true";
 useEffect(()=>{if(!enabled)setOpen(false);},[enabled]);
 if(!enabled)return null;
 return <><button type="button" className="visitors-launch" onClick={()=>setOpen(true)} title="Visitors — privado"><ChartNoAxesCombined size={17}/> Visitors</button>{open&&<Dashboard close={()=>setOpen(false)}/>}</>;
}
