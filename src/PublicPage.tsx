import Visitors from "./Visitors";
import Music from "./Music";
import VisitorsPrivacy from "./VisitorsPrivacy";
import SharedTweet from "./SharedTweet";
import FeedOrbit, {orbitTag} from "./FeedOrbit";
import AccountFavorites from "./AccountFavorites";
import CriterionAssignment from "./CriterionAssignment";
import {YearCardContents} from "./FavoritesByYear";
import {routeInfo,sectionFromLocation,sectionAddress,sectionPaths,type PublicSection} from "./sectionRoutes.mjs";
import {NINETIES_CRITERIA} from "./ninetyCriteria";
import {remainingCatalogue,orderedPublicIds,matchesCriterionFilter} from "./challengeLineup.mjs";
import ResponsiveNavigation from "./ResponsiveNavigation";
import {loadChallengeAnimeCache,storeChallengeAnimeCache} from "./challengeAnimeCache.mjs";
import {GoogleAccountButton,useGoogleAccount,getVerifiedFeedSession} from "./GoogleAccount";
import {createAccountFeedBridge,publicFeedPost} from "./accountFeedBridge";
import {parseBlueprint,validateBlueprint,blueprintPrompt,type ChallengeBlueprint} from "../account-sync/destination/challenge-blueprint.mjs";
import {projectOriginalChallenges,type CriterionEdit} from "../account-sync/destination/original-challenges.mjs";
import type {WorkspaceOperation} from "../account-sync/destination/session-lifecycle.mjs";
import Stacks from "./Stacks";
import { Layers as StacksIcon, Search, Bell, X, Headphones } from "lucide-react";
import MobileFeedActivity from "./MobileFeedActivity";
import { CalendarHeart, Trophy, ChevronLeft, ChevronRight, Target, Grid2X2, CircleCheck, ChartNoAxesColumnIncreasing, Layers, CircleDashed, Tv, Hammer, GalleryVerticalEnd, Waypoints, ListChecks, MapPin, Cake, CalendarDays } from "lucide-react";
import { FeedIcon, ChallengesIcon, ScheduleIcon, SeasonalIcon, AskIcon, StatisticsIcon, HistoryIcon } from "./NavigationIcons";
import { Brand } from "./Brand";
import AskPeco from "./AskPeco";
import Schedule from "./Schedule";
import AnimeFeed, { FeedTimeline, type FeedPost } from "./AnimeFeed";
import {projectComposerDrafts} from "../account-sync/destination/original-feed.mjs";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "./public.css";
import MalStatistics from "./MalBanner";
import AnimeHistory from "./AnimeHistory";
import SeasonalPlanner from "./SeasonalPlanner";
import avatar from "../avatar.png";

type CategoryChoice={id:string;label:string;completed:number;target:number};
function CategoryPills({items,selected,onSelect}:{items:CategoryChoice[];selected:string|undefined;onSelect:(id:string)=>void}){
 const rail=useRef<HTMLDivElement>(null);
 const [edges,setEdges]=useState({left:false,right:false});
 useEffect(()=>{
  const el=rail.current;if(!el)return;
  const measure=()=>setEdges({left:el.scrollLeft>2,right:el.scrollLeft+el.clientWidth<el.scrollWidth-2});
  const observer=new ResizeObserver(measure);observer.observe(el);for(const child of Array.from(el.children))observer.observe(child);
  el.addEventListener("scroll",measure,{passive:true});measure();
  return()=>{observer.disconnect();el.removeEventListener("scroll",measure);};
 },[items.length,selected]);
 useEffect(()=>{
  const el=rail.current,active=el?.querySelector<HTMLElement>('[aria-pressed="true"]');if(!el||!active)return;
  const left=active.offsetLeft,right=left+active.offsetWidth;
  if(left<el.scrollLeft||right>el.scrollLeft+el.clientWidth)el.scrollTo({left:Math.max(0,left-(el.clientWidth-active.offsetWidth)/2),behavior:"auto"});
 },[selected,items.length]);
 function move(direction:number){const el=rail.current;if(el)el.scrollBy({left:direction*Math.max(120,el.clientWidth*.75),behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});}
 return <nav className="challenge-category-nav" aria-label="Categorías">
  <button className="challenge-rail-arrow" type="button" aria-label="Categorías anteriores" disabled={!edges.left} onClick={()=>move(-1)}><ChevronLeft size={17} aria-hidden="true"/></button>
  <div className="challenge-category-rail" ref={rail}>{items.map(item=>{
   const name=item.label.toLowerCase(),Icon=name.includes("dart")?Target:name.includes("bingo")?Grid2X2:name.includes("plinko")?Waypoints:name.includes("whack")?Hammer:name.includes("tarot")?GalleryVerticalEnd:ListChecks;
   return <button key={item.id} type="button" aria-pressed={selected===item.id} className={selected===item.id?"active":""} onClick={()=>onSelect(item.id)}><Icon size={16} aria-hidden="true"/><span>{item.label}</span><small>{item.completed}/{item.target}</small></button>;
  })}</div>
  <button className="challenge-rail-arrow" type="button" aria-label="Más categorías" disabled={!edges.right} onClick={()=>move(1)}><ChevronRight size={17} aria-hidden="true"/></button>
 </nav>;
}
type PublicAnime = { id: number; title: string; posterUrl?: string };
type PublicCriterion = {
  id: string;
  order: number;
  title: string;
  sourceText?: string;
  startDate?: string;
  finishDate?: string;
  status: "not_started" | "in_progress" | "completed" | "pending_validation";
  anime: PublicAnime[];
  edit?: CriterionEdit;
};
type PublicCategory = { id: string; name: string; target?:number; criteria: PublicCriterion[] };
type PublicChallenge = {
  id: string;
  name: string;
  year?: number;
  description?: string;
  categories: PublicCategory[];
  editable?: boolean;
  rules?:string;
  warnings?:string[];
};
export type Publication = { seasonalPlanner?:unknown; title?: string; updatedAt?: string; challenges: PublicChallenge[]; feedPosts?: FeedPost[]; favorites?: {year:number;winnerId:number|null;anime:PublicAnime[]}[] };

const isPreviewHost = window.location.hostname.startsWith("awc2027vonpeco-preview-") || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
const API = isPreviewHost
  ? "https://awc2027-sync-staging.madcapsoru.workers.dev"
  : "https://vonpeco-challenges-sync.madcapsoru.workers.dev";
const statusLabel: Record<PublicCriterion["status"], string> = {
  not_started: "Sin empezar",
  in_progress: "Empezado",
  completed: "Finalizado",
  pending_validation: "Pendiente"
};

export function publicPageSlug() {return routeInfo(window.location.pathname,import.meta.env.BASE_URL).slug;}

