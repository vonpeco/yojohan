import {useEffect,useState} from "react";
import {ExternalLink,Headphones,Play,Music as MusicIcon,ListMusic} from "lucide-react";
import {featuredPlaylists,playlistEmbed,type MusicPlaylist} from "./musicPlaylists.mjs";
import "./music-playlists.css";

type Track={id:string;position:number;title:string;channel:string;cover:string;duration:string;playable:boolean};
type PlaylistDetails={id:string;title:string;channel:string;cover:string;total:number;items:Track[];partial:boolean};
type DetailsState={kind:"loading"|"unavailable"}|{kind:"ready";details:PlaylistDetails};
const videoId=/^[A-Za-z0-9_-]{11}$/;
function safeImage(src:unknown):src is string{
 if(typeof src!=="string"||!src)return false;
 try{const u=new URL(src);return u.protocol==="https:"&&["i.ytimg.com","img.youtube.com"].includes(u.hostname)&&!u.username&&!u.password&&!u.port;}catch{return false;}
}
function isDetails(value:unknown,id:string):value is PlaylistDetails{
 if(!value||typeof value!=="object")return false;
 const d=value as PlaylistDetails;
 return d.id===id&&typeof d.title==="string"&&typeof d.channel==="string"&&typeof d.cover==="string"&&Number.isSafeInteger(d.total)&&typeof d.partial==="boolean"&&Array.isArray(d.items)&&d.items.every(t=>!!t&&videoId.test(t.id)&&Number.isInteger(t.position)&&typeof t.title==="string"&&typeof t.channel==="string"&&typeof t.cover==="string"&&typeof t.duration==="string"&&typeof t.playable==="boolean");
}
function Thumbnail({src}:{src:string}){
 const [failed,setFailed]=useState(false);
 return safeImage(src)&&!failed?<img src={src} alt="" width={112} height={63} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<span className="music-thumb-fallback"><MusicIcon size={20} aria-hidden="true"/></span>;
}
function PlaylistView({playlist}:{playlist:MusicPlaylist}){
 const [state,setState]=useState<DetailsState>({kind:"loading"});
 const [selection,setSelection]=useState<{id:string;position:number;serial:number}|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  const timer=window.setTimeout(()=>{setState({kind:"unavailable"});controller.abort();},10000);
  async function load(){
   try{
    const response=await fetch(import.meta.env.BASE_URL+"api/music/playlist?list="+encodeURIComponent(playlist.id),{signal:controller.signal,credentials:"omit",headers:{Accept:"application/json"}});
    if(!response.ok)throw Error("Unavailable");
    const result:unknown=await response.json();
    if(!isDetails(result,playlist.id))throw Error("Invalid playlist response");
    if(!controller.signal.aborted)setState({kind:"ready",details:result});
   }catch{if(!controller.signal.aborted)setState({kind:"unavailable"});}
   finally{window.clearTimeout(timer);}
  }
  void load();
  return()=>{window.clearTimeout(timer);controller.abort();};
 },[playlist.id]);
 const details=state.kind==="ready"?state.details:null;
 const tracks=details?.items??[];
 const title=details?.title||playlist.title;
 const play=(track?:Track)=>setSelection(previous=>({id:track?.id??"",position:track?.position??-1,serial:(previous?.serial??0)+1}));
 const embed=playlistEmbed(playlist.id,selection?.id??"",!!selection);
 return <div className={"music-layout"+(tracks.length?" has-tracks":"")}>
  <div className="music-player-card">
   <div className="music-video-frame">
    <iframe key={selection?.serial??0} title={"YouTube playlist: "+title} src={embed}
     allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" loading="lazy"/>
   </div>
   <div className="music-playlist-info">
    <div className="music-playlist-title"><h3>{title}</h3>{details?.channel&&<p>{details.channel}</p>}</div>
    {details&&<span className="music-count">{details.total} {details.total===1?"video":"videos"}</span>}
    <div className="music-playlist-actions">
     <button className="music-play-all" type="button" onClick={()=>play()}><Play size={16} fill="currentColor" aria-hidden="true"/> Play all</button>
     <a href={playlist.url} target="_blank" rel="noopener noreferrer" className="music-external"><ExternalLink size={15} aria-hidden="true"/> YouTube</a>
    </div>
   </div>
  </div>
  {tracks.length>0?<div className="music-queue">
   <div className="music-queue-heading"><h3>Playlist</h3><span>{tracks.length}{details?.partial?" shown":""}</span></div>
   <ol className="music-track-list">
    {tracks.map(track=>{
     const active=selection?.position===track.position;
     const row=<><span className="music-track-number">{active?<Play size={14} fill="currentColor" aria-hidden="true"/>:track.position+1}</span><span className="music-track-art"><Thumbnail key={track.cover} src={track.cover}/>{track.duration&&<span className="music-duration">{track.duration}</span>}</span><span className="music-track-text"><strong>{track.title}</strong>{track.channel&&<small>{track.channel}</small>}</span></>;
     return <li key={track.position+"-"+track.id}>{track.playable?<button className={"music-track"+(active?" selected":"")} aria-pressed={active} type="button" onClick={()=>play(track)}>{row}</button>:<a className="music-track music-track-external" href={"https://www.youtube.com/watch?v="+track.id} target="_blank" rel="noopener noreferrer" title="Open on YouTube">{row}<ExternalLink size={14} aria-hidden="true"/></a>}</li>;
    })}
   </ol>
  </div>:state.kind==="unavailable"?<div className="music-native-note"><ListMusic size={18} aria-hidden="true"/><span>Use the playlist menu in the YouTube player to choose a video.</span></div>:null}
 </div>
}

export default function Music(){
 const [id,setId]=useState(featuredPlaylists[0]?.id??"");
 const playlist=featuredPlaylists.find(p=>p.id===id);
 return <div className="music-panel">
  <header className="public-section-heading"><h2>Music</h2><Headphones size={22} aria-hidden="true"/></header>
  {featuredPlaylists.length>1&&<label className="music-picker"><span>Playlist</span><select value={id} onChange={e=>setId(e.target.value)}>{featuredPlaylists.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>}
  {playlist?<PlaylistView key={playlist.id} playlist={playlist}/>:<p>No playlists yet.</p>}
 </div>
}
