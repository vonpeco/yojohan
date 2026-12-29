import {useEffect,useState} from "react";
import {Music,AudioLines} from "lucide-react";
import {youtubeVideo} from "./feedYouTube.mjs";
import {createAnimeMusicFilter,recentAnimeListenCount} from "./animeMusic.mjs";

const api="https://api.listenbrainz.org/1/user/vonpeco/";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Track={title:string;cover:string;url:string;service:string;live:boolean};
type State={kind:"loading"|"empty"|"error"}|{kind:"track";track:Track};
function parseTrack(row:any,live:boolean):Track|null{
 const m=row?.track_metadata;
 if(typeof m?.track_name!=="string"||!m.track_name.trim())return null;
 const info=m.additional_info??{},mapping=m.mbid_mapping??{};
 const video=typeof info.origin_url==="string"?youtubeVideo(info.origin_url):null;
 const source=typeof info.music_service==="string"?info.music_service.toLowerCase():"";
 const music=source==="music.youtube.com"||typeof info.origin_url==="string"&&info.origin_url.startsWith("https://music.youtube.com/");
 const release=mapping.caa_release_mbid,id=mapping.caa_id;
 const cover=typeof release==="string"&&uuid.test(release)&&Number.isSafeInteger(id)&&id>0?"https://coverartarchive.org/release/"+release+"/"+id+"-250.jpg":video?"https://i.ytimg.com/vi/"+video.id+"/mqdefault.jpg":"";
 const title=m.track_name.trim().replace(/\s*[\[(](?:official\s+)?(?:music\s+video|official\s+video|official\s+audio|lyric\s+video)[\])]\s*$/i,"").trim()||m.track_name.trim();
 return {title:title.slice(0,240),cover,url:video?(music?"https://music.youtube.com/watch?v="+video.id:video.watch):"",service:music?"YouTube Music":video||source==="youtube.com"?"YouTube":"",live};
}
async function readJson(url:string,signal:AbortSignal){
 const request=new AbortController();
 const abort=()=>request.abort();
 if(signal.aborted)abort();
 else signal.addEventListener("abort",abort,{once:true});
 const timeout=window.setTimeout(abort,10000);
 try{
  const response=await fetch(url,{signal:request.signal,credentials:"omit",cache:"no-store"});
  if(!response.ok)throw Error("Music metadata "+response.status);
  return await response.json();
 }finally{clearTimeout(timeout);signal.removeEventListener("abort",abort);}
}
async function read(endpoint:string,signal:AbortSignal){
 const data=await readJson(api+endpoint,signal);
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
  let storage:Storage|undefined;try{storage=window.localStorage;}catch{}
  const filter=createAnimeMusicFilter({readJson,storage});
  const schedule=()=>{if(!stopped)timer=window.setTimeout(refresh,60000)};
  async function refresh(){
   if(stopped||controller)return;
   if(document.hidden){schedule();return;}
   const c=new AbortController();controller=c;
   try{
    const current=await read("playing-now",c.signal).catch(()=>null);
    if(stopped||c.signal.aborted)return;
    const liveRow=current?.playing_now===true?await filter.find(current.listens.slice(0,1),c.signal):null;
    let track=liveRow?parseTrack(liveRow,true):null;
    if(!track&&!c.signal.aborted){
     const recent=await read("listens?count="+recentAnimeListenCount,c.signal);
     const row=await filter.find(recent.listens,c.signal);
     track=row?parseTrack(row,false):null;
    }
    if(!stopped&&!c.signal.aborted)setState(track?{kind:"track",track}:{kind:"empty"});
   }catch{
    if(!stopped&&!c.signal.aborted)setState(previous=>previous.kind==="track"?{kind:"track",track:{...previous.track,live:false}}:{kind:"error"});
   }
   finally{controller=undefined;schedule();}
  }
  function visible(){if(!document.hidden&&!controller){clearTimeout(timer);void refresh();}}
  void refresh();document.addEventListener("visibilitychange",visible);
  return()=>{stopped=true;clearTimeout(timer);controller?.abort();document.removeEventListener("visibilitychange",visible)};
 },[]);
 const track=state.kind==="track"?state.track:null;
 return <div className="orbit-music" aria-label="Listening activity">
  <small>{track?.live?<AudioLines size={13}/>:<Music size={13}/>} {track&&!track.live?"Last Listened":"Now Listening"}{track?.live&&<span className="orbit-live-dot" aria-label="Live"/>}</small>
  {track?(track.url?<a className="orbit-track orbit-live-track" href={track.url} target="_blank" rel="noopener noreferrer"><Artwork key={track.cover} src={track.cover}/><div><strong>{track.title}</strong>{track.service&&<small>{track.service}</small>}</div></a>:<div className="orbit-track orbit-live-track"><Artwork key={track.cover} src={track.cover}/><div><strong>{track.title}</strong>{track.service&&<small>{track.service}</small>}</div></div>):<small role="status">{state.kind==="loading"?"Conectando con ListenBrainz…":state.kind==="error"?"ListenBrainz no disponible por el momento.":"No hay música de anime reciente."}</small>}
 </div>;
}
