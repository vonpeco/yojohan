import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {Menu,X,ExternalLink,type LucideIcon} from "lucide-react";
import "./mobile-navigation.css";
type Entry<T extends string>={id:T;label:string;Icon:LucideIcon;primary?:number};
export default function ResponsiveNavigation<T extends string>({items,active,onSelect,publicView=false}:{items:Entry<T>[];active:T;onSelect:(id:T)=>void;publicView?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),[open,setOpen]=useState(false);
 const previousActive=useRef(active);
 // Section content shares the document scroller. Reset after the new content commits.
 useLayoutEffect(()=>{if(previousActive.current!==active){previousActive.current=active;window.scrollTo({top:0,left:0,behavior:"instant"});}},[active]);
 const secondary=items.filter(x=>x.primary===undefined);
 const secondaryActive=secondary.some(x=>x.id===active);
 useEffect(()=>{const mq=window.matchMedia(publicView?"(max-width:900px)":"(max-width:720px)");const change=()=>{if(!mq.matches)dialog.current?.close()};mq.addEventListener("change",change);return()=>mq.removeEventListener("change",change)},[publicView]);
 function choose(id:T){dialog.current?.close();setOpen(false);onSelect(id);if(id===active)window.scrollTo({top:0,left:0,behavior:"instant"});}
 function button(item:Entry<T>,sheet=false){const {id,label,Icon,primary}=item;return <button key={id} type="button" className={(publicView||sheet?"":"nav ")+(active===id?"active ":"")+(sheet?"more-section":primary===undefined?"nav-secondary":"nav-primary")} style={!sheet&&primary!==undefined?{"--mobile-order":primary} as React.CSSProperties:undefined} aria-label={label} title={label} aria-current={!publicView&&active===id?"page":undefined} aria-pressed={publicView?active===id:undefined} onClick={()=>choose(id)}><Icon size={publicView?24:20} aria-hidden="true" focusable="false"/><span className="nav-label">{label}</span></button>}
 function malLink(sheet=false){return <a className={sheet?"more-section more-mal":"public-nav-mal"} aria-label="MyAnimeList" href="https://myanimelist.net/profile/VonPeco" target="_blank" rel="noopener noreferrer" onClick={()=>dialog.current?.close()}><ExternalLink size={24} aria-hidden="true"/><span>MyAnimeList</span></a>}
 return <nav className={publicView?"public-section-nav responsive-nav":"responsive-nav"} aria-label={publicView?"Secciones":"Navegación principal"}>
 {items.map(item=>button(item))}{publicView&&malLink()}
 <button type="button" className={(publicView?"":"nav ")+"nav-more"+(secondaryActive?" active":"")} aria-label="More" aria-haspopup="dialog" aria-expanded={open} onClick={()=>{dialog.current?.showModal();setOpen(true)}}><Menu size={24} aria-hidden="true"/><span className="nav-label">More</span></button>
 <dialog ref={dialog} className="nav-more-sheet" aria-label="More sections" onClose={()=>setOpen(false)} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close()}}>
 <div className="nav-more-inner"><header><strong>More</strong><button type="button" aria-label="Close More" autoFocus onClick={()=>dialog.current?.close()}><X size={22} aria-hidden="true"/></button></header><div className="nav-more-grid">{secondary.map(item=>button(item,true))}{publicView&&malLink(true)}</div></div>
 </dialog></nav>
}
