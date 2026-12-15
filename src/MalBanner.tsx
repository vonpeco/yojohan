import { useEffect, useState } from "react";
import { StatisticsIcon } from "./NavigationIcons";
import "./mal-banner.css";
type Entry = {node:{id:number;title?:string;main_picture?:{medium?:string;large?:string};num_episodes?:number;media_type?:string;average_episode_duration?:number};list_status?:{status?:string;score?:number;num_episodes_watched?:number;updated_at?:string}};
const statusLabels:Record<string,string>={watching:"Watching",completed:"Completed",on_hold:"On Hold",dropped:"Dropped",plan_to_watch:"Plan to Watch"};
function relativeUpdate(timestamp:number){
 const minutes=Math.max(0,Math.floor((Date.now()-timestamp)/60000));
 if(minutes===0)return "Just now";
 const [value,unit]=minutes<60?[minutes,"minute"] as const:minutes<1440?[Math.floor(minutes/60),"hour"] as const:[Math.floor(minutes/1440),"day"] as const;
 return new Intl.RelativeTimeFormat("en",{numeric:"always"}).format(-value,unit);
}
function RecentUpdates({entries}:{entries:Entry[]|null}){
 const recent=(entries??[]).flatMap(entry=>{
  const updated=Date.parse(entry.list_status?.updated_at??"");
  return Number.isFinite(updated)&&entry.node.title&&entry.list_status?.status?[{entry,updated}]:[];
 }).sort((a,b)=>b.updated-a.updated||a.entry.node.id-b.entry.node.id).slice(0,3);

 return <section className="mal-recent-updates" aria-label="Last Anime Updates">
  <div className="mal-recent-heading"><h2>Last Anime Updates</h2><a href="https://myanimelist.net/history/VonPeco" target="_blank" rel="noopener noreferrer">Anime History ↗</a></div>
  {recent.length===0&&<p className="mal-stats-note">No hay fechas de actualización disponibles en la lista de MAL.</p>}
  <div className="mal-recent-list">{recent.map(({entry,updated})=>{
   const {node,list_status:status}=entry;
   const watched=Math.max(0,status?.num_episodes_watched??0);
   const total=typeof node.num_episodes==="number"&&node.num_episodes>0?node.num_episodes:undefined;
   const picture=node.main_picture?.medium||node.main_picture?.large;
   return <article className="mal-recent-item" key={node.id}>
    <a className="mal-recent-cover" href={"https://myanimelist.net/anime/"+node.id} tabIndex={-1} aria-hidden="true" target="_blank" rel="noopener noreferrer">{picture?<img src={picture} alt="" loading="lazy"/>:<span/>}</a>
    <div className="mal-recent-body">
     <a className="mal-recent-title" href={"https://myanimelist.net/anime/"+node.id} target="_blank" rel="noopener noreferrer" title={node.title}>{node.title}</a>
     {total?<progress aria-label={node.title+" episode progress"} max={total} value={Math.min(watched,total)}/>:<div className="mal-recent-unknown" aria-label="Total episodes unknown"/>}
     <div className="mal-recent-meta"><span>{statusLabels[status?.status??""]??status?.status} <b>{watched}/{total??"?"}</b> · Scored {status?.score||"—"}</span><time dateTime={new Date(updated).toISOString()} title={new Date(updated).toLocaleString()}>{relativeUpdate(updated)}</time></div>
    </div>
   </article>
  })}</div>
 </section>;
}
export default function MalStatistics(){
 const [entries,setEntries]=useState<Entry[]|null>(null);
 const [error,setError]=useState(false);
 useEffect(()=>{const controller=new AbortController();async function load(){try{const all=new Map<number,Entry>();let offset=0;for(let page=0;page<100;page++){const response=await fetch("https://mal-awc2027.madcapsoru.workers.dev/api/animelist?user=VonPeco&offset="+offset,{signal:controller.signal});if(!response.ok)throw Error("MAL");const body=await response.json();if(!Array.isArray(body.data))throw Error("MAL");for(const item of body.data)all.set(item.node.id,item);if(!body.paging?.next){setEntries([...all.values()]);return;}if(!body.data.length)throw Error("MAL");offset+=body.data.length;}throw Error("MAL");}catch{if(!controller.signal.aborted)setError(true);}}void load();return()=>controller.abort();},[]);
 const statuses=[["watching","Watching","#8ac784"],["completed","Completed","#a575d9"],["on_hold","On Hold","#e5c16c"],["dropped","Dropped","#d66a8e"],["plan_to_watch","Plan to Watch","#8b8595"]] as const;
 const total=entries?.length??0;
 const counts=statuses.map(([key,label,color])=>({key,label,color,count:entries?.filter(e=>e.list_status?.status===key).length??0}));
 const episodes=entries?.reduce((n,e)=>n+(e.list_status?.num_episodes_watched||0),0)??0;
 const scores=(entries??[]).map(e=>e.list_status?.score||0).filter(n=>n>=1&&n<=10);
 const mean=scores.length?(scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(2):"—";
 const watchedEntries=(entries??[]).filter(e=>(e.list_status?.num_episodes_watched??0)>0);
 const durations=watchedEntries.filter(e=>(e.node.average_episode_duration??0)>0);
 const seconds=durations.reduce((n,e)=>n+(e.node.average_episode_duration??0)*(e.list_status?.num_episodes_watched??0),0);
 const formats=[["tv","TV"],["movie","Movie"],["ova","OVA"],["special","Special"],["ona","ONA"]] as const;
 const fmt=(n:number)=>n.toLocaleString("en-US");
 return <section className="mal-statistics">
  <header className="public-section-heading"><div><h2>Statistics</h2><p lang="en">My anime journey</p></div><StatisticsIcon size={22} aria-hidden="true"/></header><div className="mal-stats-actions"><a className="mal-stats-link" href="https://myanimelist.net/profile/VonPeco" target="_blank" rel="noopener noreferrer">MyAnimeList ↗</a></div>
  {error?<p role="alert" className="mal-stats-note">Estadísticas de MAL temporalmente no disponibles.</p>:!entries?<p role="status" className="mal-stats-note">Cargando estadísticas de MAL…</p>:<>
   <div className="mal-stat-overview">{[["Total Anime",fmt(total)],["Episodes",fmt(episodes)],["Mean Score",mean]].map(([label,value])=><div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
   <section className="mal-stats-card" aria-label="Anime Stats"><h3>Anime Stats</h3>
    <div className="mal-status-track" aria-hidden="true">{counts.map(s=><span key={s.key} style={{width:(total?s.count/total*100:0)+"%",background:s.color}}/>)}</div>
    <div className="mal-status-list">{counts.map(s=><div key={s.key}><i style={{background:s.color}}/><span>{s.label}</span><strong>{fmt(s.count)}</strong></div>)}</div>
    <div className="mal-days"><span>Estimated days watched</span><strong>{durations.length?(seconds/86400).toFixed(1):"—"}</strong></div>
    <p className="mal-stats-note">Estimated from episode duration × episodes watched. Duration available for {durations.length} of {watchedEntries.length} watched entries.</p>
   </section>
   <section className="mal-stats-card" aria-label="Formats"><h3>Formats</h3><div className="mal-format-overview">{formats.map(([key,label])=><div key={key}><strong>{fmt(entries.filter(e=>e.node.media_type===key).length)}</strong><span>{label}</span></div>)}</div></section>
   <RecentUpdates entries={entries}/>
   <section className="mal-stats-card" aria-label="Score distribution"><h3>Score distribution</h3><div className="mal-score-list">{Array.from({length:10},(_,i)=>10-i).map(score=>{const n=scores.filter(s=>s===score).length;return <div key={score}><span>{score}</span><div className="mal-score-track"><i style={{width:(scores.length?n/scores.length*100:0)+"%"}}/></div><b>{fmt(n)}</b></div>})}</div></section>
  </>}
 </section>;
}
