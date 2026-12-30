import {useEffect,useRef,useState} from "react";

export type PublicDetails={studios:string[];genres:string[];source:string;synopsis:string;episodes:number|null;date:string;rating:string;trailerId:string|null;stale:boolean};
const CACHE_KEY="yojohan:seasonal-public-detail:v1";
const TTL=6*60*60*1000, MAX=250;
type Cached={at:number;data:PublicDetails};
const memory=new Map<number,Cached>();
let hydrated=false, tail:Promise<unknown>=Promise.resolve(), nextRequest=0, blockedUntil=0;
const pending=new Map<number,Promise<PublicDetails>>();
const text=(v:unknown,max=500)=>typeof v==="string"?v.trim().slice(0,max):"";
const names=(v:unknown)=>Array.isArray(v)?v.map(x=>text(x?.name,100)).filter(Boolean).slice(0,30):[];
export function validTrailerId(value:unknown):string|null{return typeof value==="string"&&value.length===11&&/^[A-Za-z0-9_-]{11}$/.test(value)?value:null}
function parse(data:any,stale:boolean):PublicDetails{return {studios:names(data.studios),genres:names(data.genres),source:text(data.source),synopsis:text(data.synopsis,12000),episodes:Number.isSafeInteger(data.episodes)&&data.episodes>0?data.episodes:null,date:text(data.aired?.from,10),rating:text(data.rating),trailerId:validTrailerId(data.trailer?.youtubeId),stale}}
function hydrate(){if(hydrated)return;hydrated=true;try{const raw=JSON.parse(localStorage.getItem(CACHE_KEY)||"{}");for(const [id,v] of Object.entries(raw).slice(0,MAX)){const row=v as Cached;if(!/^\d+$/.test(id)||!Number.isFinite(row?.at)||Date.now()-row.at>TTL||row.at>Date.now()||!row.data||!Array.isArray(row.data.studios)||!Array.isArray(row.data.genres)||!Object.hasOwn(row.data,"trailerId"))continue;const d=row.data;memory.set(Number(id),{at:row.at,data:{...parse({...d,studios:d.studios.map(name=>({name})),genres:d.genres.map(name=>({name})),aired:{from:d.date},trailer:{youtubeId:d.trailerId}},d.stale===true)}})}}catch{/* optional public cache */}}
function store(id:number,data:PublicDetails){memory.delete(id);memory.set(id,{at:Date.now(),data});while(memory.size>MAX)memory.delete(memory.keys().next().value!);try{localStorage.setItem(CACHE_KEY,JSON.stringify(Object.fromEntries(memory)))}catch{/* keep in memory */}}
function get(id:number){hydrate();const cached=memory.get(id);return cached&&Date.now()-cached.at<(cached.data.stale?5*60*1000:TTL)?cached.data:undefined}
const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
function load(id:number,stillVisible:()=>boolean):Promise<PublicDetails>{
 const existing=get(id);if(existing)return Promise.resolve(existing);
 const running=pending.get(id);if(running)return running;
 const work=tail.catch(()=>{}).then(async()=>{
  if(!stillVisible())throw Error("not-visible");
  if(Date.now()<blockedUntil)throw Error("rate-limited");
  await sleep(Math.max(0,nextRequest-Date.now()));
  if(!stillVisible())throw Error("not-visible");
  nextRequest=Date.now()+1800;
  const ac=new AbortController();const timer=setTimeout(()=>ac.abort(),15000);
  try{
   const response=await fetch("https://jikan.lucashdo.com/v1/anime/"+id,{signal:ac.signal});
   if(response.status===429||response.status===503){const seconds=Number(response.headers.get("Retry-After"));blockedUntil=Date.now()+Math.max(60,Number.isFinite(seconds)?seconds:60)*1000;throw Error("rate-limited")}
   if(!response.ok)throw Error("unavailable");
   const result=await response.json();if(result?.data?.malId!==id)throw Error("invalid-detail");
   const data=parse(result.data,result.meta?.stale===true);store(id,data);return data;
  }finally{clearTimeout(timer)}
 });
 tail=work.catch(()=>{});pending.set(id,work);void work.finally(()=>pending.delete(id)).catch(()=>{});return work;
}
export function useSeasonalDetails(id:number,eager=false){
 const ref=useRef<HTMLElement|null>(null),[visible,setVisible]=useState(false),[data,setData]=useState(()=>get(id)),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 const active=useRef(false);
 useEffect(()=>{const el=ref.current;if(!el)return;const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting),{rootMargin:"160px"});observer.observe(el);return()=>observer.disconnect()},[]);
 useEffect(()=>{active.current=visible||eager;if(!active.current||data)return;let current=true;setFailed(false);load(id,()=>active.current).then(result=>{if(current)setData(result)}).catch(error=>{if(current&&error?.message!=="not-visible")setFailed(true)});return()=>{current=false;active.current=false}},[id,visible,eager,retry,data]);
 return {ref,data,failed,retry:()=>setRetry(n=>n+1)};
}
