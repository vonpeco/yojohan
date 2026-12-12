import {useEffect,useRef,useState,type ReactNode} from "react";
import {ChevronLeft,ChevronRight,Pause,Play,X} from "lucide-react";
import type {FeedPost} from "./AnimeFeed";
import avatar from "../avatar.png";
import "./stories.css";

const day=86400000;
type Props={privateAccount?:boolean,posts:FeedPost[], render:(post:FeedPost)=>ReactNode};

export function FeedStories({posts,render,privateAccount}:Props){
 const [now,setNow]=useState(Date.now);
 const [id,select]=useState("");
 const stories=posts.filter(p=>!p.draft&&p.tags?.includes("historia"))
   .sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt));
 useEffect(()=>{
   const refresh=()=>setNow(Date.now());
   const next=Math.min(...stories.flatMap(p=>[Date.parse(p.createdAt),Date.parse(p.createdAt)+day]).filter(t=>t>now));
   const timer=isFinite(next)?window.setTimeout(refresh,Math.max(0,next-Date.now())):undefined;
   document.addEventListener("visibilitychange",refresh);
   return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",refresh)};
 },[posts,now]);
 const active=stories.filter(p=>now>=Date.parse(p.createdAt)&&now<Date.parse(p.createdAt)+day);
 const index=active.findIndex(p=>p.id===id);
 useEffect(()=>{if(index<0&&id)select("")},[index,id]);
 if(!active.length)return null;
 return <section className="stories" aria-label="Historias">
   <strong>Historias</strong>
   <div>{active.map((p,i)=><button type="button" key={p.id} onClick={()=>select(p.id)}>
     <img src={privateAccount||p.spoiler?avatar:p.gallery?.[0]||(p.media?.kind==="image"?p.media.url:avatar)} alt="" referrerPolicy="no-referrer"/>
     <span>{p.spoiler?"Spoiler":p.animeTitle||"Historia "+(i+1)}</span>
   </button>)}</div>
   {index>=0&&<Viewer key={id} post={active[index]} index={index} total={active.length}
     move={step=>select(step?active[index+step]?.id??"":"")}>{render(active[index])}</Viewer>}
 </section>
}

function Viewer({post,index,total,move,children}:{post:FeedPost,index:number,total:number,move:(step:number)=>void,children:ReactNode}){
 const dialog=useRef<HTMLDialogElement>(null);
 const start=useRef(0);
 const [paused,pause]=useState(!!post.spoiler||post.media?.kind==="video"||post.text.length>240);
 useEffect(()=>{
   const el=dialog.current!;
   el.showModal();
   const hide=()=>{if(document.hidden)pause(true)};
   document.addEventListener("visibilitychange",hide);
   return ()=>{el.close();document.removeEventListener("visibilitychange",hide)};
 },[]);
 return <dialog className="story-view" aria-label="Historia" ref={dialog} onCancel={()=>move(0)}
   onKeyDown={e=>{
     if(e.target instanceof HTMLVideoElement)return;
     if(e.key==="ArrowLeft"&&index)move(-1);
     if(e.key==="ArrowRight")move(1);
   }}>
   <div className="story-progress">{Array.from({length:total},(_,i)=><span key={i}>
     {i===index?<i style={{animationPlayState:paused?"paused":"running"}} onAnimationEnd={()=>move(1)}/>:i<index&&<b/>}
   </span>)}</div>
   <header><img src={avatar} alt=""/>VonPeco · {index+1}/{total}
     <button type="button" aria-label={paused?"Reanudar avance":"Pausar avance"} onClick={()=>pause(!paused)}>{paused?<Play/>:<Pause/>}</button>
     <button type="button" aria-label="Cerrar historia" onClick={()=>move(0)}><X/></button>
   </header>
   <div className="story-content" onClick={()=>pause(true)} onScroll={()=>pause(true)}
     onTouchStart={e=>{start.current=e.touches[0].clientX}}
     onTouchEnd={e=>{const dx=e.changedTouches[0].clientX-start.current;if(dx< -60)move(1);else if(dx>60&&index)move(-1)}}
     onEndedCapture={()=>move(1)}>{children}</div>
   <footer><button type="button" aria-label="Anterior" disabled={!index} onClick={()=>move(-1)}><ChevronLeft/></button>
     <button type="button" aria-label="Siguiente" onClick={()=>move(1)}><ChevronRight/></button></footer>
 </dialog>
}
