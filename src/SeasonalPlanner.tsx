import {useCallback,useEffect,useRef,useState} from "react";
import type {CSSProperties} from "react";
import {CalendarRange,Download,Upload,LayoutGrid,List,Heart,Play} from "lucide-react";
import "./seasonal-planner.css";
import {parseSyncCode} from "./cloudSync.js";
import {syncPlanner} from "./plannerSync.js";
import {useSeasonalDetails} from "./seasonalDetails";

const SEASONS=["winter","spring","summer","fall"] as const;
type Season=typeof SEASONS[number];
type Choice="planning"|"considering"|"skipping";
type Anime={id:number;title:string;cover:string;type:string;episodes:number|null;studios:string;source:string;synopsis:string;date:string;genres:string;continuing?:boolean;members?:number};
type Saved={anime:Anime;choice:Choice;year:number;season:Season};
type SavedMap=Record<string,Saved>;
const KEY="yojohan:seasonal-planner:v1";
const choices:Record<Choice,string>={planning:"Plan to Watch",considering:"Considering",skipping:"Not Interested"};
const validChoice=(v:unknown):v is Choice=>v==="planning"||v==="considering"||v==="skipping";
const label=(v:string)=>v.charAt(0).toUpperCase()+v.slice(1);
function seasonAt(offset=0){const d=new Date(),n=Math.floor(d.getMonth()/3)+offset;return {year:d.getFullYear()+Math.floor(n/4),season:SEASONS[n%4]}}
function safeCover(v:unknown){if(typeof v!=="string")return "";try{const u=new URL(v);return u.protocol==="https:"&&u.hostname==="cdn.myanimelist.net"&&!u.username&&!u.password?u.href:""}catch{return ""}}
const str=(v:unknown,max=500)=>typeof v==="string"?v.slice(0,max):"";
function decode(raw:unknown):SavedMap{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid planner data");
 const result:SavedMap={};
 for(const [key,v] of Object.entries(raw)){
  if(!v||typeof v!=="object")throw Error("Invalid entry");
  const item=v as Saved,a=item.anime;
  if(!a||!Number.isSafeInteger(a.id)||a.id<=0||!validChoice(item.choice)||!SEASONS.includes(item.season)||!Number.isInteger(item.year)||item.year<1960||item.year>2100||key!==item.year+"-"+item.season+"-"+a.id)throw Error("Invalid planner entry");
  result[key]={choice:item.choice,year:item.year,season:item.season,anime:{id:a.id,title:str(a.title)||"Anime "+a.id,cover:safeCover(a.cover),type:str(a.type),episodes:Number.isInteger(a.episodes)&&Number(a.episodes)>0?a.episodes:null,studios:str(a.studios),source:str(a.source),synopsis:str(a.synopsis,3000),date:str(a.date),genres:str(a.genres),...(a.continuing===true?{continuing:true}:{})}};
 }
 return result;
}
type LocalState={selections:SavedMap;baseline:SavedMap;version:number};
function readState(key:string):LocalState{
 const raw=localStorage.getItem(key);
 if(!raw)return {selections:{},baseline:{},version:0};
 const value=JSON.parse(raw);
 if(key===KEY)return {selections:decode(value),baseline:{},version:0};
 if(!Number.isSafeInteger(value.version)||value.version<0)throw Error("Invalid planner version");
 return {selections:decode(value.selections),baseline:decode(value.baseline),version:value.version};
}
function readChoices(key:string){try{return readState(key).selections}catch{return {}}}
// The catalog can return either compact dates or ISO dates, including partial dates.
function edgeDate(v:unknown){if(typeof v!=="string")return "";let value=v;if(/^\d{8}$/.test(v)){const y=v.slice(0,4),m=v.slice(4,6),d=v.slice(6,8);value=m==="00"?y:d==="00"?y+"-"+m:y+"-"+m+"-"+d}return Number.isFinite(releaseKey(value))?value:""}
function mapAnime(a:any):Anime{return {id:a.malId,title:str(a.title)||"Anime "+a.malId,cover:safeCover(a.imageUrl),type:str(a.type),episodes:Number.isInteger(a.episodes)&&a.episodes>0?a.episodes:null,studios:"",source:"",synopsis:"",date:edgeDate(a.startDate),genres:"",...(Number.isSafeInteger(a.members)&&a.members>0?{members:a.members}:{}),...(a.continuing===true?{continuing:true}:{})}}
const EDGE="https://jikan.lucashdo.com/v1";
const GROUPS=["TV","ONA","Movie","Special","Leftovers","Other"] as const;
function groupOf(a:Anime){return a.continuing===true?"Leftovers":a.type==="TV Special"?"Special":GROUPS.includes(a.type as typeof GROUPS[number])?a.type:"Other"}
const VIEW_KEY=KEY+":layout";
const SORT_KEY=KEY+":sort";
const SORT_OPTIONS={
 format:"By format",
 release:"Release date",
 title:"Title (A–Z)",
 popularity:"Popularity (MAL)",
 episodes:"Episode count",
 status:"Selection status"
} as const;
type SortOrder=keyof typeof SORT_OPTIONS;
function initialSort():SortOrder{try{const value=localStorage.getItem(SORT_KEY);if(value&&Object.hasOwn(SORT_OPTIONS,value))return value as SortOrder}catch{/* display preference only */}return "format"}
// Exact dates first within a month; month/year-only estimates follow confirmed dates.
// Missing or malformed dates always go last.
function releaseKey(value:string){
 const match=/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
 if(!match)return Infinity;
 const year=Number(match[1]),month=match[2]?Number(match[2]):13,day=match[3]?Number(match[3]):32;
 if(match[2]&&(month<1||month>12)||match[3]&&(day<1||day>31))return Infinity;
 if(match[3]){const date=new Date(value+"T00:00:00Z");if(Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==value)return Infinity}
 return year*10000+month*100+day;
}
// Keep the most precise valid date; ties favor the caller's freshest source.
function bestPremiereDate(...values:(string|undefined)[]){let best="";for(const raw of values){const date=edgeDate(raw);if(date.length>best.length)best=date}return best}
const statusOrder:Record<Choice,number>={planning:0,considering:1,skipping:2};
function compareAnime(a:Anime,b:Anime,sort:SortOrder,choice:(anime:Anime)=>Choice|undefined){
 const title=()=>a.title.localeCompare(b.title,"en",{sensitivity:"base",numeric:true})||a.id-b.id;
 switch(sort){
  case "release":return releaseKey(a.date)-releaseKey(b.date)||title();
  case "popularity":return (b.members??-1)-(a.members??-1)||title();
  case "episodes":return (b.episodes??-1)-(a.episodes??-1)||title();
  case "status":return (statusOrder[choice(a) as Choice]??3)-(statusOrder[choice(b) as Choice]??3)||title();
  default:return title();
 }
}
function initialLayout(){try{return localStorage.getItem(VIEW_KEY)==="list"?"list":"grid"}catch{return "grid"}}

