import {useEffect,useState} from "react";
import {Music,AudioLines} from "lucide-react";
import {youtubeVideo} from "./feedYouTube.mjs";

const profile="https://listenbrainz.org/user/vonpeco/";
const api="https://api.listenbrainz.org/1/user/vonpeco/";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Track={title:string;artist:string;cover:string;url:string;service:string;live:boolean};
type State={kind:"loading"|"empty"|"error"}|{kind:"track";track:Track};
function parseTrack(row:any,live:boolean):Track|null{
 const m=row?.track_metadata;
 if(typeof m?.track_name!=="string"||!m.track_name.trim()||typeof m.artist_name!=="string"||!m.artist_name.trim())return null;
 const info=m.additional_info??{},mapping=m.mbid_mapping??{};
 const video=typeof info.origin_url==="string"?youtubeVideo(info.origin_url):null;
 const source=typeof info.music_service==="string"?info.music_service.toLowerCase():"";
 const music=source==="music.youtube.com"||typeof info.origin_url==="string"&&info.origin_url.startsWith("https://music.youtube.com/");
 const release=mapping.caa_release_mbid,id=mapping.caa_id;
 const cover=typeof release==="string"&&uuid.test(release)&&Number.isSafeInteger(id)&&id>0?"https://coverartarchive.org/release/"+release+"/"+id+"-250.jpg":video?"https://i.ytimg.com/vi/"+video.id+"/mqdefault.jpg":"";
 return {title:m.track_name.slice(0,240),artist:m.artist_name.slice(0,240),cover,url:video?(music?"https://music.youtube.com/watch?v="+video.id:video.watch):profile,service:music?"YouTube Music":video||source==="youtube.com"?"YouTube":"ListenBrainz",live};
}
async function read(endpoint:string,signal:AbortSignal){
 const response=await fetch(api+endpoint,{signal,credentials:"omit",cache:"no-store"});
 if(!response.ok)throw Error("ListenBrainz "+response.status);
 const data=await response.json();
 if(!Array.isArray(data?.payload?.listens))throw Error("Invalid ListenBrainz response");
 return data.payload;
}
function Artwork({src}:{src:string}){
 const [failed,setFailed]=useState(false);
 return src&&!failed?<img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<span className="orbit-music-placeholder"><Music size={20} aria-hidden="true"/></span>;
}
export default function ListenBrainzMusic(){
 const [state,setState]=useState<State>({kind:"loading"});
 useEffect(()=>{
  let stopped=false,controller:AbortController|undefined,timer:number|undefined;
  const schedule=()=>{if(!stopped)timer=window.setTimeout(refresh,60000)};
  async function refresh(){
   if(stopped||controller)return;
   if(document.hidden){schedule();return;}
   const c=new AbortController();controller=c;
   const timeout=window.setTimeout(()=>c.abort(),10000);
   try{
    const current=await read("playing-now",c.signal);
    let track=current.playing_now===true?parseTrack(current.listens[0],true):null;
    if(!track){const recent=await read("listens?count=1",c.signal);track=parseTrack(recent.listens[0],false);}
    if(!stopped&&!c.signal.aborted)setState(track?{kind:"track",track}:{kind:"empty"});
   }catch{if(!stopped)setState({kind:"error"});}
   finally{clearTimeout(timeout);controller=undefined;schedule();}
  }
  function visible(){if(!document.hidden&&!controller){clearTimeout(timer);void refresh();}}
  void refresh();document.addEventListener("visibilitychange",visible);
  return()=>{stopped=true;clearTimeout(timer);controller?.abort();document.removeEventListener("visibilitychange",visible)};
 },[]);
 const track=state.kind==="track"?state.track:null;
 return <div className="orbit-music" aria-label="Listening activity">
  <small>{track?.live?<AudioLines size={13}/>:<Music size={13}/>} {track&&!track.live?"Last Listened":"Now Listening"}{track?.live&&<span className="orbit-live-dot" aria-label="Live"/>}</small>
  {track?<a className="orbit-track orbit-live-track" href={track.url} target="_blank" rel="noopener noreferrer"><Artwork key={track.cover} src={track.cover}/><div className="orbit-track-copy"><strong title={track.title}>{track.title}</strong><small title={track.artist}>{track.artist}</small></div></a>:<small role="status">{state.kind==="loading"?"Conectando con ListenBrainz…":state.kind==="error"?"ListenBrainz no disponible por el momento.":"Todavía no hay canciones registradas."}</small>}
  <div className="orbit-music-meta">{track&&<small>{track.service}</small>}<a className="orbit-listenbrainz-link" href={profile} target="_blank" rel="noopener noreferrer">ListenBrainz ↗</a></div>
 </div>;
}
