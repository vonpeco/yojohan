import {useEffect,useRef,useState} from "react";
import {ChartNoAxesCombined,LockKeyhole,X} from "lucide-react";
import {getVerifiedFeedSession,useGoogleAccount} from "./GoogleAccount";
import "./visitors.css";

const api="https://yojohan-visitors.madcapsoru.workers.dev";
type Facet={kind:"page"|"hour"|"country"|"source"|"device"|"referrer"|"browser"|"region";label:string;requests:number};
type Summary={mode?:string;timezone?:string;today:string;days:{day:string;requests:number}[];uniqueConnections?:number;repeatRequests?:number;breakdowns?:Facet[]};
const number=new Intl.NumberFormat("es-AR");
const argentinaRegions:Record<string,string>={A:"Salta",B:"Buenos Aires (provincia)",C:"CABA",D:"San Luis",E:"Entre Ríos",F:"La Rioja",G:"Santiago del Estero",H:"Chaco",J:"San Juan",K:"Catamarca",L:"La Pampa",M:"Mendoza",N:"Misiones",P:"Formosa",Q:"Neuquén",R:"Río Negro",S:"Santa Fe",T:"Tucumán",U:"Chubut",V:"Tierra del Fuego",W:"Corrientes",X:"Córdoba",Y:"Jujuy",Z:"Santa Cruz"};
function regionLabel(code:string){
 if(code==="Unknown")return "Sin zona disponible";
 if(code.startsWith("AR-"))return argentinaRegions[code.slice(3)]??code;
 const [country,region]=code.split("-");
 try{return region?`${new Intl.DisplayNames(["es-AR"],{type:"region"}).of(country)??country} (${region})`:code;}catch{return code;}
}