function displayDate(value:string){if(!/^\d{4}(?:-\d{2})?(?:-\d{2})?$/.test(value))return "TBA";if(value.length===4)return value;const d=new Date(value+(value.length===7?"-01":"")+"T00:00:00Z");if(Number.isNaN(d.getTime()))return "TBA";return new Intl.DateTimeFormat("en-US",{month:"long",...(value.length===10?{day:"numeric"} as const:{}),year:"numeric",timeZone:"UTC"}).format(d)}
function SeasonalCard({anime:a,layout,choice,rank,disabled,saving,saveFailed,syncBusy,onRefresh,onChange,onDate,fetchDate}:{anime:Anime;layout:"list"|"grid";choice:string;rank?:number;disabled:boolean;saving:boolean;saveFailed:boolean;syncBusy:boolean;onRefresh:()=>void;onChange:(value:string)=>void;onDate:(id:number,date:string)=>void;fetchDate:boolean}){
 const {ref,data,failed,retry}=useSeasonalDetails(a.id,fetchDate);
 useEffect(()=>{if(data?.date)onDate(a.id,data.date)},[a.id,data?.date,onDate]);
 const modal=useRef<HTMLDialogElement>(null),trailerModal=useRef<HTMLDialogElement>(null);
 const [playingTrailer,setPlayingTrailer]=useState(false);
 const trailerId=data?.trailerId;
 function showTrailer(){if(!trailerId||!trailerModal.current)return;trailerModal.current.showModal();setPlayingTrailer(true)}
 const studio=data?.studios.join(", ")||a.studios;
 const genres=data?.genres.length?data.genres:a.genres.split(",").map(g=>g.trim()).filter(Boolean);
 const synopsis=data?.synopsis||a.synopsis,source=data?.source||a.source,date=bestPremiereDate(a.date,data?.date),episodes=data?.episodes??a.episodes;
 const url="https://myanimelist.net/anime/"+a.id;
 const title=<a className="seasonal-title" title={a.title} href={url} target="_blank" rel="noopener noreferrer">{a.title}</a>;
 const detailsButton=<button type="button" className="seasonal-more" onClick={()=>modal.current?.showModal()}>Details</button>;
 return <article ref={ref} className="seasonal-card" data-choice={choice} aria-busy={saving}>
  <div className="seasonal-cover">{a.cover?<img src={a.cover} alt="" loading="lazy"/>:null}{layout==="grid"&&<div className="seasonal-cover-label">{title}<p title={studio}>{studio||"Studio TBA"}</p></div>}</div>
  <div className="seasonal-info">
   {layout==="list"&&<div className="seasonal-list-title">{title}<p>{studio||"Studio TBA"}</p></div>}
   <div className="seasonal-card-heading">{trailerId&&<div className="seasonal-trailer-slot"><div className="seasonal-trailer-reveal"><button type="button" className="seasonal-trailer-preview" style={{"--trailer-thumbnail":`url("https://i.ytimg.com/vi/${trailerId}/mqdefault.jpg")`} as CSSProperties} aria-label={"Play trailer for "+a.title} title="Play trailer" onClick={showTrailer}><span className="seasonal-trailer-icon"><Play size={16} fill="currentColor" aria-hidden="true"/></span><span className="seasonal-trailer-label">Trailer</span></button></div></div>}
   <div className="seasonal-card-meta"><div><p className="seasonal-air-label">{a.continuing?"Continuing": "Premiere"}</p><p className="seasonal-date">{layout==="grid"?displayDate(date):date||"TBA"}</p></div>{rank!==undefined&&<span className="seasonal-popularity" title="Popularity within this season group (MAL members)"><Heart size={14} aria-hidden="true"/> #{rank}</span>}</div></div>
   <p className="seasonal-source">{a.type} · {episodes?episodes+" eps":"Episodes TBA"}{source?" · "+source:""}</p>
   <div className="seasonal-synopsis">{synopsis|| (failed?"Details unavailable.":data?"Synopsis TBA.":"Loading details…")}</div>
   {saving&&<p className="seasonal-save-status" role="status">Saving choice…</p>}{saveFailed&&<div className="seasonal-save-status" role="alert"><span>Save not confirmed.</span><button type="button" disabled={syncBusy} onClick={onRefresh}>Sync choices</button></div>}
   <div className="seasonal-card-footer"><div className="seasonal-genres">{genres.slice(0,3).map(g=><span key={g}>{g}</span>)}</div><div className="seasonal-actions"><select disabled={disabled} aria-label={"Selection for "+a.title} value={choice} onChange={e=>onChange(e.target.value)}><option value="">Not selected</option>{Object.entries(choices).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select>{detailsButton}</div></div>
  </div>
  <dialog ref={modal} className="seasonal-detail-dialog" aria-label={"Details for "+a.title}><div className="seasonal-dialog-heading"><h3>{a.title}</h3><button type="button" onClick={()=>modal.current?.close()}>Close</button></div><p>{displayDate(date)} · {a.type} · {episodes?episodes+" episodes":"Episodes TBA"}</p><p>Studio: {studio||"TBA"} · Source: {source||"TBA"}</p>{genres.length>0&&<p>Genres: {genres.join(", ")}</p>}{data?.rating&&<p>Rating: {data.rating}</p>}{data?.stale&&<p>Cached details</p>}<p className="seasonal-full-synopsis">{synopsis||(failed?"Details unavailable.":data?"Synopsis TBA.":"Loading details…")}</p>{failed&&<button type="button" onClick={retry}>Retry details</button>}<a href={url} target="_blank" rel="noopener noreferrer">View on MyAnimeList</a></dialog>
  {trailerId&&<dialog ref={trailerModal} className="seasonal-detail-dialog seasonal-trailer-dialog" aria-label={"Trailer for "+a.title} onClose={()=>setPlayingTrailer(false)}><div className="seasonal-dialog-heading"><h3>{a.title}</h3><button type="button" onClick={()=>trailerModal.current?.close()}>Close</button></div>{playingTrailer&&<iframe className="seasonal-trailer-player" title={"YouTube trailer for "+a.title} src={"https://www.youtube-nocookie.com/embed/"+trailerId+"?autoplay=1&playsinline=1"} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>}<a href={"https://www.youtube.com/watch?v="+trailerId} target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a></dialog>}
 </article>
}

function publicChoices(saved:SavedMap){return Object.fromEntries(Object.entries(saved).map(([key,{anime:a,choice,year,season}])=>[key,{anime:{id:a.id,title:a.title,cover:a.cover,type:a.type,episodes:a.episodes,date:a.date,...(a.continuing===true?{continuing:true}:{})},choice,year,season}]))}
export type PlannerAccountStorage={selections:unknown;saveBatch:(changes:Record<string,Saved|null>)=>Promise<void>;refresh:()=>Promise<void>;importChoices?:(selections:SavedMap)=>Promise<void>};
export default function SeasonalPlanner({privateMode=false,syncCode="",api="",accountStorage,published,onPublish,ownerAccess,onRecover,onPendingChange}:{privateMode?:boolean;syncCode?:string;api?:string;accountStorage?:PlannerAccountStorage;published?:unknown;onPublish?:(value:unknown)=>Promise<void>;ownerAccess?:"opening"|"locked"|"ready";onRecover?:()=>void;onPendingChange?:(pending:boolean)=>void}={}){
 const accountMode=!!accountStorage;
 const publicMode=!accountMode&&!privateMode&&published!==undefined&&published!==null;
 let publicSaved:SavedMap|null=null;
 if(publicMode){try{publicSaved=decode(published)}catch{/* Never show unrelated browser choices as the owner’s. */}}
 let accountChoices:SavedMap|null=null;
 if(accountStorage){try{accountChoices=decode(accountStorage.selections)}catch{/* fail closed; never substitute local choices */}}
 const key=privateMode?KEY+":private:"+(parseSyncCode(syncCode)?.id??"local"):KEY;
 const ready=!accountMode&&privateMode&&!!parseSyncCode(syncCode)&&!!api;
 const [syncBusy,setSyncBusy]=useState(false),[syncStatus,setSyncStatus]=useState(""),[conflict,setConflict]=useState(false);
 const syncing=useRef(false),lastAttempt=useRef<string|null>(null);
 const [initialSeason]=useState(()=>seasonAt());
 const [year,setYear]=useState(initialSeason.year),[season,setSeason]=useState<Season>(initialSeason.season);
 const [localSaved,setSaved]=useState<SavedMap>(()=>accountMode||publicMode?{}:readChoices(key));
 const saved=accountMode?(accountChoices??{}):publicMode?(publicSaved??{}):localSaved;
 const browserChoices=accountMode?readChoices(KEY):{};
 const missingBrowser=Object.keys(browserChoices).filter(id=>!Object.hasOwn(accountChoices??{},id)).length;
 const conflictingBrowser=Object.entries(browserChoices).filter(([id,v])=>accountChoices?.[id]&&accountChoices[id].choice!==v.choice).length;
 const [accountBlocked,setAccountBlocked]=useState(false);
 const [pendingChoices,setPendingChoices]=useState<Record<string,Saved|null>>({});
 const pendingCount=Object.keys(pendingChoices).length,hasPending=pendingCount>0;
 const accountStorageRef=useRef(accountStorage);accountStorageRef.current=accountStorage;
 const accountAvailable=!!accountChoices;
 const displayedSaved={...saved};
 if(accountMode)for(const [id,value] of Object.entries(pendingChoices)){if(value===null)delete displayedSaved[id];else displayedSaved[id]=value;}
 useEffect(()=>{onPendingChange?.(hasPending);},[hasPending,onPendingChange]);
 useEffect(()=>{
  if(!hasPending)return;
  const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=""};
  window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn)
 },[hasPending]);
 const [catalog,setCatalog]=useState<Anime[]>([]),[stale,setStale]=useState(false);
 const [detailDates,setDetailDates]=useState<Record<number,string>>({});
 const onDate=useCallback((id:number,value:string)=>{const date=edgeDate(value);if(date)setDetailDates(prev=>prev[id]===date?prev:{...prev,[id]:date})},[]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [retry,setRetry]=useState(0),[view,setView]=useState<"all"|"selected">("selected"),[filter,setFilter]=useState<"all"|Choice>("all");
 const [query,setQuery]=useState("");
 const [layout,setLayout]=useState<"list"|"grid">(initialLayout);
 const [format,setFormat]=useState("All");
 const [sort,setSort]=useState<SortOrder>(initialSort);
 function chooseSort(value:SortOrder){setSort(value);try{localStorage.setItem(SORT_KEY,value)}catch{/* display preference only */}}
 function chooseLayout(value:"list"|"grid"){setLayout(value);try{localStorage.setItem(VIEW_KEY,value)}catch{/* layout preference only */}}
 const prefix=year+"-"+season+"-";
 useEffect(()=>{
  if(accountMode||publicMode)return;
  const listener=(e:StorageEvent)=>{if(e.key===key)setSaved(readChoices(key))};
  window.addEventListener("storage",listener);return()=>window.removeEventListener("storage",listener)
 },[key,accountMode,publicMode]);
 useEffect(()=>{
  if(view!=="all")return;
  const ac=new AbortController();setLoading(true);setError("");setCatalog([]);setStale(false);
  async function load(){try{
   const res=await fetch(EDGE+"/seasons/"+year+"/"+season,{signal:ac.signal});
   if(!res.ok)throw Error(res.status===429?"Too many requests. Try again in a minute.":"Season catalog unavailable.");
   const data=await res.json();if(!Array.isArray(data.data))throw Error("Invalid catalog response.");
   if(!ac.signal.aborted){setCatalog([...new Map<number,Anime>(data.data.filter((x:any)=>Number.isSafeInteger(x?.malId)&&x.malId>0&&["TV","ONA","Movie","Special","TV Special"].includes(x.type)).map((x:any)=>[x.malId,mapAnime(x)])).values()]);setStale(data.meta?.stale===true)}
  }catch(e){if(!ac.signal.aborted)setError(e instanceof TypeError?"Could not connect to Jikan-Edge. Your selections are safe.":e instanceof Error?e.message:"Catalog unavailable.")}
  finally{if(!ac.signal.aborted)setLoading(false)}
  }void load();return()=>ac.abort();
 },[year,season,retry,view]);
 function persist(value:SavedMap){try{
  if(accountMode||publicMode||syncing.current)return false;
  const current=readState(key);
  localStorage.setItem(key,JSON.stringify(privateMode?{...current,selections:value}:value));
  setSaved(value);setNotice("");return true
 }catch{setNotice("Could not save changes. Existing planner data was not replaced.");return false}}
 async function sync(prefer?:"local"|"remote"){
  if(!ready||syncing.current)return;
  syncing.current=true;setSyncBusy(true);setSyncStatus("Syncing encrypted selections…");setConflict(false);
  try{
   const raw=localStorage.getItem(key),local=readState(key);
   const result=await syncPlanner({api,code:syncCode,local,decode,prefer});
   if(result.conflicts.length){setConflict(true);setSyncStatus("Conflicting choices on "+result.conflicts.length+" title(s). Choose which device to prefer for those titles only.");return}
   if(localStorage.getItem(key)!==raw)throw Error("Selections changed during sync. Please retry.");
   const updated={selections:result.selections,baseline:result.selections,version:result.version};
   localStorage.setItem(key,JSON.stringify(updated));
   lastAttempt.current=JSON.stringify(updated.selections);
   setSaved(updated.selections);setSyncStatus("Encrypted choices synced · version "+result.version);
  }catch(e){setSyncStatus(e instanceof Error?e.message:"Sync failed. Local choices preserved.")}
  finally{syncing.current=false;setSyncBusy(false)}
 }
 useEffect(()=>{
  if(!ready)return;
  const fingerprint=JSON.stringify(saved);
  if(lastAttempt.current===fingerprint)return;
  const timer=window.setTimeout(()=>{lastAttempt.current=fingerprint;void sync()},700);
  return()=>window.clearTimeout(timer)
 },[saved,ready]);
 async function refreshAccount(){
  if(!accountStorage||syncing.current)return;
  syncing.current=true;setSyncBusy(true);
  try{await accountStorage.refresh();setAccountBlocked(false);setNotice("Choices refreshed.")}
  catch{setNotice("Could not refresh choices.")}
  finally{syncing.current=false;setSyncBusy(false)}
 }
 // Accept clicks while a write is in flight; coalesce the newest choice per title.
 // Only the next batch is transmitted, using the latest confirmed account revision.
 useEffect(()=>{
  if(!accountMode||!accountAvailable||accountBlocked||syncBusy||!hasPending)return;
  const timer=window.setTimeout(()=>{
   const storage=accountStorageRef.current;
   if(!storage||syncing.current)return;
   const batch=Object.fromEntries(Object.entries(pendingChoices).slice(0,100));
   syncing.current=true;setSyncBusy(true);setNotice("");
   void (async()=>{
    try{
     await storage.saveBatch(batch);
     setPendingChoices(previous=>{const next={...previous};for(const [id,value] of Object.entries(batch))if(Object.hasOwn(next,id)&&next[id]===value)delete next[id];return next});
     setNotice("Saved to your account.");
    }catch{
     setAccountBlocked(true);setNotice("Choices not confirmed. Sync choices to retry pending changes.");
    }finally{syncing.current=false;setSyncBusy(false)}
   })();
  },180);
  return()=>window.clearTimeout(timer);
 },[accountMode,accountAvailable,accountBlocked,syncBusy,hasPending,pendingChoices]);
 function change(a:Anime,value:string){
  if(publicMode)return;
  if(accountStorage){
   if(!accountChoices)return;
   const id=prefix+a.id;
   if((displayedSaved[id]?.choice||"")===value)return;
   const entry=validChoice(value)?{anime:a,choice:value,year,season}:null;
   setPendingChoices(previous=>({...previous,[id]:entry}));
   onPendingChange?.(true);
   return;
  }
  try{const updated={...readState(key).selections},id=prefix+a.id;if(validChoice(value))updated[id]={anime:a,choice:value,year,season};else delete updated[id];persist(updated)}
  catch{setNotice("Stored choices could not be read. No changes saved.")}
 }
 function selectSeason(y:number,s:Season){setYear(y);setSeason(s);setQuery("");setFilter("all");setFormat("All")}
 function backup(){const blob=new Blob([JSON.stringify({version:1,selections:saved},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="yojohan-seasonal-planner.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 async function importAccountChoices(incoming:SavedMap){
  if(!accountStorage?.importChoices||!accountChoices||accountBlocked||syncing.current||hasPending)return;
  const missing=Object.fromEntries(Object.entries(incoming).filter(([id])=>!Object.hasOwn(accountChoices!,id)));
  const conflicts=Object.entries(incoming).filter(([id,v])=>accountChoices![id]&&accountChoices![id].choice!==v.choice).length;
  if(!Object.keys(missing).length){setNotice("No missing choices. Existing account selections preserved."+(conflicts?" "+conflicts+" different statuses kept in the account.":""));return;}
  if(!window.confirm("Import "+Object.keys(missing).length+" missing choices into your account? Existing choices stay unchanged."))return;
  syncing.current=true;setSyncBusy(true);setNotice("");
  try{await accountStorage.importChoices(missing);setNotice("Missing choices imported. Existing account selections preserved."+(conflicts?" "+conflicts+" different statuses kept in the account.":""));}
  catch{setAccountBlocked(true);setNotice("Import not confirmed. Refresh account choices before retrying. Your backup remains intact.");}
  finally{syncing.current=false;setSyncBusy(false);}
 }
 async function restore(file?:File){if(!file||publicMode||syncing.current)return;try{if(file.size>5_000_000)throw Error();const data=JSON.parse(await file.text());if(data.version!==1)throw Error();const incoming=decode(data.selections);if(accountMode){await importAccountChoices(incoming);return;}if(persist({...readState(key).selections,...incoming}))setNotice("Selections imported. Other saved selections were preserved.")}catch{setNotice("Invalid planner backup. No selections changed.")}}
 const selected=Object.entries(displayedSaved).filter(([k])=>k.startsWith(prefix)).map(([,v])=>v);
 const interested=selected.filter(v=>v.choice==="planning"||v.choice==="considering");
 const filtered=(view==="selected"?interested.map(v=>{const current=catalog.find(a=>a.id===v.anime.id);return {...(current??v.anime),date:bestPremiereDate(current?.date,detailDates[v.anime.id],v.anime.date),episodes:current?.episodes??v.anime.episodes}}):catalog.map(a=>({...a,date:bestPremiereDate(a.date,detailDates[a.id])}))).filter(a=>(!query||[a.title,a.studios,a.genres].join(" ").toLowerCase().includes(query.toLowerCase()))&&(filter==="all"||displayedSaved[prefix+a.id]?.choice===filter));
 const groups=GROUPS.map(name=>({name,items:filtered.filter(a=>groupOf(a)===name)})).filter(g=>g.items.length>0);
 const visibleGroups=groups.filter(g=>format==="All"||g.name===format);
 const sortedItems=sort==="format"?[]:filtered.filter(a=>format==="All"||groupOf(a)===format).sort((a,b)=>compareAnime(a,b,sort,item=>displayedSaved[prefix+item.id]?.choice));
 const rank=new Map<number,number>();for(const group of GROUPS){catalog.filter(a=>groupOf(a)===group&&a.members!==undefined).sort((a,b)=>b.members!-a.members!).forEach((a,i)=>rank.set(a.id,i+1))}
 function renderCard(a:Anime){const id=prefix+a.id,pending=Object.hasOwn(pendingChoices,id);return <SeasonalCard key={a.id} anime={a} layout={layout} choice={displayedSaved[id]?.choice||""} rank={rank.get(a.id)} onDate={onDate} fetchDate={view==="selected"&&sort==="release"&&a.date.length<10} disabled={publicMode||(!accountMode&&syncBusy)||accountMode&&!accountChoices} saving={pending&&!accountBlocked} saveFailed={pending&&accountBlocked} syncBusy={syncBusy} onRefresh={()=>void refreshAccount()} onChange={value=>change(a,value)}/>}


 return <section className="seasonal-planner">
 <header className="public-section-heading"><div><h2>Seasonal Planner</h2><p>Discover your next season</p></div><CalendarRange size={22} aria-hidden="true"/></header>
 {(ownerAccess||onPublish)&&<div className="seasonal-controls">{(onPublish||ownerAccess)&&<button type="button" disabled={!onPublish||syncBusy||!accountChoices||accountBlocked||hasPending} onClick={()=>{if(!accountChoices||syncing.current||!onPublish||hasPending)return;syncing.current=true;setSyncBusy(true);setNotice("");void onPublish(publicChoices(accountChoices)).then(()=>setNotice("Public planner updated.")).catch(()=>setNotice("Publication not confirmed. Private choices preserved. Reload before retrying.")).finally(()=>{syncing.current=false;setSyncBusy(false)});}}>Publish choices</button>}{ownerAccess==="locked"&&<><span role="status">Google connected. Open your saved account choices to publish. Browser-only choices are not included.</span><button type="button" onClick={onRecover}>Recuperar acceso</button></>}{ownerAccess==="opening"&&<span role="status">Opening saved account choices…</span>}{ownerAccess==="ready"&&<span>Publishes all saved seasons.</span>}</div>}
 <div className="seasonal-controls">
  <label>Season<select aria-label="Season" value={season} onChange={e=>selectSeason(year,e.target.value as Season)}>{SEASONS.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
  <label>Year<input aria-label="Year" type="number" min="1960" max="2100" value={year} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=1960&&n<=2100)selectSeason(n,season)}}/></label>
  <button onClick={()=>{const s=seasonAt(1);selectSeason(s.year,s.season)}} type="button">Next season</button>
 </div>
 <div className="seasonal-summary">{Object.entries(choices).map(([key,name])=><div key={key}><strong>{selected.filter(e=>e.choice===key).length}</strong><span>{name}</span></div>)}</div>
 <div className="seasonal-controls"><button type="button" aria-pressed={view==="all"} onClick={()=>{setView("all");setFilter("all");setFormat("All")}}>Browse</button><button type="button" aria-pressed={view==="selected"} onClick={()=>{setView("selected");setFilter("all");setFormat("All")}}>{publicMode?"VonPeco’s selection":"My selection"} ({interested.length})</button>
 <select aria-label="Filter selection" value={filter} onChange={e=>{setFilter(e.target.value as "all"|Choice);setFormat("All")}}><option value="all">All statuses</option>{Object.entries(choices).filter(([v])=>view==="all"||v!=="skipping").map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
 <select aria-label="Sort by" title="Sort by" value={sort} onChange={e=>chooseSort(e.target.value as SortOrder)}>{Object.entries(SORT_OPTIONS).map(([value,name])=><option key={value} value={value}>{name}</option>)}</select>
  <input aria-label="Search visible anime" placeholder="Search seasonal titles" value={query} onChange={e=>{setQuery(e.target.value);setFormat("All")}}/></div>
 <p className="seasonal-note">{accountMode?"Your selections are saved to your account. Publish choices to update the public planner. MyAnimeList is never modified.":publicMode?"VonPeco’s published selections · read-only.":privateMode?(ready?"Private selections sync in an independent encrypted record using your existing workspace code. Never published or sent to MAL.":"Private selections stored locally. Configure your workspace sync code in Settings to enable encrypted sync."):"Visitor selections are local to this browser only. To sync your own selections, open the private planner."} Catalog via <a href="https://jikan.lucashdo.com/" target="_blank" rel="noopener noreferrer">Jikan-Edge</a>. TV, ONA, movies and specials are shown; OVA and unknown formats are excluded because the compact catalog has no age rating. Public details load as cards come into view. Missing data is left unspecified.</p>
 {accountMode&&<div className="seasonal-controls"><button type="button" disabled={syncBusy} onClick={()=>void refreshAccount()}>Sync choices</button>{!accountChoices&&<span role="alert">Account choices could not be read. No changes saved.</span>}{hasPending&&<span role={accountBlocked?"alert":"status"}>{pendingCount} {pendingCount===1?"choice":"choices"} {accountBlocked?"not confirmed · Sync choices to retry":"pending save"}</span>}</div>}{publicMode&&!publicSaved&&<p role="alert">Published choices could not be read.</p>}
 {privateMode&&!accountMode&&<div className="seasonal-controls"><button type="button" disabled={!ready||syncBusy} onClick={()=>void sync()}>Sync choices</button>{syncStatus&&<span role="status" className="seasonal-note">{syncStatus}</span>}{conflict&&<><button type="button" disabled={syncBusy} onClick={()=>void sync("local")}>Prefer this device for conflicts</button><button type="button" disabled={syncBusy} onClick={()=>void sync("remote")}>Prefer cloud for conflicts</button></>}</div>}
 {accountMode&&accountStorage?.importChoices&&(missingBrowser>0||conflictingBrowser>0)&&<div className="seasonal-controls">{missingBrowser>0&&<button type="button" disabled={syncBusy||!accountChoices||accountBlocked||hasPending} onClick={()=>void importAccountChoices(browserChoices)}>Recover browser choices ({missingBrowser})</button>}{conflictingBrowser>0&&<span className="seasonal-note">{conflictingBrowser} browser choices differ from your account; existing account choices will not be overwritten.</span>}</div>}
 {!publicMode&&<div className="seasonal-controls"><button type="button" disabled={accountMode&&(!accountChoices||hasPending)} onClick={backup}><Download size={15}/> Export choices</button>{(!accountMode||accountStorage?.importChoices)&&<label className="seasonal-import"><Upload size={15}/> Import choices<input aria-label="Import planner backup" type="file" disabled={syncBusy||accountMode&&(!accountChoices||accountBlocked||hasPending)} accept="application/json,.json" onChange={e=>{void restore(e.target.files?.[0]);e.target.value=""}}/></label>}</div>}
 {stale&&view==="all"&&<p className="seasonal-note">Showing cached catalog data; the provider could not refresh it.</p>}
 {notice&&<p role="status" className="seasonal-note">{notice}</p>}
 {view==="all"&&loading?<p role="status">Loading season…</p>:view==="all"&&error?<div role="alert">{error} <button type="button" onClick={()=>setRetry(n=>n+1)}>Retry</button></div>:<>
 <div className="seasonal-view-toolbar"><div className="seasonal-format-tabs" role="group" aria-label="Anime formats"><button type="button" aria-pressed={format==="All"} onClick={()=>setFormat("All")}>All ({filtered.length})</button>{groups.map(g=><button key={g.name} type="button" aria-pressed={format===g.name} onClick={()=>setFormat(g.name)}>{g.name} ({g.items.length})</button>)}</div><div className="seasonal-layout-toggle" role="group" aria-label="View layout"><button type="button" aria-pressed={layout==="list"} onClick={()=>chooseLayout("list")}><List size={16}/> List</button><button type="button" aria-pressed={layout==="grid"} onClick={()=>chooseLayout("grid")}><LayoutGrid size={16}/> Grid</button></div></div>
 {sort==="format"?visibleGroups.map(g=><section key={g.name} className="seasonal-group" aria-label={g.name}><h3>{g.name} <span>{g.items.length}</span></h3><div className={"seasonal-list seasonal-"+layout}>{g.items.map(renderCard)}</div></section>):sortedItems.length>0&&<section className="seasonal-group" aria-label={format==="All"?"Sorted anime":format}><div className={"seasonal-list seasonal-"+layout}>{sortedItems.map(renderCard)}</div></section>}
 {!visibleGroups.length&&<p className="seasonal-note">No titles in this view.</p>}
 </>}
 </section>
}
