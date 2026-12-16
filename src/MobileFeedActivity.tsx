import {useEffect,useState} from "react";
import {Heart,MessageCircle} from "lucide-react";
import type {FeedPost} from "./AnimeFeed";

type Activity={id:string;label:string;likes:number|null;comments:number|null};
async function count(url:string,signal:AbortSignal){
 try{
  const response=await fetch(url,{signal,cache:"no-store"});
  if(!response.ok)return null;
  const data=await response.json();
  return Number.isSafeInteger(data.count)&&data.count>=0?data.count as number:null;
 }catch{return null;}
}
export default function MobileFeedActivity({api,slug,posts,onPost}:{api:string;slug:string;posts:FeedPost[];onPost:(id:string)=>void}){
 const [rows,setRows]=useState<Activity[]|null>(null);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  const latest=posts.filter(p=>p.visibility!=="private"&&!p.draft).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,10);
  let visitor="";
  try{visitor=localStorage.getItem("feed-like-visitor")||crypto.randomUUID();if(!/^[a-f0-9-]{36}$/.test(visitor))visitor=crypto.randomUUID();localStorage.setItem("feed-like-visitor",visitor);}catch{}
  setRows(null);
  void (async()=>{
   const result:Activity[]=[];
   for(const post of latest){
    if(controller.signal.aborted)return;
    const params=new URLSearchParams({slug,post:post.id});
    const [likes,comments]=await Promise.all([visitor?count(api+"/api/likes?"+params+"&visitor="+encodeURIComponent(visitor),controller.signal):Promise.resolve(null),count(api+"/api/comments?"+params,controller.signal)]);
    result.push({id:post.id,label:post.animeTitle||(!post.spoiler?post.text.slice(0,90):"Publicación con spoiler")||"Publicación",likes,comments});
   }
   if(!controller.signal.aborted)setRows(result);
  })();
  return()=>controller.abort();
 },[api,slug,posts,revision]);
 const active=rows?.filter(r=>(r.likes??0)>0||(r.comments??0)>0)??[];
 return <section aria-label="Actividad reciente" className="mobile-feed-activity">
  <div className="mobile-activity-title"><strong>Actividad reciente</strong><button type="button" onClick={()=>setRevision(n=>n+1)} disabled={!rows}>Actualizar</button></div>
  <small>Likes y comentarios públicos de hasta 10 publicaciones recientes.</small>
  {!rows?<p role="status">Consultando actividad…</p>:<>{!active.length&&<p>{rows.some(r=>r.likes===null||r.comments===null)?"No se pudo consultar toda la actividad.":"Todavía no hay actividad."}</p>}
  {active.map(r=><button type="button" className="mobile-activity-row" key={r.id} onClick={()=>onPost(r.id)}><span>{r.label}</span><small><Heart size={13}/> {r.likes??"—"} <MessageCircle size={13}/> {r.comments??"—"}</small></button>)}
  {active.length>0&&rows.some(r=>r.likes===null||r.comments===null)&&<small>Algunos recuentos no están disponibles.</small>}</>}
 </section>;
}
