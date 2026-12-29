import {useEffect,useMemo,useState} from "react";
import {Tv, Trophy, CalendarDays, Hash, MessageCircle} from "lucide-react";
import type {FeedPost} from "./AnimeFeed";
import ListenBrainzMusic from "./ListenBrainzMusic";
import "./feed-orbit.css";
import {scheduleStatusFor,type Airing,type MalEntry} from "./scheduleMatching";

type Entry=MalEntry & {node?:{id:number;title:string;num_episodes?:number;main_picture?:{medium?:string}};list_status?:{status?:string;num_episodes_watched?:number;updated_at?:string}};
const localDay=(date:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
function currentWeek(now:number){const monday=new Date(localDay(new Date(now))+"T12:00:00Z");monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);const sunday=new Date(monday);sunday.setUTCDate(sunday.getUTCDate()+6);return [localDay(monday),localDay(sunday)];}
type Challenge={id:string;name:string;categories:{name:string;target?:number;criteria:{status:string}[]}[]};
export const orbitTag=(tag:string)=>tag.trim().replace(/^#/,"").toLowerCase();
function publicPosts(posts:FeedPost[]){return posts.filter(p=>p.visibility==="public"&&!p.draft&&!p.spoiler);}
function EpisodeCover({route}:{route?:string}){
 const [failed,setFailed]=useState(false);
 return route&&!failed?<img className="orbit-episode-cover" src={"https://img.animeschedule.net/production/assets/public/img/"+route} alt="" loading="lazy" onError={()=>setFailed(true)}/>:<span className="orbit-episode-cover orbit-episode-placeholder" aria-hidden="true"><Tv size={16}/></span>;
}
function MiniAsk({api,slug}:{api:string;slug:string}){
 const endpoint=api+"/api/ask?slug="+encodeURIComponent(slug);
 const [accepting,setAccepting]=useState(false),[loading,setLoading]=useState(true),[question,setQuestion]=useState(""),[website,setWebsite]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 useEffect(()=>{const c=new AbortController();setLoading(true);setAccepting(false);fetch(endpoint,{signal:c.signal}).then(async r=>{if(!r.ok)throw Error();return r.json()}).then(d=>{if(!c.signal.aborted)setAccepting(d.accepting===true)}).catch(()=>{if(!c.signal.aborted)setMessage("Ask Peco no disponible.")}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[endpoint]);
 return <section className="orbit-card"><h3><MessageCircle size={15}/> Mini Ask Peco</h3>{accepting?<form onSubmit={async e=>{e.preventDefault();if(busy||!question.trim())return;setBusy(true);setMessage("");try{const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"submit",question,website})});if(!r.ok)throw Error();setQuestion("");setMessage("Pregunta enviada ♡")}catch{setMessage("No se pudo enviar la pregunta.")}finally{setBusy(false)}}}><textarea aria-label="Pregunta anónima rápida" placeholder="Ask me anything..." value={question} maxLength={1000} required onChange={e=>setQuestion(e.target.value)}/><div hidden><input tabIndex={-1} autoComplete="off" value={website} onChange={e=>setWebsite(e.target.value)}/></div><button disabled={busy||!question.trim()}>{busy?"Enviando…":"Send"}</button></form>:<small>{loading?"Cargando…":"Preguntas no disponibles."}</small>}<small role="status">{message}</small></section>;
}
export default function FeedOrbit({posts,challenges,api,slug,tag,onTag,onNavigate}:{posts:FeedPost[];challenges:Challenge[];api:string;slug:string;tag:string;onTag:(tag:string)=>void;onNavigate:(section:"challenges"|"schedule")=>void;onPost:(id:string)=>void}){
 const [entries,setEntries]=useState<Entry[]|null>(null),[airings,setAirings]=useState<Airing[]|null>(null),[now,setNow]=useState(Date.now()),[malError,setMalError]=useState(false),[scheduleError,setScheduleError]=useState(false);
 useEffect(()=>{
  const c=new AbortController();
  let loadingMal=false,loadingSchedule=false,lastMalAttempt=-Infinity,lastScheduleAttempt=-Infinity;
  const refreshInterval=300_000,focusThrottle=30_000;
  async function load(){
   if(c.signal.aborted||loadingMal)return;
   loadingMal=true;lastMalAttempt=Date.now();
   try{
    const rows:Entry[]=[];let offset=0;
    for(let i=0;i<100;i++){
     const r=await fetch("https://mal-awc2027.madcapsoru.workers.dev/api/animelist?user=VonPeco&offset="+offset,{signal:c.signal,cache:"no-store"});
     if(!r.ok)throw Error("MAL unavailable");
     const b=await r.json();
     if(!Array.isArray(b.data))throw Error("Invalid MAL response");
     rows.push(...b.data);
     if(!b.paging?.next){
      if(!c.signal.aborted){
       setEntries([...new Map(rows.filter(e=>e?.node&&typeof e.node.id==="number"&&typeof e.node.title==="string").map(e=>[e.node!.id,e])).values()]);
       setMalError(false);
      }
      return;
     }
     if(!b.data.length)throw Error("MAL pagination incomplete");
     offset+=b.data.length;
    }
    throw Error("MAL pagination incomplete");
   }catch{if(!c.signal.aborted)setMalError(true)}finally{loadingMal=false}
  }
  async function schedule(){
   if(c.signal.aborted||loadingSchedule)return;
   loadingSchedule=true;lastScheduleAttempt=Date.now();
   try{
    const r=await fetch("https://vonpeco-schedule.madcapsoru.workers.dev/api/schedule",{signal:c.signal});
    if(!r.ok)throw Error();
    const b=await r.json();if(!Array.isArray(b))throw Error("Schedule unavailable");
    const valid=b.filter(x=>x&&typeof x.title==="string"&&typeof x.route==="string"&&typeof x.episodeDate==="string"&&Number.isFinite(Date.parse(x.episodeDate))&&typeof x.episodeNumber==="number");
    if(b.length&&!valid.length)throw Error("Invalid schedule");
    if(!c.signal.aborted){setAirings(valid);setScheduleError(false)}
   }catch{if(!c.signal.aborted)setScheduleError(true)}finally{loadingSchedule=false}
  }
  function refresh(minAge:number){
   if(document.visibilityState==="hidden")return;
   const time=Date.now();setNow(time);
   if(time-lastMalAttempt>=minAge)void load();
   if(time-lastScheduleAttempt>=minAge)void schedule();
  }
  function onVisible(){refresh(focusThrottle)}
  void load();void schedule();
  const timer=window.setInterval(()=>refresh(focusThrottle),refreshInterval);
  window.addEventListener("focus",onVisible);
  document.addEventListener("visibilitychange",onVisible);
  return()=>{c.abort();clearInterval(timer);window.removeEventListener("focus",onVisible);document.removeEventListener("visibilitychange",onVisible)};
 },[]);
 // MAL exposes entry update time, not the exact time an episode was watched.
 const lastWatched=useMemo(()=>entries?.filter(e=>{
  const status=e.list_status,watched=status?.num_episodes_watched??0;
  return ["watching","completed","on_hold","dropped"].includes(status?.status??"")&&Number.isInteger(watched)&&watched>0&&Number.isFinite(Date.parse(status?.updated_at??""));
 }).sort((a,b)=>Date.parse(b.list_status!.updated_at!)-Date.parse(a.list_status!.updated_at!))[0],[entries]);
 const [firstDay,lastDay]=currentWeek(now);
 const weekAirings=airings?.filter(a=>{const day=localDay(new Date(a.episodeDate));return day>=firstDay&&day<=lastDay});
 const next=entries&&weekAirings?.filter(a=>Date.parse(a.episodeDate)>now&&scheduleStatusFor(a,entries)==="watching").sort((a,b)=>Date.parse(a.episodeDate)-Date.parse(b.episodeDate))[0];
 const nextStatus=malError||scheduleError||!!(airings?.length&&!weekAirings?.length)?"No se pudo actualizar el calendario.":!entries||!airings?"Cargando próximos episodios…":"Sin próximos episodios de Watching esta semana.";
 const tags=useMemo(()=>{const counts=new Map<string,{label:string;count:number}>();for(const p of publicPosts(posts))for(const t of new Set((p.tags??[]).map(orbitTag))){if(!t)continue;const old=counts.get(t);counts.set(t,{label:p.tags!.find(x=>orbitTag(x)===t)!.replace(/^#/,""),count:(old?.count??0)+1})}return [...counts].sort((a,b)=>b[1].count-a[1].count).slice(0,16)},[posts]);
 const progress=challenges.flatMap(c=>{const grouped=c.id==="90s-decade"||c.categories.some(x=>x.target!==undefined);return (grouped?c.categories.map(x=>({label:c.name+" · "+x.name,done:x.criteria.filter(k=>k.status==="completed").length,total:c.id==="90s-decade"?(({easy:15,medium:25,hard:35} as Record<string,number>)[x.name.split(" · ")[0].toLowerCase()]??x.target??x.criteria.length):x.target??x.criteria.length})): [{label:c.name,done:c.categories.reduce((n,x)=>n+x.criteria.filter(k=>k.status==="completed").length,0),total:c.categories.reduce((n,x)=>n+x.criteria.length,0)}]).filter(x=>x.total>0&&x.done<x.total)}).slice(0,4);
 const watched=lastWatched?.list_status?.num_episodes_watched??0,total=lastWatched?.node?.num_episodes??0;
 return <aside className="feed-orbit" aria-label="My Orbit">
 <section className="orbit-card"><h3><Tv size={15}/> In Orbit</h3><small>Last Watched</small>{lastWatched?.node?<a className="orbit-watching orbit-last-watched" href={"https://myanimelist.net/anime/"+lastWatched.node.id} title={lastWatched.node.title} target="_blank" rel="noopener noreferrer">{lastWatched.node.main_picture?.medium&&<img src={lastWatched.node.main_picture.medium} alt="" loading="lazy"/>}<div><strong>{lastWatched.node.title}</strong><small>Ep. {watched}/{total||"?"}</small>{total>0&&<progress max={total} value={Math.min(total,watched)}/>}</div></a>:<small>{malError?"MAL no disponible todavía":entries?"No episodes watched yet":"Cargando…"}</small>}{malError&&lastWatched&&<small role="status">No se pudo actualizar MAL.</small>}<ListenBrainzMusic/></section>
 {progress.length>0&&<section className="orbit-card"><h3><Trophy size={15}/> Challenges Progress</h3>{progress.map((p,i)=><button className="orbit-progress" key={i} onClick={()=>onNavigate("challenges")}><strong>{p.label}</strong><progress max={p.total} value={Math.min(p.total,p.done)}/><small>{p.done}/{p.total} · {Math.min(100,Math.round(p.done/p.total*100))}%</small></button>)}</section>}
 <section className="orbit-card"><h3><Hash size={15}/> Tag Galaxy</h3><div className="orbit-tags">{tags.map(([id,t])=><button key={id} aria-pressed={tag===id} onClick={()=>onTag(tag===id?"":id)}>#{t.label}</button>)}</div>{!tags.length&&<small>No tags yet.</small>}{tag&&<button className="orbit-link" onClick={()=>onTag("")}>Clear filter ×</button>}</section>
 <MiniAsk api={api} slug={slug}/>
 <section className="orbit-card"><h3><CalendarDays size={15}/> Next Episode</h3>{next?<button className="orbit-watching orbit-next-episode" onClick={()=>onNavigate("schedule")}><EpisodeCover key={next.imageVersionRoute??next.route} route={next.imageVersionRoute}/><span className="orbit-episode-copy"><strong>{next.title} · Ep. {next.episodeNumber}</strong><small>{new Intl.DateTimeFormat("es-AR",{timeZone:"America/Argentina/Buenos_Aires",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(next.episodeDate))} · {Math.ceil((Date.parse(next.episodeDate)-now)/3600000)} h</small></span></button>:<small>{nextStatus}</small>}<button className="orbit-link" onClick={()=>onNavigate("schedule")}>Ver Schedule ↗</button></section>
 </aside>;
}