function Dashboard({close}:{close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [summary,setSummary]=useState<Summary|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true);
 const [version,setVersion]=useState(0);
 const cookieName="yojohan-analytics-opt-out";
 const optedOut=()=>document.cookie.split(";").some(c=>c.trim()===cookieName+"=1");
 const [excluded,setExcluded]=useState(optedOut),[exclusionMessage,setExclusionMessage]=useState("");
 function toggleExclusion(){
  const desired=!optedOut();
  document.cookie=cookieName+"="+(desired?"1":"")+"; Path=/; Max-Age="+(desired?"31536000":"0")+"; SameSite=Lax; Secure";
  const actual=optedOut();setExcluded(actual);setExclusionMessage(actual!==desired?"No se pudo guardar la preferencia.":actual?"Tus próximas visitas desde este navegador quedan excluidas.":"Registro de visitas permitido en este navegador.");
 }
 useEffect(()=>{const element=dialog.current;element?.showModal();return()=>{element?.close();};},[]);
 useEffect(()=>{
  const controller=new AbortController();let active=true;
  setSummary(null);setError("");setBusy(true);
  void (async()=>{
   try{
    const session=await getVerifiedFeedSession(),token=await session.getAccessToken();
    if(!active)return;
    const url=new URL(api+"/api/visitors");
    const response=await fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal});
    if(!response.ok)throw Error("Unavailable");
    const data=await response.json() as Summary;
    if(active)setSummary(data);
   }catch{if(active)setError("No se pudo consultar Visitors. Verificá tu sesión o reintentá.");}
   finally{if(active)setBusy(false);}
  })();
  return()=>{active=false;controller.abort();};
 },[version]);
 const daily=summary?.days??[],max=Math.max(1,...daily.map(d=>d.requests));
 const active=summary?.mode==="aggregate",todayCount=daily.find(d=>d.day===summary?.today)?.requests??0;
 const local=summary?.timezone==="UTC-3";
 const detailedCount=(summary?.breakdowns??[]).filter(row=>row.kind==="referrer").reduce((sum,row)=>sum+row.requests,0);
 const groups:[Facet["kind"],string][]=[["hour",local?"Horarios (UTC−3)":"Horarios (UTC)"],["country","Países"],["region","Zona aproximada"],["page","Secciones"],["source","Procedencia"],["device","Dispositivos"],["referrer","Procedencia detallada"],["browser","Navegadores"]];
 return <dialog ref={dialog} className="visitors-dialog" aria-labelledby="visitors-title" onCancel={e=>{e.preventDefault();close();}}>
  <header className="visitors-header"><div><h2 id="visitors-title">Visitors</h2><small><LockKeyhole size={13}/> Private analytics</small></div><button type="button" onClick={close} aria-label="Close Visitors" autoFocus><X size={20}/></button></header>
  <p className="visitors-note">Estadísticas agregadas del servidor · conexiones estimadas, no personas · {summary&&!local?"días y horarios UTC":"días y horarios UTC−3 (Argentina)"}.</p>
  <div className="visitors-actions"><button type="button" onClick={()=>{setSummary(null);setVersion(v=>v+1);}} disabled={busy}>Actualizar</button><button type="button" aria-pressed={excluded} onClick={toggleExclusion}>{excluded?"Include my visits":"Exclude my visits"}</button></div>
  <p className="visitors-note" role="status">{exclusionMessage|| (excluded?"Este navegador está excluido del registro.":"Este navegador permite el registro de visitas.")} La preferencia es local y no modifica estadísticas anteriores.</p>
  {busy&&<p role="status">Cargando visitas…</p>}{error&&<p role="alert">{error}</p>}
  {summary&&!active&&<p role="status">El registro agregado todavía no está disponible.</p>}
  {summary&&active&&<>
   <div className="visitors-metrics">
    <div><small>Visitas hoy</small><strong>{number.format(todayCount)}</strong></div>
    <div><small>Conexiones únicas aprox.</small><strong>{number.format(summary.uniqueConnections??0)}</strong></div>
    <div><small>Visitas repetidas aprox.</small><strong>{number.format(summary.repeatRequests??0)}</strong></div>
    <div><small>Últimos 7 días</small><strong>{number.format(daily.reduce((total,d)=>total+d.requests,0))}</strong></div>
   </div>
   {daily.length>0&&<div className="visitors-chart" aria-label="Solicitudes diarias">{daily.map(d=><div key={d.day}><span title={String(d.requests)} style={{height:(d.requests/max*100)+"%"}}/><small>{d.day.slice(5)}</small></div>)}</div>}
   {todayCount>0&&<p className="visitors-note">Procedencia detallada y navegador: {number.format(detailedCount)} de {number.format(todayCount)} solicitudes de hoy (desde la actualización). Son categorías aproximadas, no identifican personas ni confirman quién compartió el enlace.</p>}
   {todayCount===0?<p>No hay visitas registradas hoy.</p>:<div className="visitors-breakdowns">{groups.map(([kind,label])=>{
     const rows=(summary.breakdowns??[]).filter(row=>row.kind===kind).sort((a,b)=>kind==="hour"?a.label.localeCompare(b.label):b.requests-a.requests);
     return <section key={kind}><h3>{label}</h3>{rows.length===0?<p className="visitors-note">{kind==="referrer"||kind==="browser"||kind==="region"?"Sin datos nuevos":"Sin datos"}</p>:<table><tbody>{rows.map(row=><tr key={row.label}><td>{kind==="hour"?row.label+":00":kind==="region"?regionLabel(row.label):row.label}</td><td>{number.format(row.requests)}</td></tr>)}</tbody></table>}</section>;
    })}</div>}
  </>}
  <p className="visitors-note">Sin IPs almacenadas ni historial individual. La zona se estima por región de conexión, no por domicilio. Las redes compartidas, VPN y cambios de conexión pueden alterar la estimación; no compara visitantes entre días.</p>
 </dialog>;
}
export default function Visitors(){
 const account=useGoogleAccount(),[open,setOpen]=useState(false);
 const enabled=account.verified&&window.location.origin==="https://yojohan.net"&&import.meta.env.VITE_VISITORS_ENABLED==="true";
 useEffect(()=>{if(!enabled)setOpen(false);},[enabled]);
 if(!enabled)return null;
 return <><button type="button" className="visitors-launch" onClick={()=>setOpen(true)} title="Visitors — privado"><ChartNoAxesCombined size={17}/> Visitors</button>{open&&<Dashboard close={()=>setOpen(false)}/>}</>;
}
