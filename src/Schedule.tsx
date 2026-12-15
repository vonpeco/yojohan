import { useEffect, useState } from "react";
import { ScheduleIcon } from "./NavigationIcons";

type MalEntry = {node?:{id:number;title:string;alternative_titles?:{en?:string;ja?:string;synonyms?:string[]}};list_status?:{status?:string}};
const normalize=(s:string)=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
type Airing = {malId?:number;title:string; route:string; romaji?:string; english?:string; episodeDate:string; episodeNumber:number; imageVersionRoute?:string; airingStatus?:string; delayedUntil?:string; delayedText?:string; donghua?:boolean; airType?:string};
const zone="America/Argentina/Buenos_Aires";
const dateKey=(d:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
const time=(d:string)=>new Intl.DateTimeFormat("es-AR",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(d));
export default function Schedule({entries=[],publicView=false}:{entries?:readonly MalEntry[];publicView?:boolean}){
 const [publicEntries,setPublicEntries]=useState<MalEntry[]>([]);
 const [malState,setMalState]=useState<"loading"|"ready"|"error">("loading");
 useEffect(()=>{if(!publicView)return;const controller=new AbortController();async function load(){try{const all=new Map<number,MalEntry>();let offset=0;for(let page=0;page<100;page++){const response=await fetch("https://mal-awc2027.madcapsoru.workers.dev/api/animelist?user=VonPeco&offset="+offset,{signal:controller.signal});if(!response.ok)throw Error("MAL");const body=await response.json();if(!Array.isArray(body.data))throw Error("MAL");for(const item of body.data){if(item.node&&typeof item.node.id==="number"&&typeof item.node.title==="string")all.set(item.node.id,item);}if(!body.paging?.next){if(!controller.signal.aborted){setPublicEntries([...all.values()]);setMalState("ready");}return;}if(!body.data.length)throw Error("MAL");offset+=body.data.length;}throw Error("MAL");}catch{if(!controller.signal.aborted)setMalState("error");}}void load();return()=>controller.abort();},[publicView]);
 const filterEntries=publicView?publicEntries:entries;
 const [items,setItems]=useState<Airing[]>([]);
 const [error,setError]=useState("");
 const [loading,setLoading]=useState(true);
 const [query,setQuery]=useState("");
 const [malFilter,setMalFilter]=useState("watching");
 const [hideChinese,setHideChinese]=useState(false);
 const [revision,setRevision]=useState(0);
 const [selectedDay,setSelectedDay]=useState<string|null>(null);
 const [weekOffset,setWeekOffset]=useState(0);
 const today=dateKey(new Date());
 const anchor=new Date(today+"T12:00:00Z");
 anchor.setUTCDate(anchor.getUTCDate()-((anchor.getUTCDay()+6)%7)+weekOffset*7);
 const days=Array.from({length:7},(_,i)=>{const d=new Date(anchor);d.setUTCDate(d.getUTCDate()+i);return d;});
 const firstDay=dateKey(days[0]), lastDay=dateKey(days[6]);
 const thursday=new Date(anchor);thursday.setUTCDate(thursday.getUTCDate()+3);
 const year=thursday.getUTCFullYear();
 const week=Math.ceil(((Date.UTC(year,thursday.getUTCMonth(),thursday.getUTCDate())-Date.UTC(year,0,1))/86400000+1)/7);
 const activeDay=selectedDay??(weekOffset===0?today:firstDay);
 const changeWeek=(offset:number)=>{if(offset===weekOffset)return;setItems([]);setError("");setLoading(true);setSelectedDay(null);setWeekOffset(offset);};
 useEffect(()=>{
  const controller=new AbortController();
  async function load(){try{
   const response=await fetch("https://vonpeco-schedule.madcapsoru.workers.dev/api/schedule"+(weekOffset===0?"":"?year="+year+"&week="+week),{signal:controller.signal});
   if(!response.ok)throw new Error("HTTP "+response.status);
   const data:unknown=await response.json();
   if(!Array.isArray(data))throw new Error("Respuesta inesperada");
   const valid=data.filter((x):x is Airing=>!!x&&typeof x.title==="string"&&typeof x.route==="string"&&typeof x.episodeDate==="string"&&Number.isFinite(Date.parse(x.episodeDate))&&typeof x.episodeNumber==="number");
   if(data.length&&!valid.length)throw new Error("No se reconocieron las emisiones");
   const inWeek=valid.filter(x=>{const key=dateKey(new Date(x.episodeDate));return key>=firstDay&&key<=lastDay;});
   if(valid.length&&!inWeek.length)throw new Error("El servidor no devolvió la semana solicitada");
   if(!controller.signal.aborted){setItems(inWeek);setError("");}
  }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Error de conexión");}finally{if(!controller.signal.aborted)setLoading(false);}}
  void load();const timer=setInterval(()=>void load(),300000);
  return()=>{controller.abort();clearInterval(timer);};
 },[revision,weekOffset,year,week,firstDay,lastDay]);
 const statusFor=(x:Airing)=>{
 const id=Number(x.malId);
 if(Number.isSafeInteger(id)&&id>0)return filterEntries.find(e=>e.node?.id===id)?.list_status?.status;
 const canonical=(s:string)=>normalize(s).replace(/(\d+)(?:st|nd|rd|th)\s+season\b/g,"season $1").replace(/[^\p{L}\p{N}]+/gu," ").trim();
 const titles=[x.title,x.romaji,x.english,x.route].filter((t):t is string=>typeof t==="string"&&!!t).map(t=>canonical(t.replace(/-/g," "))).filter(Boolean);
 const matches=filterEntries.filter(e=>e.node&&[e.node.title,e.node.alternative_titles?.en,e.node.alternative_titles?.ja,...(e.node.alternative_titles?.synonyms??[])].some(t=>typeof t==="string"&&titles.includes(canonical(t))));
 return matches.length===1?matches[0].list_status?.status:undefined;
 };
 const filtered=items.filter(x=>(malFilter==='all'||statusFor(x)===malFilter)&&(!hideChinese||!x.donghua)&&[x.title,x.romaji,x.english].some(t=>t?.toLowerCase().includes(query.toLowerCase()))).sort((a,b)=>Date.parse(a.episodeDate)-Date.parse(b.episodeDate));
 return <section className="panel schedule-panel" style={{minWidth:0}}>
 <header className="public-section-heading"><div><h2>Schedule</h2><p>Calendario semanal SUB · Argentina (UTC−3)</p></div><ScheduleIcon size={22} aria-hidden="true"/></header>
 <div className="schedule-filters"><input aria-label="Buscar anime" placeholder="Buscar anime" value={query} onChange={e=>setQuery(e.target.value)}/><select disabled={publicView&&malState!=="ready"} aria-label="Filtrar por lista MAL" value={malFilter} onChange={e=>setMalFilter(e.target.value)}><option value="all">Todos</option><option value="watching">Watching</option><option value="plan_to_watch">Plan to Watch</option></select><label className="schedule-toggle"><input type="checkbox" checked={hideChinese} onChange={e=>setHideChinese(e.target.checked)}/> Ocultar donghua</label><button className="secondary schedule-refresh" onClick={()=>{setLoading(true);setRevision(n=>n+1);}}>Actualizar</button></div>
 {publicView&&malState!=="ready"&&<small>{malState==="loading"?"Cargando filtros de MAL…":"Filtros de MAL temporalmente no disponibles."}</small>}
 <div aria-label="Navegación semanal" className="schedule-navigation"><button type="button" aria-label="Semana anterior" disabled={weekOffset===0} onClick={()=>changeWeek(weekOffset-1)}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button><div className="schedule-range"><strong>{new Intl.DateTimeFormat("es-AR",{day:"numeric",month:"short",year:"numeric",timeZone:zone}).format(days[0])} – {new Intl.DateTimeFormat("es-AR",{day:"numeric",month:"short",year:"numeric",timeZone:zone}).format(days[6])}</strong><br/><small>{weekOffset===0?"Semana actual":weekOffset===1?"Próxima semana":"En "+weekOffset+" semanas"}</small></div><button type="button" aria-label="Semana siguiente" disabled={weekOffset===3} onClick={()=>changeWeek(weekOffset+1)}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button><button className="schedule-today" type="button" onClick={()=>{changeWeek(0);setSelectedDay(null);}}>Hoy</button></div>
 {loading&&<p role="status">Cargando calendario…</p>}{error&&<p role="alert">No se pudo actualizar: {error}</p>}
 <style>{`
.schedule-panel{--sch-border:rgba(157,137,199,.22);--sch-surface:#211e2b;--sch-accent:#a78bfa;--sch-muted:#aaa4b7;color-scheme:dark}
.schedule-panel .schedule-header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px}
.schedule-header h2{margin:0 0 5px;font-size:21px;line-height:1.2}.schedule-header p{margin:0;color:var(--sch-muted);font-size:12px}
.schedule-panel button,.schedule-panel select,.schedule-panel input:not([type=checkbox]){font:inherit;font-size:12px;min-height:36px;border:1px solid var(--sch-border);border-radius:8px;background:var(--sch-surface);color:inherit;padding:7px 11px;box-sizing:border-box}
.schedule-panel button{cursor:pointer;width:auto;display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap}
.schedule-panel button:hover:not(:disabled){border-color:var(--sch-accent);background:#30283e}.schedule-panel button:disabled{opacity:.35;cursor:default}
.schedule-panel :is(button,input,select,a):focus-visible{outline:2px solid var(--sch-accent);outline-offset:2px}
.schedule-filters{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:16px}.schedule-filters input:not([type=checkbox]){flex:1;min-width:130px;max-width:360px}.schedule-filters select{min-width:120px}.schedule-toggle{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--sch-muted);white-space:nowrap}.schedule-toggle input{accent-color:#9874d9}
.schedule-navigation{display:grid;grid-template-columns:36px minmax(0,1fr) 36px auto;align-items:center;gap:8px;padding:10px;background:#1d1a26;border:1px solid var(--sch-border);border-radius:12px;margin-bottom:16px}.schedule-navigation button{padding:0 9px;min-width:36px}.schedule-range{text-align:center;line-height:1.4}.schedule-range strong{font-size:14px}.schedule-range small{font-size:11px;color:var(--sch-muted)}.schedule-navigation .schedule-today{color:var(--sch-accent);font-weight:600}
.schedule-day-picker{display:none}.schedule-week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:10px;min-width:700px}.schedule-day{min-width:0}.schedule-day h3{margin:0 0 12px;padding:9px 2px;text-align:center;font-size:12px;border-radius:8px;background:#211e2b;color:#c6bfd4;line-height:1.3}.schedule-day h3[data-today=true]{background:#7651b5;color:white}
.schedule-card{display:block;color:inherit;text-decoration:none;margin-bottom:14px;min-width:0}.schedule-card:hover .schedule-poster{border-color:var(--sch-accent)}.schedule-meta{font-size:11px;display:flex;justify-content:space-between;gap:2px;margin:0 1px 5px;font-variant-numeric:tabular-nums;color:#bdb5cf}.schedule-meta span:first-child{font-weight:600}
.schedule-poster{position:relative;aspect-ratio:2/3;background:#25222d;border-radius:8px;overflow:hidden;border:1px solid var(--sch-border);box-sizing:border-box}.schedule-poster img{display:block;width:100%;height:100%;object-fit:cover}.schedule-badge{position:absolute;top:6px;left:6px;background:rgba(20,17,27,.86);color:#fff;padding:3px 5px;border-radius:4px;font-size:9px;font-weight:600;letter-spacing:.02em}.schedule-badge[data-delayed=true]{background:#a14c25}
.schedule-title{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;font-size:11.5px;font-weight:500;line-height:1.35;min-height:2.7em;margin:6px 1px 0}.schedule-empty{color:var(--sch-muted);font-size:11px;display:block;text-align:center;padding:8px 0}.schedule-credit{font-size:11px;color:var(--sch-muted);margin-top:12px}
@media(max-width:700px){.schedule-panel .schedule-header{margin-bottom:12px}.schedule-filters{gap:8px}.schedule-filters input:not([type=checkbox]){max-width:none}.schedule-navigation{gap:5px;padding:7px;grid-template-columns:34px minmax(0,1fr) 34px auto}.schedule-range strong{font-size:12px}.schedule-navigation button{min-width:34px;padding:0 7px}.schedule-day-picker{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-bottom:12px}.schedule-panel .schedule-day-picker button{padding:6px 2px;white-space:normal;font-size:10px;line-height:1.3;min-width:0}.schedule-day-picker button[aria-pressed=true]{background:#7651b5;color:white;border-color:transparent}.schedule-week{grid-template-columns:minmax(0,1fr);min-width:0}.schedule-week .schedule-day:not(.schedule-selected){display:none}.schedule-day.schedule-selected{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.schedule-day h3,.schedule-empty{grid-column:1/-1}.schedule-day h3{margin:0}.schedule-card{margin:0}.schedule-title{font-size:12px}}
`}</style>
 <div className="schedule-day-picker" aria-label="Elegir día">{days.map(day=>{const key=dateKey(day);return <button type="button" key={key} aria-pressed={key===activeDay} onClick={()=>setSelectedDay(key)}>{new Intl.DateTimeFormat("es-AR",{weekday:"short",day:"numeric",timeZone:zone}).format(day)}</button>;})}</div>
 <div style={{overflowX:"auto"}}><div className="schedule-week">
 {days.map(day=>{const key=dateKey(day);const rows=filtered.filter(x=>dateKey(new Date(x.episodeDate))===key);return <div key={key} className={"schedule-day"+(key===activeDay?" schedule-selected":"")} style={{minWidth:0}}>
 <h3 data-today={key===today}>{new Intl.DateTimeFormat("es-AR",{weekday:"short",day:"numeric",month:"numeric",timeZone:zone}).format(day)}</h3>
 {rows.map(x=>{const delayed=x.airingStatus?.startsWith("delayed");return <a key={x.route+"-"+x.episodeDate+"-"+x.episodeNumber} href={"https://animeschedule.net/anime/"+encodeURIComponent(x.route)} target="_blank" rel="noreferrer" className="schedule-card" title={x.title}>
 <div className="schedule-meta"><span>EP {x.episodeNumber}</span><span>{time(x.episodeDate)}</span></div>
 <div className="schedule-poster">
 {x.imageVersionRoute&&<img loading="lazy" alt="" src={"https://img.animeschedule.net/production/assets/public/img/"+x.imageVersionRoute} onError={e=>{e.currentTarget.style.display="none";}}/>}
 <span className="schedule-badge" data-delayed={!!delayed}>{delayed?"RETRASADO":(x.airType||"sub").toUpperCase()}</span>
 </div><span className="schedule-title">{x.title}</span>
 {delayed&&<small>{x.delayedText||"Retrasado"}{x.delayedUntil&&!x.delayedUntil.startsWith("0001")?" · "+x.delayedUntil.slice(0,10):""}</small>}
 </a>;})}{!rows.length&&!loading&&!error&&<small className="schedule-empty">Sin emisiones</small>}</div>;})}
 </div></div><p className="schedule-credit"><small>Datos de emisión: <a href="https://animeschedule.net/" target="_blank" rel="noreferrer">AnimeSchedule</a></small></p></section>;
}
