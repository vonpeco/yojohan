import {useState} from "react";
import {CalendarHeart,Trophy} from "lucide-react";
export type FavoriteYear={candidateIds:number[];winnerId:number|null};
export type Favorites=Record<string,FavoriteYear>;
type Entry={node?:{id:number;title:string;start_date?:string;start_season?:{year?:number};main_picture?:{medium?:string}};list_status?:{status?:string;score?:number}};
export default function FavoritesByYear({entries,value,onChange}:{entries:Entry[];value:Favorites;onChange:(next:Favorites)=>void}){
 const [selected,setSelected]=useState<number|null>(null);
 const [query,setQuery]=useState("");
 const [exportError,setExportError]=useState("");
 const yearOf=(e:Entry)=>e.node?.start_season?.year||Number(e.node?.start_date?.slice(0,4));
 const completed=entries.filter(e=>e.node&&e.list_status?.status==="completed");
 const years=Array.from(new Set([...completed.map(yearOf),...Object.keys(value).map(Number)])).filter(y=>Number.isInteger(y)&&y>0).sort((a,b)=>b-a);
 const current=selected===null?null:value[selected]??{candidateIds:[],winnerId:null};
 function update(next:FavoriteYear){if(selected!==null)onChange({...value,[selected]:next});}
 const candidates=selected===null?[]:completed.filter(e=>yearOf(e)===selected&&e.node!.title.toLowerCase().includes(query.toLowerCase()));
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
 return <section className="challenge-layout"><h2><CalendarHeart size={22}/> Favorites by Year</h2><p>Elegí tus favoritos por año de estreno.</p><div><button type="button" onClick={()=>void exportPng(false)}>PNG · Winners Only</button> <button type="button" onClick={()=>void exportPng(true)}>PNG · Winners &amp; Candidates</button>{exportError&&<p role="alert">{exportError}</p>}</div>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(105px,1fr))",gap:12}}>
 {years.map(year=>{const item=value[year];const ids=item?.winnerId?[item.winnerId]:item?.candidateIds.slice(0,4)??[];return <button key={year} type="button" className="secondary" onClick={()=>{setSelected(year);setQuery("");}} style={{minWidth:0,padding:6}}><strong>{year}</strong><div style={{aspectRatio:"2/3",display:"grid",gridTemplateColumns:ids.length>1?"1fr 1fr":"1fr",overflow:"hidden"}}>{ids.length?ids.map(id=>{const n=entries.find(e=>e.node?.id===id)?.node;return n?.main_picture?.medium?<img key={id} src={n.main_picture.medium} alt={n.title} style={{width:"100%",height:"100%",objectFit:"cover",minHeight:0}}/>:<span key={id}>{n?.title??id}</span>}):<span>＋</span>}</div><small>{item?.winnerId?entries.find(e=>e.node?.id===item.winnerId)?.node?.title??"Winner":item?.candidateIds.length?item.candidateIds.length+" candidates":"Pending"}</small></button>})}
 </div>{selected!==null&&current&&<div><h3>{selected} <button type="button" onClick={()=>setSelected(null)}>Cerrar</button></h3><input aria-label="Buscar anime" placeholder="Buscar anime" value={query} onChange={e=>setQuery(e.target.value)}/><p>{current.winnerId?"Winner selected":"Winner not selected"}</p>{current.candidateIds.map(id=><div key={id}>{entries.find(e=>e.node?.id===id)?.node?.title??id} <button type="button" onClick={()=>update({...current,winnerId:current.winnerId===id?null:id})}><Trophy size={16}/>{current.winnerId===id?"Quitar ganador":"Elegir ganador"}</button><button type="button" onClick={()=>update({candidateIds:current.candidateIds.filter(x=>x!==id),winnerId:current.winnerId===id?null:current.winnerId})}>Quitar</button></div>)}{candidates.filter(e=>!current.candidateIds.includes(e.node!.id)).map(e=><div key={e.node!.id}><button type="button" className="secondary" onClick={()=>update({...current,candidateIds:[...current.candidateIds,e.node!.id]})}>＋ {e.node!.title} · {e.list_status?.score||"—"}</button></div>)}</div>}</section>;
}
