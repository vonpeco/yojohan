import {useLayoutEffect,useRef,useState} from "react";
import {CalendarHeart,Trophy,Plus,Check,X,ImageOff} from "lucide-react";
import "./favorites-cards.css";
import {parseFavoriteMalId,includeFavorite,favoriteManualYear} from "./favoriteManual.mjs";
export type FavoriteYear={candidateIds:number[];winnerId:number|null};
export type Favorites=Record<string,FavoriteYear>;
export type FavoriteEntry={node?:{id:number;title:string;media_type?:string;type?:string;start_date?:string;end_date?:string;start_season?:{year?:number};main_picture?:{medium?:string}};list_status?:{status?:string;score?:number}};
type Entry=FavoriteEntry;
const formats=["TV","Movie","OVA","ONA","Special","Music","Other"] as const;
type Format=typeof formats[number];
function formatOf(entry:Entry):Format{const raw=(entry.node?.media_type||entry.node?.type||"").toLowerCase().replace(/[ _-]/g,"");return raw==="tv"?"TV":raw==="movie"?"Movie":raw==="ova"?"OVA":raw==="ona"?"ONA":raw==="special"||raw==="tvspecial"?"Special":raw==="music"?"Music":"Other";}
type YearAnime={id:number;title:string;posterUrl?:string};
export function YearCardContents({year,anime,winnerId,candidateCount,linkAnime=false}:{year:number;anime:YearAnime[];winnerId:number|null;candidateCount:number;linkAnime?:boolean}){
 const winner=winnerId===null?undefined:anime.find(a=>a.id===winnerId);
 return <><strong className="fy-year-label">{year}</strong><div className="fy-year-posters" style={{gridTemplateColumns:anime.length>1?"repeat(2,minmax(0,1fr))":"minmax(0,1fr)",gridTemplateRows:anime.length>2?"repeat(2,minmax(0,1fr))":"minmax(0,1fr)"}}>{anime.length?anime.map(a=>{
 const poster=a.posterUrl?<img src={a.posterUrl} alt={a.title} loading="lazy"/>:<span>{a.title}</span>;
 return linkAnime?<a className="fy-year-poster" key={a.id} href={"https://myanimelist.net/anime/"+a.id} target="_blank" rel="noopener noreferrer" aria-label={a.title}>{poster}</a>:<div className="fy-year-poster" key={a.id}>{poster}</div>;
 }):<span className="fy-year-placeholder">{linkAnime?"—":"＋"}</span>}</div><small className="fy-year-caption">{winnerId!==null?winner?.title??"Winner":candidateCount?candidateCount+(candidateCount===1?" candidate":" candidates"):"Pending"}</small></>;
}
export default function FavoritesByYear({entries,value,onChange,lookupAnime,hideHeading=false}:{entries:Entry[];value:Favorites;onChange:(next:Favorites)=>void;lookupAnime?:(id:number)=>Promise<Entry>;hideHeading?:boolean}){
 const [selected,setSelected]=useState<number|null>(null);
 const editorRef=useRef<HTMLElement>(null);
 const triggerRef=useRef<HTMLButtonElement|null>(null);
 const pendingJump=useRef(false);
 const pendingReturn=useRef(false);
 const [jump,setJump]=useState(0);
 useLayoutEffect(()=>{
   if(selected!==null&&pendingJump.current){pendingJump.current=false;editorRef.current?.scrollIntoView({block:"start",behavior:"instant"});editorRef.current?.focus({preventScroll:true});}
   if(selected===null&&pendingReturn.current){pendingReturn.current=false;triggerRef.current?.scrollIntoView({block:"center",behavior:"instant"});triggerRef.current?.focus({preventScroll:true});}
 },[selected,jump]);
 const [query,setQuery]=useState("");
 const [yearDraft,setYearDraft]=useState("");
 const [manualId,setManualId]=useState("");
 const [manualEntry,setManualEntry]=useState<Entry|null>(null);
 const [manualBusy,setManualBusy]=useState(false);
 const [manualNotice,setManualNotice]=useState("");
 const requestVersion=useRef(0);
 function openYear(year:number,trigger:HTMLButtonElement|null){
  requestVersion.current++;triggerRef.current=trigger;pendingJump.current=true;setSelected(year);setJump(n=>n+1);setQuery("");setFilter("all");setCollapsed([]);setManualId("");setManualEntry(null);setManualBusy(false);setManualNotice("");
 }
 async function findManual(){
  const id=parseFavoriteMalId(manualId);
  if(id===null){setManualNotice("Ingresá un MAL ID válido o un enlace de anime de MAL.");return;}
  const version=++requestVersion.current;setManualEntry(null);setManualBusy(true);setManualNotice("");
  try{
   const found=entries.find(e=>e.node?.id===id&&e.node.title!=="MAL #"+id)??await lookupAnime?.(id);
   if(version!==requestVersion.current)return;
   if(found?.node?.id!==id)throw Error("No se encontró ese ID en el catálogo.");
   setManualEntry(found);
  }catch(e){if(version===requestVersion.current)setManualNotice(e instanceof Error?e.message:"No se pudo consultar ese MAL ID.");}
  finally{if(version===requestVersion.current)setManualBusy(false);}
 }

 const [exportError,setExportError]=useState("");
 const [filter,setFilter]=useState("all");
 const [sort,setSort]=useState("score");
 const [collapsed,setCollapsed]=useState<Format[]>([]);
 const releaseYear=(e:Entry)=>e.node?.start_season?.year||Number(e.node?.start_date?.slice(0,4));
 const endYear=(e:Entry)=>/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(e.node?.end_date??"")?Number(e.node!.end_date!.slice(0,4)):0;
 const yearOf=(e:Entry)=>endYear(e)||releaseYear(e);

 const completed=entries.filter(e=>e.node&&e.list_status?.status==="completed");
 const years=Array.from(new Set([...completed.map(yearOf),...Object.keys(value).map(Number)])).filter(y=>Number.isInteger(y)&&y>0).sort((a,b)=>b-a);
 const current=selected===null?null:value[selected]??{candidateIds:[],winnerId:null};
 function update(next:FavoriteYear){if(selected!==null)onChange({...value,[selected]:next});}
 function addManual(){
  const id=manualEntry?.node?.id;
  if(!current||!id)return;
  try{update(includeFavorite(current,id));setManualNotice("Candidata incluida en "+selected+".");setManualId("");setManualEntry(null);setFilter("all");setQuery("");setCollapsed([]);}
  catch(e){setManualNotice(e instanceof Error?e.message:"No se pudo agregar la candidata.");}
 }
 const yearEntries=selected===null?[]:Array.from(new Map([...completed.filter(e=>yearOf(e)===selected),...(current?.candidateIds??[]).map((id):Entry=>entries.find(e=>e.node?.id===id)??{node:{id,title:"MAL #"+id}})].flatMap(e=>e.node?[[e.node.id,e] as const]:[])).values());
 const candidates=yearEntries.filter(e=>e.node!.title.toLowerCase().includes(query.trim().toLowerCase())&&(filter==="all"||(filter==="saved"?current?.candidateIds.includes(e.node!.id):!current?.candidateIds.includes(e.node!.id)))).sort((a,b)=>sort==="score"?((b.list_status?.score??0)-(a.list_status?.score??0)||a.node!.title.localeCompare(b.node!.title)):a.node!.title.localeCompare(b.node!.title));
 function toggleCandidate(id:number){if(!current)return;const exists=current.candidateIds.includes(id);update(exists?{candidateIds:current.candidateIds.filter(x=>x!==id),winnerId:current.winnerId===id?null:current.winnerId}:{...current,candidateIds:[...current.candidateIds,id]});}
 function toggleWinner(id:number){if(!current)return;update({...current,candidateIds:current.candidateIds.includes(id)?current.candidateIds:[...current.candidateIds,id],winnerId:current.winnerId===id?null:id});}

 async function exportPng(includeCandidates:boolean){
 setExportError("");
 try{
 const rows=years.filter(y=>value[y]?.winnerId||(includeCandidates&&value[y]?.candidateIds.length));
 if(!rows.length)throw new Error("No hay favoritos para exportar.");
 const canvas=document.createElement("canvas");const cols=7,w=150,h=240;canvas.width=cols*w;canvas.height=60+Math.ceil(rows.length/cols)*h;
 const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas no disponible.");
 ctx.fillStyle="#17151f";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#c4b5fd";ctx.font="bold 24px sans-serif";ctx.fillText("yojohan. · Favorites by Year",12,36);
 for(const [i,year] of rows.entries()){
 const x=(i%cols)*w+5,y=60+Math.floor(i/cols)*h;const item=value[year];const ids=item.winnerId?[item.winnerId]:item.candidateIds.slice(0,4);
 ctx.fillStyle="#c4b5fd";ctx.font="bold 18px sans-serif";ctx.fillText(String(year),x,y+20);
 for(const [j,id] of ids.entries()){
 const n=entries.find(e=>e.node?.id===id)?.node;const multi=ids.length>1;const iw=multi?70:140,ih=multi?90:180;const px=x+(multi?j%2*70:0),py=y+28+(multi?Math.floor(j/2)*90:0);
 ctx.fillStyle="#30283e";ctx.fillRect(px,py,iw,ih);
 if(n?.main_picture?.medium){try{const img=new Image();img.crossOrigin="anonymous";img.src=n.main_picture.medium;await img.decode();const scale=Math.max(iw/img.width,ih/img.height);ctx.save();ctx.beginPath();ctx.rect(px,py,iw,ih);ctx.clip();ctx.drawImage(img,px+(iw-img.width*scale)/2,py+(ih-img.height*scale)/2,img.width*scale,img.height*scale);ctx.restore();}catch{ctx.fillStyle="#fff";ctx.font="12px sans-serif";ctx.fillText(n.title,px+3,py+20,iw-6);}}
 }
 ctx.fillStyle="#fff";ctx.font="12px sans-serif";ctx.fillText(item.winnerId?entries.find(e=>e.node?.id===item.winnerId)?.node?.title??"Winner":item.candidateIds.length+" candidates",x,y+225,140);
 }
 const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/png"));if(!blob)throw new Error("No se pudo crear la imagen.");const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="yojohan-favorites.png";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch(e){setExportError(e instanceof Error?e.message:"No se pudo exportar.");}
 }
 return <section className="challenge-layout">{!hideHeading&&<header className="public-section-heading"><h2>Favorites by Year</h2><CalendarHeart size={22} aria-hidden="true"/></header>}<p>Elegí tus favoritos por año de finalización de emisión. Si MAL no informa el final, se utiliza el año de estreno.</p><div><button type="button" onClick={()=>void exportPng(false)}>PNG · Winners Only</button> <button type="button" onClick={()=>void exportPng(true)}>PNG · Winners &amp; Candidates</button>{exportError&&<p role="alert">{exportError}</p>}</div>
 <div className="fy-manual-year"><label>Año manual <input aria-label="Año manual" inputMode="numeric" maxLength={4} placeholder="1985" value={yearDraft} onChange={e=>setYearDraft(e.target.value)}/></label><button type="button" disabled={favoriteManualYear(yearDraft)===null} onClick={e=>{const year=favoriteManualYear(yearDraft);if(year!==null)openYear(year,e.currentTarget);}}>Abrir año</button></div>
 <div className="fy-year-grid">
 {years.map(year=>{const item=value[year];const ids=item?.winnerId?[item.winnerId]:item?.candidateIds.slice(0,4)??[];const anime=ids.map(id=>{const n=entries.find(e=>e.node?.id===id)?.node;return {id,title:n?.title??"MAL #"+id,posterUrl:n?.main_picture?.medium};});return <button key={year} type="button" className="fy-year-card" onClick={e=>openYear(year,e.currentTarget)}><YearCardContents year={year} anime={anime} winnerId={item?.winnerId??null} candidateCount={item?.candidateIds.length??0}/></button>})}
 </div>{selected!==null&&current&&<section ref={editorRef} tabIndex={-1} className="fy-editor" aria-label={"Favoritos de "+selected}>
 <div className="fy-editor-heading"><div><h3>{selected}</h3><p>{current.candidateIds.length} candidates · {current.winnerId?"Winner selected":"Winner not selected"}</p></div><button type="button" className="secondary" onClick={()=>{requestVersion.current++;pendingReturn.current=true;setSelected(null);}}><X size={16}/> Cerrar</button></div>
 <div className="fy-filters"><input aria-label="Buscar anime" placeholder="Buscar anime" value={query} onChange={e=>setQuery(e.target.value)}/><label>Mostrar<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todos</option><option value="available">Sin agregar</option><option value="saved">Candidatas</option></select></label><label>Ordenar<select value={sort} onChange={e=>setSort(e.target.value)}><option value="score">Score</option><option value="title">Título</option></select></label></div>
 <details className="fy-manual-add"><summary>Agregar por MAL ID · excepción de año</summary><p>Incluí una entrada en {selected} aunque MAL la clasifique en otro año. No modifica tu lista ni las otras selecciones.</p><div className="fy-manual-controls"><input aria-label="MAL ID o enlace" placeholder="MAL ID o URL de anime" value={manualId} onChange={e=>{requestVersion.current++;setManualId(e.target.value);setManualEntry(null);setManualBusy(false);setManualNotice("");}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void findManual();}}}/><button type="button" disabled={manualBusy||!manualId.trim()} onClick={()=>void findManual()}>{manualBusy?"Buscando…":"Buscar ID"}</button></div>
 {manualEntry?.node&&<div className="fy-manual-result">{manualEntry.node.main_picture?.medium&&<img src={manualEntry.node.main_picture.medium} alt=""/>}<div><strong>{manualEntry.node.title}</strong><small>MAL #{manualEntry.node.id} · {formatOf(manualEntry)}{yearOf(manualEntry)>0?" · Año MAL: "+yearOf(manualEntry):""}</small></div><button type="button" disabled={current.candidateIds.includes(manualEntry.node.id)} onClick={addManual}>{current.candidateIds.includes(manualEntry.node.id)?"Ya incluida":"Agregar candidata"}</button></div>}
 {manualNotice&&<small role="status">{manualNotice}</small>}</details>
 {!candidates.length&&<p className="fy-empty">No hay anime que coincidan con los filtros.</p>}
 {formats.map(format=>{const group=candidates.filter(e=>formatOf(e)===format);if(!group.length)return null;const isCollapsed=collapsed.includes(format);return <section key={format} className="fy-group" aria-label={format}><h4><button type="button" className="fy-group-heading" aria-expanded={!isCollapsed} onClick={()=>setCollapsed(old=>isCollapsed?old.filter(x=>x!==format):[...old,format])}><span>{format} <small>{group.length}</small></span><span aria-hidden="true">{isCollapsed?"+":"−"}</span></button></h4>{!isCollapsed&&<div className="fy-card-grid">{group.map(entry=>{const n=entry.node!;const saved=current.candidateIds.includes(n.id),winner=current.winnerId===n.id;return <article key={n.id} className={"fy-card"+(winner?" fy-winner":saved?" fy-candidate":"")} aria-label={n.title}>
 <div className="fy-poster">{n.main_picture?.medium?<img src={n.main_picture.medium} alt={n.title} loading="lazy" onError={e=>{e.currentTarget.hidden=true;}}/>:null}<span className="fy-placeholder" aria-hidden="true"><ImageOff size={24}/></span>{winner?<span className="fy-state"><Trophy size={12}/> Winner</span>:saved?<span className="fy-state"><Check size={12}/> Candidate</span>:null}</div>
 <div className="fy-card-info"><a href={"https://myanimelist.net/anime/"+n.id} target="_blank" rel="noopener noreferrer" title={n.title}>{n.title}</a><small>{format} · {selected} · ★ {entry.list_status?.score||"—"}</small>{saved&&(yearOf(entry)!==selected||entry.list_status?.status!=="completed")&&<small className="fy-manual-badge">Inclusión manual{yearOf(entry)>0?" · MAL: "+yearOf(entry):""}</small>}</div>
 <div className="fy-actions"><button type="button" aria-label={(saved?"Quitar candidata: ":"Agregar candidata: ")+n.title} aria-pressed={saved} onClick={()=>toggleCandidate(n.id)}>{saved?<Check size={16}/>:<Plus size={16}/>}<span>Candidate</span></button><button type="button" aria-label={(winner?"Quitar ganador: ":"Elegir ganador: ")+n.title} aria-pressed={winner} onClick={()=>toggleWinner(n.id)}><Trophy size={16}/><span>Winner</span></button></div>
 </article>})}</div>}</section>})}
 </section>}</section>;
}