type ChallengeSave=(operation:WorkspaceOperation,input:Record<string,unknown>)=>Promise<void>;
function CriterionEditor({id,edit,save,catalog,disabled}:{id:string;edit:CriterionEdit;save:ChallengeSave;catalog:{id:number;title:string}[];disabled:boolean}){
 const [notes,setNotes]=useState(edit.notes),[ids,setIds]=useState(edit.ids.join(", ")),[search,setSearch]=useState(""),[confirmed,setConfirmed]=useState(false);
 useEffect(()=>setNotes(edit.notes),[edit.notes]);
 const idsKey=edit.ids.join(", ");
 useEffect(()=>setIds(idsKey),[idsKey]);
 const selected=ids.trim()?ids.split(",").map(x=>Number(x.trim())):[];
 const valid=selected.length<=500&&selected.every(n=>Number.isSafeInteger(n)&&n>0)&&new Set(selected).size===selected.length;
 const send=(op:WorkspaceOperation,input:Record<string,unknown>)=>void save(op,{packId:edit.packId,id,...input}).catch(()=>{});
 return <details className="challenge-edit"><summary>Editar consigna</summary><fieldset disabled={disabled}>{edit.sourceText&&<p>{edit.sourceText}</p>}{edit.manualInstructions&&<p>{edit.manualInstructions}</p>}
 <label>Notas<textarea aria-label="Notas de consigna" value={notes} maxLength={5000} onChange={e=>setNotes(e.target.value)}/></label><button type="button" disabled={notes===edit.notes} onClick={()=>send("criterionNotes",{notes})}>Guardar notas</button>
 {edit.assignable&&<><label>Buscar anime<input type="search" aria-label="Buscar anime para la consigna" value={search} onChange={e=>setSearch(e.target.value)}/></label>{search.trim()&&catalog.filter(a=>a.title.toLowerCase().includes(search.trim().toLowerCase())||String(a.id)===search.trim()).slice(0,8).map(a=><button type="button" key={a.id} disabled={!valid||selected.includes(a.id)} onClick={()=>{setIds([...selected,a.id].join(", "));setSearch("");}}>{a.title}</button>)}<label>MAL IDs<input aria-label="Animes asignados (MAL IDs)" value={ids} onChange={e=>setIds(e.target.value)}/></label><button type="button" disabled={!valid||selected.join(", ")===idsKey} onClick={()=>send("criterionAssignments",{ids:selected})}>Guardar asignaciones</button></>}
 {edit.manual&&<button type="button" onClick={()=>{if(confirm("Confirmás que se cumple esta consigna?"))send("criterionManual",{confirmed:true});}}>Validar manualmente</button>}
 {edit.rule&&<>{edit.mixed&&<label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo las condiciones manuales</label>}<button type="button" disabled={edit.mixed&&!confirmed} onClick={()=>send("criterionRule",{evaluate:true,manualConfirmed:edit.mixed&&confirmed})}>Comprobar regla (MAL importado)</button></>}
 {edit.reopenManual&&<button type="button" onClick={()=>{if(confirm("Reabrir la validación realizada desde tu cuenta?"))send("criterionManual",{confirmed:false});}}>Reabrir consigna</button>}
 {edit.reopenRule&&<button type="button" onClick={()=>{if(confirm("Reabrir la validación realizada desde tu cuenta?"))send("criterionRule",{evaluate:false});}}>Reabrir consigna</button>}
 </fieldset></details>;
}
function NewChallengeEditor({create,disabled}:{create:(input:Record<string,unknown>)=>Promise<void>;disabled:boolean}){
 const [open,setOpen]=useState(false),[source,setSource]=useState(""),[json,setJson]=useState(""),[preview,setPreview]=useState<ChallengeBlueprint|null>(null),[reviewed,setReviewed]=useState(false),[notice,setNotice]=useState(""),[analyzing,setAnalyzing]=useState(false);
 const analysisRef=useRef<AbortController|null>(null);
 useEffect(()=>()=>analysisRef.current?.abort(),[]);
 async function analyzeWithAI(){
  if(disabled||analysisRef.current||!source.trim()||source.length>20000)return;
  const controller=new AbortController();analysisRef.current=controller;setAnalyzing(true);setReviewed(false);setPreview(null);setNotice("Analizando reglas…");
  let timedOut=false;
  const timeout=window.setTimeout(()=>{timedOut=true;controller.abort();},240000);
  try{
   const session=await getVerifiedFeedSession();
   if(!session.draftEditsEnabled||controller.signal.aborted)throw Error("Sesión no autorizada");
   const result=validateBlueprint(await createAccountFeedBridge(session.getAccessToken).analyzeChallenge(source,controller.signal));
   if(!controller.signal.aborted){setJson(JSON.stringify(result,null,2));setPreview(result);setNotice("Análisis listo. Revisá la estructura antes de crear el challenge.");}
  }catch{if(!controller.signal.aborted)setNotice("No se pudo analizar. La IA puede no estar habilitada o el resultado no ser compatible. Podés usar la importación de JSON.");}
  finally{window.clearTimeout(timeout);if(analysisRef.current===controller){analysisRef.current=null;setAnalyzing(false);if(controller.signal.aborted)setNotice(timedOut?"La IA superó el límite de respuesta. Tus reglas siguen aquí; podés reintentar sin volver a pegarlas.":"Análisis cancelado. Tus reglas se conservaron.");}}
 }
 async function copyPrompt(){try{await navigator.clipboard.writeText(blueprintPrompt+source);setNotice("Instrucciones copiadas. Pegalas en tu chat de IA y traé el JSON generado.");}catch{setNotice("No se pudo copiar. Seleccioná el texto de instrucciones manualmente.");}}
 function analyze(){setReviewed(false);try{setPreview(parseBlueprint(json));setNotice("");}catch(e){setPreview(null);setNotice(e instanceof Error?e.message:"Formato inválido.");}}
 async function submit(){if(!preview||!reviewed||disabled)return;try{await create({id:"custom-"+crypto.randomUUID(),blueprint:preview});setOpen(false);setSource("");setJson("");setPreview(null);setReviewed(false);setNotice("");}catch{}}
 return <details className="challenge-edit" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>+ Challenge Builder</summary><fieldset disabled={disabled||analyzing}>
 <label>Reglas originales<textarea aria-label="Reglas originales del challenge" value={source} maxLength={40000} onChange={e=>{setSource(e.target.value);setPreview(null);setJson("");setReviewed(false);}} rows={7} placeholder="Pegá las reglas originales de MAL…"/></label>
 <small>Al analizar, solo las reglas pegadas se envían a Cloudflare Workers AI. El análisis puede consumir cuota. Máximo 20.000 caracteres por análisis. No incluyas información privada.</small>
 <button type="button" disabled={!source.trim()||source.length>20000||analyzing} onClick={()=>void analyzeWithAI()}>{analyzing?"Analizando…":"✦ Analizar challenge"}</button>
 <details><summary>Importar JSON o usar otra IA</summary>
 <button type="button" disabled={!source.trim()} onClick={()=>void copyPrompt()}>Copiar instrucciones para IA</button>
 <details><summary>Ver instrucciones</summary><textarea readOnly value={blueprintPrompt+source} rows={5}/></details>
 <label>JSON generado<textarea aria-label="JSON del challenge" value={json} maxLength={100000} onChange={e=>{setJson(e.target.value);setPreview(null);setReviewed(false);}} rows={6}/></label>
 <button type="button" disabled={!json.trim()} onClick={analyze}>Revisar estructura</button></details>
 {notice&&<small role="status">{notice}</small>}
 {preview&&<section aria-label="Vista previa del challenge"><h3>{preview.name}</h3><p>{preview.description}</p><details><summary>Reglas generales</summary><p style={{whiteSpace:"pre-wrap"}}>{preview.rules}</p></details>
 {preview.groups.map(g=><details key={g.name}><summary>{g.name} · objetivo {g.target}/{g.criteria.length}</summary><ol>{g.criteria.map((k,i)=><li key={i}><strong>{k.title}</strong> · {k.validationMode}<p>{k.sourceText}</p>{k.manualInstructions&&<p>{k.manualInstructions}</p>}{k.automaticRule!==null&&<pre style={{whiteSpace:"pre-wrap"}}>{JSON.stringify(k.automaticRule,null,2)}</pre>}</li>)}</ol></details>)}
 {preview.warnings.length>0&&<div role="alert"><strong>Reglas que requieren revisión manual</strong><ul>{preview.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></div>}
 <small>Los objetivos se cuentan por grupo. Las excepciones y condiciones globales no se validan automáticamente. Podés corregir el JSON y volver a revisar.</small>
 <label><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> Revisé las reglas, objetivos y advertencias.</label>
 <button type="button" disabled={!reviewed} onClick={()=>void submit()}>Crear challenge privado</button></section>}
 </fieldset></details>;
}
function ChallengeNameEditor({id,name,description,rules,save,disabled,onUnpublish}:{id:string;name:string;description:string;rules:string;save:ChallengeSave;disabled:boolean;onUnpublish?:()=>void}){
 const [draft,setDraft]=useState(name),[desc,setDesc]=useState(description),[ruleText,setRuleText]=useState(rules);
 useEffect(()=>{setDraft(name);setDesc(description);setRuleText(rules);},[name,description,rules]);
 return <details className="challenge-edit"><summary>Editar challenge</summary><fieldset disabled={disabled}>
 <label>Nombre<input aria-label="Nombre del challenge" value={draft} maxLength={200} onChange={e=>setDraft(e.target.value)}/></label>
 <label>Descripción<textarea aria-label="Descripción del challenge" value={desc} maxLength={5000} onChange={e=>setDesc(e.target.value)}/></label>
 <label>Reglas generales<textarea aria-label="Reglas generales del challenge" value={ruleText} maxLength={20000} onChange={e=>setRuleText(e.target.value)} rows={6}/></label><small>Editar el texto no cambia automáticamente las consignas ni invalida el progreso anterior.</small>
 <button type="button" disabled={!draft.trim()||draft.trim()===name&&desc===description&&ruleText===rules} onClick={()=>void save("challengeManagement",{id,...(draft.trim()===name?{}:{name:draft.trim()}),...(desc===description?{}:{description:desc}),...(ruleText===rules?{}:{rules:ruleText})}).catch(()=>{})}>Guardar cambios</button>
 {onUnpublish&&<button type="button" onClick={onUnpublish}>Retirar de la página pública</button>}
 <button type="button" onClick={()=>{if(window.confirm("Eliminar este challenge de tu lista privada? Podés recuperarlo desde Challenges eliminados. La publicación pública se retira por separado."))void save("challengeManagement",{id,archived:true}).catch(()=>{});}}>Eliminar challenge</button>
 </fieldset></details>;
}
function AccountFeedComposer({catalog,onPublished}:{catalog:{id:number;title:string}[];onPublished:(publication:Publication)=>void}){
 const account=useGoogleAccount(),[blocked,setBlocked]=useState(false),[refreshing,setRefreshing]=useState(false),[notice,setNotice]=useState("");
 const inFlight=useRef(false);
 const [bridge,setBridge]=useState<ReturnType<typeof createAccountFeedBridge>|null>(null),[mediaEnabled,setMediaEnabled]=useState(false);
 const [finalizingId,setFinalizingId]=useState<string|null>(null);
 const live=useRef<AbortController|null>(null);
 useEffect(()=>{const controller=new AbortController();live.current=controller;void getVerifiedFeedSession().then(async session=>{const client=createAccountFeedBridge(session.getAccessToken);const capabilities=await client.check(controller.signal);if(!controller.signal.aborted&&capabilities.feed){setBridge(client);setMediaEnabled(capabilities.media);}}).catch(()=>{});return()=>{controller.abort();live.current=null;};},[]);
 const projected=useMemo(()=>{try{return account.snapshot?projectComposerDrafts(account.snapshot):null;}catch{return null;}},[account.snapshot]);
 if(!account.snapshot||!projected)return <p role="status">No se pudieron verificar los borradores de la cuenta. No se guardarán cambios.</p>;
 const snapshot=account.snapshot;
 async function change(next:FeedPost[]){
  if(!projected||inFlight.current||blocked)throw Error("Actualizá los borradores antes de guardar.");
  const previous=projected.posts;
  const changed=next.filter(p=>JSON.stringify(p)!==JSON.stringify(previous.find(q=>q.id===p.id)));
  const removed=previous.filter(p=>!next.some(q=>q.id===p.id));
  if(changed.length+removed.length!==1)throw Error("Cambio no válido.");
  const id=changed[0]?.id??removed[0].id;
  inFlight.current=true;
  try{const result=await account.workspace.edit("feedDraft",{id,value:changed[0]?JSON.parse(JSON.stringify(changed[0])):null,expectedRevision:snapshot.revision});if(!result.ok)throw Error("Conflict");setNotice("Borrador guardado en tu cuenta.");}
  catch{setBlocked(true);throw Error("No se confirmó el guardado. Actualizá los borradores antes de reintentar.");}
  finally{inFlight.current=false;}
 }
 async function publish(post:FeedPost,onConfirmed?:()=>void){
  if(!bridge||!snapshot||blocked||inFlight.current||!live.current||live.current.signal.aborted)throw Error("Publicación no autorizada.");
  const signal=live.current.signal;
  inFlight.current=true;
  setNotice("Publicando…");
  try{
   const draft=JSON.parse(JSON.stringify({...post,visibility:"private",draft:true,pinned:false}));
   const saved=await account.workspace.edit("feedDraft",{id:draft.id,value:draft,expectedRevision:snapshot.revision});
   if(!saved.ok)throw Error("Conflict");
   if(signal.aborted)throw Error("Operación cancelada.");
   const publication=await bridge.publish(publicFeedPost(draft),signal);
   if(signal.aborted)throw Error("Operación cancelada.");
   onPublished(publication);
   setFinalizingId(draft.id);
   onConfirmed?.();
   setNotice("Publicación guardada. Finalizando…");
   try{
    const cleared=await account.workspace.edit("feedDraft",{id:draft.id,value:null,expectedRevision:saved.revision});
    if(!cleared.ok)throw Error("Conflict");
    setNotice("Publicación guardada.");
   }catch{setBlocked(true);setNotice("Post publicado. El borrador se conservó porque no se confirmó su eliminación. Actualizá los borradores.");}
  }catch{setBlocked(true);throw Error("No se confirmó la publicación. Actualizá los borradores y comprobá el Feed antes de reintentar.");}
  finally{setFinalizingId(null);inFlight.current=false;}
 }
 return <><div className="feed-options"><button className="feed-chip" type="button" disabled={refreshing||finalizingId!==null} onClick={()=>{if(inFlight.current)return;inFlight.current=true;setRefreshing(true);void account.workspace.refresh().then(()=>{setBlocked(false);setNotice("Borradores actualizados.");}).catch(()=>setNotice("No se pudieron actualizar los borradores.")).finally(()=>{inFlight.current=false;setRefreshing(false)});}}>Actualizar borradores</button></div>{notice&&<small role="status">{notice}</small>}{projected.protectedCount>0&&<small>Se conservaron {projected.protectedCount} borrador(es) con datos o adjuntos aún no compatibles con este editor.</small>}<AnimeFeed composerOnly accountMode accountDraftOnly={!bridge} accountMedia={mediaEnabled&&bridge?bridge:undefined} onPublish={bridge?publish:undefined} api="" syncCode="" posts={projected.posts.filter(p=>p.id!==finalizingId)} onChange={change} anime={catalog}/></>;
}
export default function PublicPage({ composer }: { composer?: (onPublished: (publication: Publication) => void) => ReactNode }) {
  const slug = publicPageSlug();
  const account=useGoogleAccount();
  const accountEntries=account.snapshot?.projection.workspace.externalEntries;
  const stackCatalog=(Array.isArray(accountEntries)?accountEntries:[]).flatMap(entry=>{
    const node=entry?.node;
    if(!Number.isSafeInteger(node?.id)||node.id<=0||typeof node.title!=="string")return [];
    let image="";try{const url=new URL(node.main_picture?.medium??"");if(url.protocol==="https:"&&url.hostname==="cdn.myanimelist.net"&&!url.username&&!url.password)image=url.href;}catch{}
    return [{id:node.id as number,title:node.title as string,image,note:"",format:typeof node.media_type==="string"?node.media_type:undefined,year:Number.isInteger(node.start_season?.year)?node.start_season.year:undefined}];
  });
  const accountCompleted=(Array.isArray(accountEntries)?accountEntries:[]).flatMap(e=>e?.list_status?.status==="completed"&&Number.isSafeInteger(e?.node?.id)?[e.node.id as number]:[]);
  const [publication, setPublication] = useState<Publication | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [orbitFilter,setOrbitFilter]=useState("");
  const [compactOrbit,setCompactOrbit]=useState(()=>window.matchMedia("(max-width:900px)").matches);
  const [orbitOpen,setOrbitOpen]=useState(false);
  useEffect(()=>{const media=window.matchMedia("(max-width:900px)");const update=()=>{setCompactOrbit(media.matches);setOrbitOpen(false);};media.addEventListener("change",update);update();return()=>media.removeEventListener("change",update);},[]);
  const [mobilePanel,setMobilePanel]=useState<"search"|"activity"|"profile"|null>(null);
  const [mobileQuery,setMobileQuery]=useState("");
  const [postId,setPostId]=useState(()=>new URLSearchParams(window.location.search).get("post")||"");
  const [plannerPending,setPlannerPending]=useState(false);
  const [section,setSection]=useState<PublicSection>(()=>sectionFromLocation(window.location.pathname,import.meta.env.BASE_URL,window.location.search));
  useEffect(()=>{setOrbitOpen(false);},[section]);
  const previousSection=useRef(section);
  useLayoutEffect(()=>{if(previousSection.current===section)return;previousSection.current=section;window.scrollTo({top:0,left:0,behavior:"instant"});},[section]);
  useEffect(()=>{const onPop=()=>{setSection(sectionFromLocation(window.location.pathname,import.meta.env.BASE_URL,window.location.search));setPostId(new URLSearchParams(window.location.search).get("post")||"");};window.addEventListener("popstate",onPop);return()=>window.removeEventListener("popstate",onPop);},[]);
  function navigateSection(id:PublicSection){const u=new URL(window.location.href);u.pathname=sectionAddress(import.meta.env.BASE_URL,slug,id);if(slug!=="vonpeco-challenges")u.searchParams.set("section",sectionPaths[id]);else u.searchParams.delete("section");if(id!=="feed"){u.searchParams.delete("post");setPostId("");}if(id!=="stacks"){u.searchParams.delete("stack");u.searchParams.delete("stacks");}if(u.href!==window.location.href)window.history.pushState(null,"",u);setSection(id);setMobileQuery("");setMobilePanel(null);}
  const [feedManageBusy,setFeedManageBusy]=useState(false),[feedManageNotice,setFeedManageNotice]=useState(""),[feedManageEnabled,setFeedManageEnabled]=useState(false);
  const feedManageRef=useRef<AbortController|null>(null);
  useEffect(()=>{
   setFeedManageEnabled(false);setFeedManageNotice("");setFeedManageBusy(false);
   if(!account.snapshot||!account.verified||slug!=="vonpeco-challenges"||section!=="feed")return;
   const controller=new AbortController();feedManageRef.current=controller;
   void getVerifiedFeedSession().then(async session=>{if(!session.draftEditsEnabled)return;const status=await createAccountFeedBridge(session.getAccessToken).check(controller.signal);if(!controller.signal.aborted)setFeedManageEnabled(status.feed);}).catch(()=>{});
   return()=>{controller.abort();feedManageRef.current=null;};
  },[!!account.snapshot,account.verified,slug,section]);
  async function manageFeed(post:FeedPost,operation:"edit"|"pin"|"unpin"|"delete",text?:string){
   const controller=feedManageRef.current;
   if(!feedManageEnabled||!account.snapshot||!account.verified||feedManageBusy||!controller||controller.signal.aborted)throw Error("Operación no autorizada.");
   setFeedManageBusy(true);setFeedManageNotice("");
   try{
    const session=await getVerifiedFeedSession();
    if(!session.draftEditsEnabled||controller.signal.aborted)throw Error("Operación no autorizada.");
    const next=await createAccountFeedBridge(session.getAccessToken).manageFeed(post,operation,text,controller.signal);
    if(!controller.signal.aborted){setPublication(next);setFeedManageNotice(operation==="delete"?"Publicación eliminada del Feed público.":operation==="pin"?"Publicación fijada.":operation==="unpin"?"Publicación desfijada.":"Texto actualizado.");}
   }catch(e){if(!controller.signal.aborted)setFeedManageNotice("No se confirmó el cambio. Recargá el Feed antes de reintentar. "+(e instanceof Error?e.message:""));throw e;}
   finally{if(!controller.signal.aborted)setFeedManageBusy(false);}
  }
  const [selectedChallenge, setSelectedChallenge] = useState("");
  const [selectedDifficulty, setSelectedDifficulty] = useState("all");
  const [selectedCategory,setSelectedCategory]=useState("");

  useEffect(() => {
    let cancelled = false;
    if (!slug) {
      setError("Falta el identificador de la publicación.");
      setLoading(false);
      return;
    }
    fetch(API + "/api/publication?slug=" + encodeURIComponent(slug))
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "No se pudo cargar el challenge.");
        return body.publication as Publication;
      })
      .then(data => {
        if (cancelled) return;
        setPublication(data);
        setSelectedChallenge("");
      })
      .catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : "No se pudo cargar la publicación."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [slug]);

  const [challengeBusy,setChallengeBusy]=useState(false),[challengeBlocked,setChallengeBlocked]=useState(false),[challengeNotice,setChallengeNotice]=useState("");
  const challengeWrite=useRef(false);
  useEffect(()=>{if(!account.snapshot){setChallengeNotice("");setChallengeBlocked(false);}},[account.snapshot]);
  const [recoveredAnime,setRecoveredAnime]=useState<Record<number,{title:string;posterUrl?:string}>>(loadChallengeAnimeCache);
  const recoveredRef=useRef(recoveredAnime);
  const accountChallenges=useMemo(()=>{
    if(!account.snapshot||!publication)return null;
    try{return projectOriginalChallenges(account.snapshot,publication.challenges);}catch{return null;}
  },[account.snapshot,publication]);
  const publishedChallenges=publication?.challenges??[];
  const featuredChallenge=slug==="vonpeco-challenges"?publishedChallenges.find(c=>c.id==="90s-decade"):undefined;
  // Feature the decade challenge for visitors without changing the owner's saved order.
  const publicOrder=slug==="vonpeco-challenges"
    ? [...(featuredChallenge?[featuredChallenge]:[]),...publishedChallenges.filter(c=>c.id!==featuredChallenge?.id&&c.id!=="awc-2027"),...publishedChallenges.filter(c=>c.id==="awc-2027")]
    : publishedChallenges;
  const challenges=accountChallenges?.challenges??publicOrder;
  const managedRows=account.snapshot?.projection.sections.challenges??[];
  const archivedChallenges=managedRows.filter(r=>r.payload.accountArchived===true);
  const currentChallengeId=challenges.some(c=>c.id===selectedChallenge)?selectedChallenge:challenges[0]?.id;
  const originalChallenge=challenges.find(item=>item.id===currentChallengeId);
  const challenge=useMemo(()=>originalChallenge?{...originalChallenge,categories:originalChallenge.categories.map(cat=>({...cat,criteria:cat.criteria.map(k=>({...k,anime:k.anime.map(a=>({...a,title:a.title==="MAL #"+a.id?recoveredAnime[a.id]?.title??a.title:a.title,posterUrl:a.posterUrl??recoveredAnime[a.id]?.posterUrl}))}))}))}:undefined,[originalChallenge,recoveredAnime]);
  const missingIds=[...new Set((originalChallenge?.categories??[]).flatMap(cat=>cat.criteria.flatMap(k=>k.anime.filter(a=>!a.posterUrl||a.title==="MAL #"+a.id).map(a=>a.id))))].filter(id=>Number.isSafeInteger(id)&&id>0).slice(0,100).join(",");
  const [recovering,setRecovering]=useState(false),[recoveryNotice,setRecoveryNotice]=useState(""),[recoveryRetry,setRecoveryRetry]=useState(0);
  useEffect(()=>{
    if(section!=="challenges"||!missingIds){setRecovering(false);setRecoveryNotice("");return;}
    if(missingIds.split(",").every(id=>recoveredRef.current[Number(id)]?.posterUrl)){setRecovering(false);setRecoveryNotice("");return;}
    const controller=new AbortController();
    setRecovering(true);
    void (async()=>{
      const found:Record<number,{title:string;posterUrl?:string}>={};
      let failures=0;
      setRecoveryNotice("");
      for(const id of missingIds.split(",").map(Number)){
        if(controller.signal.aborted)return;
        if(recoveredRef.current[id]?.posterUrl)continue;
        for(const base of ["https://jikan.lucashdo.com/v1/anime/","https://api.jikan.moe/v4/anime/"]){
          if(controller.signal.aborted)return;
          const timeout=new AbortController();
          const abort=()=>timeout.abort();
          controller.signal.addEventListener("abort",abort,{once:true});
          const timer=setTimeout(abort,6000);
          try{
            const r=await fetch(base+id,{signal:timeout.signal});
            if(!r.ok)continue;
            const {data}=await r.json();
            if((data?.malId??data?.mal_id)!==id||typeof data.title!=="string"||!data.title.trim())continue;
            let posterUrl:string|undefined;
            for(const cover of [data.imageUrl,data.images?.medium,data.images?.large,data.images?.jpg?.image_url,data.images?.jpg?.large_image_url]){
              try{const u=new URL(cover);if(u.protocol==="https:"&&u.hostname==="cdn.myanimelist.net"&&!u.username&&!u.password){posterUrl=u.href;break;}}catch{}
            }
            if(posterUrl){found[id]={title:data.title,posterUrl};break;}
            found[id]={title:data.title};
          }catch{if(controller.signal.aborted)return;}
          finally{clearTimeout(timer);controller.signal.removeEventListener("abort",abort);}
        }
        if(controller.signal.aborted)return;
        if(found[id]){
          recoveredRef.current={...recoveredRef.current,[id]:found[id]};
          setRecoveredAnime(recoveredRef.current);
          storeChallengeAnimeCache(recoveredRef.current);
        }
        if(!found[id]?.posterUrl)failures++;
        await new Promise(resolve=>setTimeout(resolve,1100));
      }
      if(!controller.signal.aborted){setRecoveryNotice(failures?failures+" portadas no disponibles en el catálogo.":"");setRecovering(false);}
    })();
    return()=>controller.abort();
  },[section,currentChallengeId,missingIds,recoveryRetry]);

  async function saveChallenge(operation:WorkspaceOperation,input:Record<string,unknown>){
    if(!account.snapshot||!accountChallenges||challengeWrite.current||challengeBlocked)throw Error("Edición no disponible");
    challengeWrite.current=true;setChallengeBusy(true);setChallengeNotice("");
    try{const result=await account.workspace.edit(operation,{...input,expectedRevision:account.snapshot.revision});if(!result.ok)throw Error("Conflict");setChallengeNotice("Guardado en tu cuenta.");}
    catch(error){setChallengeBlocked(true);setChallengeNotice("No se confirmó el guardado. Actualizá los challenges antes de reintentar.");throw error;}
    finally{challengeWrite.current=false;setChallengeBusy(false);}
  }
  const challengePublishController=useRef<AbortController|null>(null);
  useEffect(()=>()=>challengePublishController.current?.abort(),[account.verified,!!account.snapshot,slug]);
  const currentPublicOrder=publication?.challenges.map(c=>c.id)??[];
  const desiredPublicOrder=orderedPublicIds(accountChallenges?.order??[],currentPublicOrder);
  const orderMismatch=JSON.stringify(currentPublicOrder)!==JSON.stringify(desiredPublicOrder);
  async function syncPublicOrder(){
    if(!account.snapshot||!account.verified||!accountChallenges||!publication||!orderMismatch||challengeWrite.current||challengeBlocked)return;
    const controller=new AbortController();challengePublishController.current=controller;challengeWrite.current=true;setChallengeBusy(true);
    try{
      const session=await getVerifiedFeedSession();if(!session.draftEditsEnabled||controller.signal.aborted)throw Error("Sesión no autorizada");
      const next=await createAccountFeedBridge(session.getAccessToken).reorderChallenges(currentPublicOrder,desiredPublicOrder,controller.signal);
      if(!controller.signal.aborted){setPublication(next);setChallengeNotice("Orden público sincronizado con tu cuenta.");}
    }catch{if(!controller.signal.aborted)setChallengeNotice("No se confirmó el orden público. Actualizá y reintentá.");}
    finally{challengeWrite.current=false;setChallengeBusy(false);challengePublishController.current=null;}
  }
  async function unpublishChallenge(id:string){
    if(!account.snapshot||!account.verified||!accountChallenges||!publication||challengeWrite.current||challengeBlocked)return;
    const expected=publication.challenges.find(c=>c.id===id);
    if(!expected||!window.confirm("Retirar este challenge de la página pública? No se elimina el respaldo privado. Restaurarlo en tu lista no vuelve a publicarlo automáticamente."))return;
    const controller=new AbortController();challengePublishController.current=controller;challengeWrite.current=true;setChallengeBusy(true);
    try{const session=await getVerifiedFeedSession();if(!session.draftEditsEnabled||controller.signal.aborted)throw Error("Sesión no autorizada");
      const next=await createAccountFeedBridge(session.getAccessToken).unpublishChallenge(expected,controller.signal);
      if(!controller.signal.aborted){setPublication(next);setChallengeNotice("Challenge retirado de la página pública.");}
    }catch{if(!controller.signal.aborted)setChallengeNotice("No se confirmó el retiro público. Actualizá la página y reintentá.");}
    finally{challengeWrite.current=false;setChallengeBusy(false);challengePublishController.current=null;}
  }
  async function publishChallenge(){
    if(!account.snapshot||!account.verified||!challenge?.editable||!publication||challengeWrite.current||challengeBlocked)return;
    const expected=publication.challenges.find(c=>c.id===challenge.id);
    if(!expected&&!challenge.id.startsWith("custom-")){setChallengeNotice("Este challenge aún no tiene una copia pública compatible.");return;}
    if(!window.confirm(expected?"Actualizar este challenge público con los cambios guardados en tu cuenta?":"Publicar este nuevo challenge? Las consignas y el progreso serán visibles para todos."))return;
    const controller=new AbortController();challengePublishController.current=controller;challengeWrite.current=true;setChallengeBusy(true);setChallengeNotice("Publicando challenge…");
    try{
      const session=await getVerifiedFeedSession();
      if(controller.signal.aborted||!session.draftEditsEnabled)throw Error("Sesión no autorizada");
      const patch={id:challenge.id,name:challenge.name,categories:challenge.categories.map(cat=>({id:cat.id,criteria:cat.criteria.map(k=>({id:k.id,status:k.status,anime:k.anime.map(a=>({id:a.id,title:a.title,...(a.posterUrl?{posterUrl:a.posterUrl}:{})}))}))}))};
      const bridge=createAccountFeedBridge(session.getAccessToken);
      const value={id:challenge.id,name:challenge.name,description:challenge.description??"",...(challenge.year!==undefined?{year:challenge.year}:{}),categories:challenge.categories.map(cat=>({id:cat.id,name:cat.name,...(cat.target!==undefined?{target:cat.target}:{}),criteria:cat.criteria.map(k=>({id:k.id,order:k.order,title:k.title,status:k.status,anime:k.anime.map(a=>({id:a.id,title:a.title,...(a.posterUrl?{posterUrl:a.posterUrl}:{})}))}))}))};
      const structureChanged=challenge.id==="90s-decade"&&expected&&(expected.categories.length!==value.categories.length||value.categories.some(cat=>{const old=expected.categories.find(c=>c.id===cat.id);return !old||old.criteria.length!==cat.criteria.length||cat.criteria.some(k=>!old.criteria.some(prior=>prior.id===k.id));}));
      const publicPatch=structureChanged?{id:value.id,name:value.name,categories:value.categories.map(({id,name,criteria})=>({id,name,criteria}))}:patch;
      const next:Publication=expected?await bridge.publishChallenge(expected,publicPatch,controller.signal):await bridge.createChallenge(value,controller.signal);
      if(!controller.signal.aborted){setPublication(next);setChallengeNotice(expected?"Challenge público actualizado.":"Challenge publicado.");}
      const ids=next.challenges.map(c=>c.id),desired=orderedPublicIds(accountChallenges?.order??[],ids);
      if(!controller.signal.aborted&&JSON.stringify(ids)!==JSON.stringify(desired)){
        try{const ordered=await bridge.reorderChallenges(ids,desired,controller.signal);if(!controller.signal.aborted)setPublication(ordered);}
        catch{if(!controller.signal.aborted)setChallengeNotice("Challenge publicado. Falta sincronizar el orden público.");}
      }
    }catch{if(!controller.signal.aborted)setChallengeNotice("No se confirmó la publicación. Tus cambios privados se conservaron. Recargá la página antes de reintentar.");}
    finally{challengeWrite.current=false;setChallengeBusy(false);challengePublishController.current=null;}
  }
  const criteria = useMemo(() => (challenge?.categories || []).flatMap(category =>
    category.criteria.map(criterion => ({ ...criterion, categoryId: category.id, categoryName: category.name }))
  ), [challenge]);
  const dynamic=challenge?.categories.some(c=>c.target!==undefined)??false;
  const categoryParts = (name: string) => {
    if(dynamic)return {tab:name,section:name};
    const parts = name.split(" · ");
    const match = parts[0].match(/^MINI-GAME\s*#\d+\s*:\s*(.+)$/i);
    return { tab: match ? match[1].trim() : parts[0].split(":")[0].trim(), section: match ? parts.slice(1).join(" · ") || match[1].trim() : name };
  };
  const nineties = challenge?.id === "90s-decade";
  const targets: Record<string, number> = {Easy:15, Medium:25, Hard:35};
  const tabs = nineties ? Object.keys(targets) : [...new Set((challenge?.categories ?? []).map(c => categoryParts(c.name).tab))];
  const currentTab = tabs.includes(selectedCategory) ? selectedCategory : tabs[0];
  const visibleCriteria = criteria.filter(item => categoryParts(item.categoryName).tab===currentTab && matchesCriterionFilter(item.status,selectedDifficulty));
  // Dynamic groups can be alternatives or cumulative. Show the selected group's
  // own goal, never imply that a sum of all group targets is a completion rule.
  const scoped = nineties || dynamic ? criteria.filter(c=>categoryParts(c.categoryName).tab===currentTab) : criteria;
  const target = nineties ? targets[currentTab] ?? 0 : dynamic?(challenge?.categories.find(c=>c.name===currentTab)?.target??scoped.length):scoped.length;
  const unselected = Math.max(0,target-scoped.length);
  const optionalCatalogue=nineties&&(selectedDifficulty==="pending_validation"||selectedDifficulty==="not_started")?remainingCatalogue(NINETIES_CRITERIA,scoped):[];
  const completed = scoped.filter(item => item.status === "completed").length;
  const started = scoped.filter(item => item.status === "in_progress").length;
  const pending = scoped.filter(item => item.status === "pending_validation").length;
  const assigned = scoped.reduce((total, item) => total + item.anime.length, 0);
  const progress = target ? Math.min(100,Math.round(completed / target * 100)) : 0;

  const identity = <header className="public-identity">
    <div className="brand"><Brand tagline /></div>
    <div className="mobile-header-actions">
      <button type="button" aria-label="Buscar en el Feed" aria-expanded={mobilePanel==="search"} onClick={()=>{if(mobilePanel==="search"){setMobilePanel(null);setMobileQuery("");return;}navigateSection("feed");const u=new URL(window.location.href);u.searchParams.delete("post");window.history.replaceState(null,"",u);setPostId("");setOrbitFilter("");setMobilePanel("search");}}><Search size={22} aria-hidden="true"/></button>
      <button type="button" aria-label="Actividad del Feed" aria-expanded={mobilePanel==="activity"} onClick={()=>{setMobileQuery("");setMobilePanel(mobilePanel==="activity"?null:"activity");}}><Bell size={22} aria-hidden="true"/></button>
      <button type="button" className="mobile-header-avatar" aria-label="Perfil y cuenta" aria-expanded={mobilePanel==="profile"} onClick={()=>{setMobileQuery("");setMobilePanel(mobilePanel==="profile"?null:"profile");}}><img src={avatar} alt=""/></button>
    </div>
    {mobilePanel==="search"&&<div className="mobile-header-panel mobile-header-search"><input type="search" autoFocus aria-label="Buscar publicaciones" placeholder="Buscar publicaciones…" value={mobileQuery} onChange={e=>setMobileQuery(e.target.value)}/><button type="button" aria-label="Cerrar búsqueda" onClick={()=>{setMobilePanel(null);setMobileQuery("");}}><X size={20}/></button></div>}
    {mobilePanel==="activity"&&publication&&<div className="mobile-header-panel"><MobileFeedActivity api={API} slug={slug} posts={publication.feedPosts??[]} onPost={id=>{navigateSection("feed");setOrbitFilter("");const u=new URL(window.location.href);u.searchParams.set("post",id);window.history.pushState(null,"",u);setPostId(id);window.scrollTo({top:0,behavior:"auto"});}}/></div>}
    <div className={"public-header-account"+(mobilePanel==="profile"||account.verified&&!account.snapshot&&!account.busy?" mobile-account-open":"")}>
      <div className="mobile-profile-info"><img src={avatar} alt=""/><div><strong>vonpeco</strong><a href="https://myanimelist.net/profile/VonPeco" target="_blank" rel="noopener noreferrer">MyAnimeList ↗</a></div></div>
      {account.verified&&<GoogleAccountButton />}
      {slug==="vonpeco-challenges"&&<Visitors/>}
    </div>
    {publication&&<SharedTweet publication={publication} onPublished={setPublication}/>}
  </header>;

  if (loading) return <main className="public-shell">
    {identity}
    <p className="public-state" role="status">Cargando publicación…</p>
  </main>;
  if (error || !publication) return <main className="public-shell">
    {identity}
    <div className="public-state"><h1>Challenge no disponible</h1><p>{error || "Esta publicación no existe o todavía no fue publicada."}</p></div>
  </main>;

  return <main className="public-shell">
    {identity}
    <div className={"public-layout"+(section==="feed"&&slug==="vonpeco-challenges"?" with-orbit":"")}><aside className="public-sidebar"><div className="public-profile-block"><a className="public-profile-card" href="https://myanimelist.net/profile/VonPeco" target="_blank" rel="noopener noreferrer"><img src={avatar} alt=""/><strong>vonpeco</strong></a><dl className="public-profile-details" aria-label="Profile details"><div><dt><MapPin size={12} aria-hidden="true"/>Location</dt><dd>Shimogamo Yusuiso</dd></div><div><dt><Cake size={12} aria-hidden="true"/>Birthday</dt><dd>Nov 02</dd></div><div><dt><CalendarDays size={12} aria-hidden="true"/>Joined MAL</dt><dd><time dateTime="2014-09-29">Sep 29, 2014</time></dd></div></dl></div><ResponsiveNavigation publicView items={([["feed","Feed",FeedIcon,1],["challenges","Challenges",ChallengesIcon,2],["schedule","Schedule",ScheduleIcon,3],["seasonal","Seasonal Planner",SeasonalIcon,undefined],["stacks","Stacks",StacksIcon,undefined],["ask","Ask Peco",AskIcon,4],["statistics","Statistics",StatisticsIcon,undefined],["history","History",HistoryIcon,undefined],["favorites","Favorites by Year",CalendarHeart,undefined],["music","Music",Headphones,undefined]] as const).filter(([id])=>id!=="music"||slug==="vonpeco-challenges").map(([id,label,Icon,primary])=>({id,label,Icon,primary}))} active={section} onSelect={navigateSection}/></aside><div className="public-section-content">
    {(section==="seasonal"||plannerPending)&&<div style={{display:section==="seasonal"?"contents":"none"}}><SeasonalPlanner onPendingChange={setPlannerPending} key={account.snapshot?"account":publication.seasonalPlanner!==undefined?"published":"visitor"} published={publication.seasonalPlanner} ownerAccess={account.verified&&slug==="vonpeco-challenges"?(account.snapshot?"ready":account.busy?undefined:"locked"):undefined} onRecover={()=>{const panel=document.getElementById("account-recovery-options") as HTMLDetailsElement|null;if(panel){panel.open=true;panel.scrollIntoView({block:"center"});panel.querySelector("input")?.focus();}}} onPublish={account.verified&&account.snapshot&&slug==="vonpeco-challenges"?async value=>{const session=await getVerifiedFeedSession();if(!session.draftEditsEnabled)throw Error("Sesión no autorizada");const next=await createAccountFeedBridge(session.getAccessToken).publishSeasonal(publication.seasonalPlanner??null,value);setPublication(next);}:undefined} accountStorage={account.snapshot?{selections:account.snapshot.projection.workspace.seasonalPlanner,saveBatch:async changes=>{const result=await account.workspace.edit("seasonalBatch",{changes,expectedRevision:account.snapshot!.revision});if(!result.ok)throw Error("Conflict");const confirmed=result.projection.workspace.seasonalPlanner;if(!confirmed||typeof confirmed!=="object"||Array.isArray(confirmed))throw Error("Unconfirmed choices");for(const [id,value] of Object.entries(changes)){const row=(confirmed as Record<string,{choice?:string}>)[id];if(value===null?Object.hasOwn(confirmed,id):row?.choice!==value.choice)throw Error("Unconfirmed choice");}},importChoices:async selections=>{const result=await account.workspace.edit("seasonalImport",{selections,expectedRevision:account.snapshot!.revision});if(!result.ok)throw Error("Conflict");},refresh:async()=>{await account.workspace.refresh();}}:undefined}/></div>}
    {section==="feed"?<><header className="public-section-heading public-feed-heading"><h2>Feed</h2><FeedIcon size={22} aria-hidden="true"/></header>{compactOrbit&&slug==="vonpeco-challenges"&&<button type="button" className="feed-chip" aria-expanded={orbitOpen} onClick={()=>setOrbitOpen(v=>!v)}>{orbitOpen?"Close In Orbit":"In Orbit"} {orbitOpen?"−":"+"}</button>}{!postId&&(account.snapshot?<AccountFeedComposer catalog={stackCatalog} onPublished={setPublication}/>:(!account.enabled||account.verified)&&composer?.(setPublication))}{postId&&<div className="feed-shell"><button type="button" className="feed-chip" onClick={()=>{const u=new URL(window.location.href);u.searchParams.delete("post");window.history.replaceState(null,"",u);setPostId("")}}>← Volver al Feed</button>{!(publication.feedPosts??[]).some(p=>p.visibility!=="private"&&p.draft!==true&&p.id===postId)&&<p className="feed-empty">Esta publicación no está disponible.</p>}</div>}{feedManageNotice&&<p role="status">{feedManageNotice}</p>}{orbitFilter&&!postId&&<div className="orbit-filter">#{orbitFilter}<button type="button" className="feed-chip" onClick={()=>setOrbitFilter("")}>Clear ×</button></div>}<FeedTimeline streamlined likesApi={API} slug={slug} externalQuery={mobileQuery} managePost={feedManageEnabled&&account.verified&&account.snapshot?manageFeed:undefined} manageBusy={feedManageBusy} key={postId} posts={(publication.feedPosts??[]).filter(p=>p.visibility!=="private"&&p.draft!==true&&(!postId||p.id===postId)&&(postId||!orbitFilter||p.tags?.some(t=>orbitTag(t)===orbitFilter)))}/></>:section==="stacks"?<Stacks key={account.snapshot?"account":"visitor"} editable={!!account.snapshot} catalog={stackCatalog} completed={accountCompleted} api={API} slug={slug} accountStorage={account.snapshot?{stacks:account.snapshot.projection.workspace.stacks,save:async(id,value)=>{const result=await account.workspace.edit("stackOverride",{id,value,expectedRevision:account.snapshot!.revision});if(!result.ok)throw Error("Conflict");},refresh:async()=>{await account.workspace.refresh();}}:undefined}/>:section==="favorites"?<><header className="public-section-heading"><h2>Favorites by Year</h2><CalendarHeart size={22} aria-hidden="true"/></header>{account.verified&&account.snapshot&&slug==="vonpeco-challenges"?<AccountFavorites published={publication.favorites??[]} onPublished={setPublication}/>:<><div className="fy-year-grid">{(publication.favorites??[]).slice().sort((a,b)=>b.year-a.year).map(item=><article key={item.year} className="fy-year-card" aria-label={String(item.year)}><YearCardContents year={item.year} anime={item.winnerId?item.anime.filter(a=>a.id===item.winnerId):item.anime.slice(0,4)} winnerId={item.winnerId} candidateCount={item.anime.length} linkAnime/></article>)}</div>{!publication.favorites?.length&&<p>No hay favoritos publicados todavía.</p>}</>}</>:section==="music"?(slug==="vonpeco-challenges"?<Music/>:<p>No playlists yet.</p>):section==="seasonal"?null:section==="history"?<AnimeHistory/>:section==="statistics"?<MalStatistics/>:section==="schedule"?<Schedule publicView/>:section==="ask"?<AskPeco api={API} slug={slug}/>:<>
    <header className="public-section-heading"><div><h2>Challenges</h2><p lang="en">My watching challenges</p></div><Trophy size={22} aria-hidden="true"/></header>

    {account.snapshot&&<div className="public-filters"><button type="button" disabled={challengeBusy} onClick={()=>{if(challengeWrite.current)return;challengeWrite.current=true;setChallengeBusy(true);void account.workspace.refresh().then(()=>{setChallengeBlocked(false);setChallengeNotice("Challenges actualizados.");}).catch(()=>setChallengeNotice("No se pudieron actualizar los challenges.")).finally(()=>{challengeWrite.current=false;setChallengeBusy(false);});}}>Actualizar challenges</button>{challenge?.editable&&<button type="button" disabled={challengeBusy||challengeBlocked||recovering} onClick={()=>void publishChallenge()}>{publication.challenges.some(c=>c.id===challenge.id)?"Actualizar challenge público":"Publicar challenge"}</button>}{recovering&&<small role="status">Recuperando títulos y portadas…</small>}{recoveryNotice&&!recovering&&<><small role="status">{recoveryNotice}</small><button type="button" onClick={()=>setRecoveryRetry(v=>v+1)}>Reintentar portadas</button></>}<small>Solo se publican los cambios del challenge seleccionado. Las notas privadas se conservan en tu cuenta.</small></div>}
    {account.verified&&account.snapshot&&accountChallenges&&<NewChallengeEditor disabled={challengeBusy||challengeBlocked} create={async input=>{await saveChallenge("createChallenge",input);setSelectedChallenge(String(input.id));setSelectedCategory("");setSelectedDifficulty("all");}}/>}
    {account.snapshot&&!accountChallenges&&<p role="alert">No se pudieron verificar los challenges de la cuenta. Se conserva la vista publicada.</p>}{challengeNotice&&account.snapshot&&<p role="status">{challengeNotice}</p>}
    {account.verified&&accountChallenges&&orderMismatch&&<div className="public-filters"><button type="button" disabled={challengeBusy||challengeBlocked} onClick={()=>void syncPublicOrder()}>Sincronizar orden público</button><small>Usa el orden de edición, sin publicar challenges privados ni modificar sus datos.</small></div>}
    {account.verified&&accountChallenges&&archivedChallenges.length>0&&<details className="challenge-edit"><summary>Challenges eliminados ({archivedChallenges.length})</summary>{archivedChallenges.map(r=><div key={r.id}><strong>{String(r.payload.name??r.id)}</strong> <button type="button" disabled={challengeBusy||challengeBlocked} onClick={()=>void saveChallenge("challengeManagement",{id:r.id,archived:false}).then(()=>setSelectedChallenge(r.id)).catch(()=>{})}>Restaurar</button>{publication.challenges.some(c=>c.id===r.id)&&<button type="button" disabled={challengeBusy||challengeBlocked} onClick={()=>void unpublishChallenge(r.id)}>Retirar de la página pública</button>}</div>)}</details>}
    {challenges.length > 1 && <nav className="public-challenge-tabs" aria-label="Challenges">
      {challenges.map(item => <button key={item.id} type="button" aria-pressed={currentChallengeId === item.id} className={currentChallengeId === item.id ? "active" : ""} onClick={() => {setSelectedChallenge(item.id);setSelectedCategory("");setSelectedDifficulty("all");}}>{item.name}</button>)}
    </nav>}

    {challenge && <div className="challenge-visual" key={"detail:"+challenge.id}>
      <section className="public-challenge-heading challenge-hero-heading">
        <div className="challenge-hero-copy"><p className="public-section-kicker">CURRENT CHALLENGE</p><div className="challenge-hero-title"><h2>{challenge.name}</h2>{challenge.year && <span className="public-year">{challenge.year}</span>}</div>{challenge.description && <p className="public-challenge-description">{challenge.description}</p>}</div>
      </section>

      {account.snapshot&&challenge.rules&&<details className="challenge-edit"><summary>Reglas generales</summary><p style={{whiteSpace:"pre-wrap"}}>{challenge.rules}</p>{challenge.warnings?.map((w,i)=><p key={i}>{w}</p>)}</details>}{dynamic&&<small>Progreso de la categoría seleccionada. No se suman objetivos de categorías; las condiciones globales requieren revisión manual.</small>}
      {account.verified&&accountChallenges&&account.snapshot&&managedRows.some(r=>r.id===challenge.id)&&<ChallengeNameEditor key={"editor:"+challenge.id} id={challenge.id} name={challenge.name} description={challenge.description??""} rules={challenge.rules??""} save={saveChallenge} disabled={challengeBusy||challengeBlocked} onUnpublish={publication.challenges.some(c=>c.id===challenge.id)?()=>void unpublishChallenge(challenge.id):undefined}/>}
      <section className="public-stats" aria-label="Challenge progress">
        <article className="public-stat public-stat-featured"><span className="public-stat-label"><ChartNoAxesColumnIncreasing size={15} aria-hidden="true"/>{dynamic ? (currentTab ?? "CATEGORY") + " PROGRESS" : "PROGRESS"}</span><strong>{progress}<small>%</small></strong><div className="public-progress-track"><i style={{width: progress + "%"}}/></div></article>
        <article className="public-stat"><span className="public-stat-label"><Layers size={15} aria-hidden="true"/>CRITERIA</span><strong>{target}</strong><small>total</small></article>
        <article className="public-stat"><span className="public-stat-label"><CircleCheck size={15} aria-hidden="true"/>COMPLETED</span><strong>{completed}</strong><small>finished</small></article>
        <article className="public-stat"><span className="public-stat-label"><CircleDashed size={15} aria-hidden="true"/>IN PROGRESS</span><strong>{started + pending}</strong><small>{pending} pending validation</small></article>
        <article className="public-stat"><span className="public-stat-label"><Tv size={15} aria-hidden="true"/>ANIME ASSIGNED</span><strong>{assigned}</strong><small>{dynamic ? "in this category" : "in this challenge"}</small></article>
      </section>

      {tabs.length>1&&<CategoryPills key={"categories:"+challenge.id} selected={currentTab} onSelect={setSelectedCategory} items={tabs.map(tab=>{const items=criteria.filter(c=>categoryParts(c.categoryName).tab===tab);return {id:tab,label:nineties?tab.toUpperCase():tab,completed:items.filter(c=>c.status==="completed").length,target:nineties?targets[tab]:dynamic?(challenge.categories.find(c=>c.name===tab)?.target??items.length):items.length};})}/>}
      <div className="public-list-heading"><div><p className="public-section-kicker">THE LINEUP</p></div><span>{visibleCriteria.length+optionalCatalogue.length} SHOWN</span></div>
      <div className="public-filters challenge-state-filters" aria-label="Filtrar estado">
        {[["all", "Todas"], ["not_started", "Sin empezar"], ["in_progress", "Empezadas"], ["completed", "Finalizadas"], ["pending_validation", "Pendientes"]].map(([value, label]) =>
          <button key={value} type="button" aria-pressed={selectedDifficulty === value} className={selectedDifficulty === value ? "active" : ""} onClick={() => setSelectedDifficulty(value)}>{label}</button>
        )}
      </div>

      {challenge.categories.map(category => {
        const items = visibleCriteria.filter(item => item.categoryId === category.id);
        if (!items.length) return null;
        return <section className="public-category" key={category.id}>
          <div className="public-category-heading"><h3>{categoryParts(category.name).section}</h3><span>{items.length} CRITERIA</span></div>
          <div className="public-grid">
            {items.map(item => <article className="public-item" key={item.id}>
              <div className="public-poster">
                {item.anime[0]?.posterUrl
                  ? <img src={item.anime[0].posterUrl} alt={item.anime[0].title} loading="lazy"/>
                  : <div className="public-no-poster">NO IMAGE</div>}
                {item.anime.length > 1 && <span className="public-anime-count">+{item.anime.length - 1}</span>}
              </div>
              <div className="public-item-content">
                <p className="public-criterion-number"><span>{String(item.order).padStart(2, "0")}</span> {item.title}</p>
                <div className="public-anime-list">{item.anime.map(anime => <a className="public-anime-title" href={"https://myanimelist.net/anime/" + anime.id} target="_blank" rel="noreferrer" key={anime.id}>{anime.title}<span>↗</span></a>)}</div>
                {!item.anime.length && <span className="public-unassigned">Sin anime asignado</span>}
                {(item.startDate||item.finishDate)&&<div className="public-unassigned">{item.startDate&&<div>Started: {item.startDate}</div>}{item.finishDate&&<div>Finished: {item.finishDate}</div>}</div>}
                <span className={"public-status " + item.status}><i/>{statusLabel[item.status]}</span>{item.edit?.assignable&&challenge.editable&&account.verified&&accountChallenges&&account.snapshot&&<CriterionAssignment key={"quick:"+item.edit.packId+":"+item.id} title={item.title} number={item.order} existing={item.anime.map(a=>({id:a.id,title:a.title,image:a.posterUrl}))} catalog={stackCatalog} used={criteria.filter(k=>k.id!==item.id||k.edit?.packId!==item.edit?.packId).flatMap(k=>k.anime.map(a=>a.id))} disabled={challengeBusy||challengeBlocked} onSave={ids=>saveChallenge("criterionAssignments",{packId:item.edit!.packId,id:item.id,ids})}/>} {item.edit&&challenge.editable&&accountChallenges&&account.snapshot&&<CriterionEditor key={item.edit.packId+":"+item.id} id={item.id} edit={item.edit} save={saveChallenge} catalog={stackCatalog} disabled={challengeBusy||challengeBlocked}/>}
              </div>
            </article>)}
          </div>
        </section>;
      })}
      {optionalCatalogue.length>0&&<section className="public-category"><div className="public-category-heading"><h3>Consignas todavía no seleccionadas</h3><span>{optionalCatalogue.length} DISPONIBLES</span></div><p className="public-unassigned">{unselected>0?`Quedan ${unselected} lugares para elegir en ${currentTab}.`:"El cupo de esta dificultad ya está cubierto. Estas son opciones del catálogo, no requisitos pendientes."}</p><div className="public-grid">{optionalCatalogue.map(item=><article className="public-item" key={item.id}><div className="public-poster"><div className="public-no-poster">NO IMAGE</div></div><div className="public-item-content"><p className="public-criterion-number"><span>{String(item.id).padStart(2,"0")}</span> {item.title}</p><span className="public-status not_started"><i/>Sin seleccionar</span>{challenge.editable&&account.verified&&accountChallenges&&account.snapshot&&<CriterionAssignment title={item.title} number={item.id} existing={[]} catalog={stackCatalog} used={criteria.flatMap(k=>k.anime.map(a=>a.id))} disabled={challengeBusy||challengeBlocked} single blockedReason={unselected===0?"Esta dificultad ya tiene sus "+target+" consignas seleccionadas. Elegí otra dificultad con cupo disponible. No se reemplazará ninguna consigna.":undefined} onSave={ids=>saveChallenge("selectNinetiesCriterion",{level:currentTab.toLowerCase(),criterionId:item.id,ids})}/>}{"detail" in item&&item.detail&&<p className="public-unassigned">{item.detail}</p>}</div></article>)}</div></section>}
      {nineties && unselected>0 && selectedDifficulty==="all" && <p className="public-empty">{unselected} consignas todavía por seleccionar.</p>}
      {!visibleCriteria.length&&!optionalCatalogue.length && !(nineties && unselected>0 && selectedDifficulty==="all") && <p className="public-empty">No hay consignas para este estado.</p>}
    </div>}
    </>}
    </div>{section==="feed"&&slug==="vonpeco-challenges"&&(!compactOrbit||orbitOpen)&&<FeedOrbit posts={publication.feedPosts??[]} challenges={publication.challenges??[]} api={API} slug={slug} tag={orbitFilter} onTag={tag=>{setOrbitFilter(tag);if(postId){const u=new URL(window.location.href);u.searchParams.delete("post");window.history.replaceState(null,"",u);setPostId("");}}} onNavigate={navigateSection} onPost={id=>{const u=new URL(window.location.href);u.searchParams.set("post",id);window.history.pushState(null,"",u);setPostId(id);window.scrollTo({top:0,behavior:"auto"});}}/>}</div>
    {window.location.origin==="https://yojohan.net"&&<VisitorsPrivacy/>}
    <footer className="public-footer"><span>yojohan.</span><span>Actualizado {publication.updatedAt ? new Date(publication.updatedAt).toLocaleDateString("es-AR") : "recientemente"}</span></footer>
  </main>;
}
