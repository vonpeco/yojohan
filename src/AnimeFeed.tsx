import { Ellipsis, ChevronLeft, ChevronRight } from "lucide-react";
import {FeedComments} from "./FeedComments";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { EmbeddedTweet, useTweet, enrichTweet, TweetContainer, TweetHeader, TweetInReplyTo, TweetBody, TweetMedia, TweetInfo, TweetActions, TweetReplies, QuotedTweet } from "react-tweet";
import avatar from "../avatar.png";
import "./anime-feed.css";
import {readPublicXPreview,rememberPublicXPreview} from "./publicXPreviewCache";
import {readFeedImage, uploadFeedImage, type CloudImage} from "./feedMedia";
import type {AccountMedia} from "./accountFeedBridge";
import {youtubeVideo,youtubeTextParts,youtubeEmbed,type YouTubeVideo} from "./feedYouTube.mjs";
export type FeedPost = {id:string;text:string;createdAt:string;visibility:"private"|"public";spoiler:boolean;pinned?:boolean;draft?:boolean;customDate?:boolean;tags?:string[];gallery?:string[];cloudGallery?:CloudImage[];animeId?:number;animeTitle?:string;episode?:number;media?:{kind:"image"|"video";url:string}|CloudImage};
// Only coordinate players in the feed. Do not change any provider URL, playback
// transport, poster, or fallback. Native players retain their playback position.
let activeFeedPlayback:{owner:symbol;stop:()=>void}|null=null;
function useFeedPlayback(stop:()=>void){
 const owner=useRef(Symbol("feed-player"));
 function claim(){
  const previous=activeFeedPlayback;
  if(previous?.owner===owner.current)return;
  activeFeedPlayback={owner:owner.current,stop};
  previous?.stop();
 }
 function release(){if(activeFeedPlayback?.owner===owner.current)activeFeedPlayback=null;}
 useEffect(()=>{const id=owner.current;return()=>{if(activeFeedPlayback?.owner===id)activeFeedPlayback=null;};},[]);
 return {claim,release};
}
function YouTubePreview({video}:{video:YouTubeVideo}) {
 const [playing,setPlaying]=useState(false);
 // Close the cross-origin iframe rather than modifying the YouTube embed/API.
 const playback=useFeedPlayback(()=>setPlaying(false));
 const [thumbnail,setThumbnail]=useState("maxresdefault");
 const [imageFailed,setImageFailed]=useState(false);
 const id=video.id;
 const fallback=()=>{if(thumbnail==="maxresdefault")setThumbnail("mqdefault");else if(thumbnail==="mqdefault")setThumbnail("hqdefault");else setImageFailed(true);};
 return <div className="feed-youtube">{playing?<iframe title="Video de YouTube" src={youtubeEmbed(video,window.location.origin)} referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" allowFullScreen/>:<button type="button" className="feed-youtube-preview" aria-label="Reproducir video de YouTube" onClick={()=>{playback.claim();setPlaying(true);}}>{!imageFailed&&<img src={"https://i.ytimg.com/vi/"+id+"/"+thumbnail+".jpg"} alt="" loading="lazy" referrerPolicy="no-referrer" onLoad={e=>{if(thumbnail!=="hqdefault"&&e.currentTarget.naturalWidth<320)fallback();}} onError={fallback}/>}<span className="feed-youtube-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></span></button>}<div className="feed-youtube-actions"><a className="feed-youtube-source" href={video.watch} target="_blank" rel="noopener" referrerPolicy="strict-origin-when-cross-origin">Ver en YouTube ↗</a>{playing&&<button type="button" className="feed-chip" onClick={()=>{playback.release();setPlaying(false);}}>Cerrar reproductor</button>}</div>{playing&&<small className="feed-youtube-help">Si el video no se reproduce aquí, podés abrirlo directamente en YouTube.</small>}</div>;
}
function PhotoCarousel({slides,own=false}:{slides:ReactNode[];own?:boolean}) {
 const rail=useRef<HTMLDivElement>(null);
 const [edges,setEdges]=useState({start:true,end:false});
 function updateEdges(){
  const el=rail.current;if(!el)return;
  const start=el.scrollLeft<=2,end=el.scrollLeft+el.clientWidth>=el.scrollWidth-2;
  setEdges(previous=>previous.start===start&&previous.end===end?previous:{start,end});
 }
 useEffect(()=>{
  const el=rail.current;if(!el)return;
  updateEdges();
  const observer=new ResizeObserver(updateEdges);
  observer.observe(el);
  return()=>observer.disconnect();
 },[slides.length]);
 function move(direction:number){
  const el=rail.current;if(!el)return;
  const first=el.children[0] as HTMLElement|undefined,second=el.children[1] as HTMLElement|undefined;
  const step=first&&second?second.offsetLeft-first.offsetLeft:el.clientWidth;
  el.scrollBy({left:direction*step,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
 }
 return <div className={"feed-photo-carousel"+(own?" feed-gallery":"")} role="group" aria-label="Galería de imágenes">
  <div className="feed-photo-rail" ref={rail} onScroll={updateEdges} tabIndex={0} aria-label="Desplazar imágenes" onKeyDown={event=>{if(event.target!==event.currentTarget)return;if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();move(event.key==="ArrowLeft"?-1:1)}}}>
   {slides.map((slide,index)=><div className="feed-photo-slide" key={index}>{slide}</div>)}
  </div>
  <button type="button" className="feed-photo-arrow previous" aria-label="Imagen anterior" disabled={edges.start} onClick={()=>move(-1)}><ChevronLeft size={21} aria-hidden="true"/></button>
  <button type="button" className="feed-photo-arrow next" aria-label="Imagen siguiente" disabled={edges.end} onClick={()=>move(1)}><ChevronRight size={21} aria-hidden="true"/></button>
 </div>;
}
function ImageSlide({url,alt,index,onError}:{url:string;alt:string;index:number;onError?:()=>void}){
 return <a className="feed-photo-link" href={url} target="_blank" rel="noopener noreferrer" aria-label={"Abrir imagen "+(index+1)}><img src={url} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={onError}/></a>;
}
function CloudAttachment({image,api,syncCode,slug,postId,preview=false,accountMedia,carouselIndex}:{
 image:CloudImage;api:string;syncCode?:string;slug?:string;postId?:string;preview?:boolean;accountMedia?:AccountMedia;carouselIndex?:number
}) {
 const [src,setSrc]=useState("");
 const [error,setError]=useState(false);
 useEffect(()=>{
  if(!syncCode&&!accountMedia) return;
  const controller=new AbortController();
  let objectUrl="";
  setSrc("");
  setError(false);
  (accountMedia?accountMedia.read(image,controller.signal):readFeedImage(api,syncCode!,image,controller.signal)).then(blob=>{
   if(controller.signal.aborted) return;
   objectUrl=URL.createObjectURL(blob);
   setSrc(objectUrl);
  }).catch(()=>{if(!controller.signal.aborted)setError(true)});
  return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[api,image,syncCode,accountMedia]);
 const publicSrc=slug&&postId ? api+"/api/media?"+new URLSearchParams({slug,post:postId,media:image.mediaId}) : "";
 const source=syncCode||accountMedia?src:publicSrc;
 if(error)return <small role="status">Imagen no disponible.</small>;
 if(!source)return syncCode||accountMedia?<small role="status">Cargando imagen…</small>:null;
 if(carouselIndex!==undefined)return <ImageSlide url={source} index={carouselIndex} alt="Imagen adjunta" onError={()=>setError(true)}/>;
 return <img className={"feed-media"+(preview?" feed-preview":"")} src={source}
  alt={preview?"Vista previa del adjunto":"Imagen adjunta"} loading="lazy" referrerPolicy="no-referrer"
  onError={()=>setError(true)}/>;
}
function AttachedVideo({url}:{url:string}){
 const video=useRef<HTMLVideoElement>(null);
 const playback=useFeedPlayback(()=>video.current?.pause());
 return <video ref={video} className="feed-media" src={url} controls preload="none" playsInline onPlay={e=>{if(!e.currentTarget.paused)playback.claim();}}/>;
}
function Media({post,api,syncCode,slug}:{post:FeedPost;api?:string;syncCode?:string;slug?:string}) {
 if(post.gallery&&post.gallery.length>1)return <PhotoCarousel own slides={post.gallery.map((url,i)=><ImageSlide key={i} url={url} alt={"Imagen adjunta "+(i+1)} index={i}/>)} />;
 if(post.gallery?.length)return <div className={"feed-gallery gallery-"+post.gallery.length}>{post.gallery.map((url,i)=><a key={i} href={url} target="_blank" rel="noopener noreferrer" aria-label={"Abrir imagen "+(i+1)}><img src={url} alt={"Imagen adjunta "+(i+1)} loading="lazy" referrerPolicy="no-referrer"/></a>)}</div>;
 const m=post.media;
 if(!m)return null;
 if(m.kind==="cloudinary"&&api){
  const images=[m,...(post.cloudGallery??[])];
  const attachments=images.map((image,index)=><CloudAttachment key={image.mediaId} image={image} api={api} syncCode={syncCode} slug={slug} postId={post.id} carouselIndex={images.length>1?index:undefined}/>);
  return images.length===1?attachments[0]:<PhotoCarousel own slides={attachments}/>;
 }
 if(m.kind==="cloudinary")return null;
 if(!/^https:\/\//i.test(m.url))return null;
 const video=youtubeVideo(m.url);
 if(video)return <YouTubePreview key={video.id+":"+video.start} video={video}/>;
 return m.kind==="video"?<><AttachedVideo url={m.url}/><a className="feed-anime" href={m.url} target="_blank" rel="noopener noreferrer">Abrir video ↗</a></>:<img className="feed-media" src={m.url} alt="Imagen adjunta" loading="lazy" referrerPolicy="no-referrer"/>;
}
function splitXPost(text: string) {
 const links = /https:\/\/(?:(?:www|mobile)\.)?(?:x|twitter)\.com\/(?:[a-z0-9_]{1,15}|i\/web)\/status\/(\d{1,20})(?:\/(?:photo|video)\/\d+)?(?:\?[^\s<>"'()[\]]*)?(?=$|[\s.,!?;:)\]}>])/gi;
 for (const match of text.matchAll(links)) {
  const start = match.index;
  const preceding = start > 0 ? text[start - 1] : "";
  if (preceding && !/[\s([<{]/.test(preceding)) continue;
  return {
   id: match[1],
   url: "https://x.com/i/web/status/" + match[1],
   comment: (text.slice(0, start) + text.slice(start + match[0].length)).trim(),
  };
 }
 return null;
}

function XPreviewFallback({id}:{id:string}){
 return <div className="feed-native-fallback"><a className="feed-chip" href={"https://x.com/i/web/status/"+id} target="_blank" rel="noopener noreferrer">Ver en X ↗</a></div>;
}
class XPreviewBoundary extends Component<{children:ReactNode;id:string},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?<XPreviewFallback id={this.props.id}/>:this.props.children;}
}
function YojohanVideo({urls,poster,id,gif}:{urls:string[];poster:string;id:string;gif:boolean}){
 const [source,setSource]=useState(0);
 const url=urls[source];
 const [status,setStatus]=useState<"idle"|"playing"|"error">("idle");
 const video=useRef<HTMLVideoElement>(null);
 const autoStart=useRef(true);
 const playback=useFeedPlayback(()=>{
  // A paused player's later source fallback must not restart it over a newer video.
  autoStart.current=false;
  if(video.current)video.current.pause();
  else setStatus("idle");
 });
 const nextSource=()=>{if(source+1<urls.length)setSource(source+1);else{playback.release();setStatus("error");}};
 function start(){autoStart.current=true;playback.claim();setStatus("playing");}
 useEffect(()=>{
  if(status!=="playing")return;
  const timer=window.setTimeout(()=>{if(!video.current||video.current.readyState<2)nextSource();},8000);
  return()=>clearTimeout(timer);
 },[status,source]);
 if(status==="playing")return <video key={url} ref={video} src={url} crossOrigin={url.startsWith("https://yojohan-video.madcapsoru.workers.dev/")?"anonymous":undefined} poster={poster} controls autoPlay={autoStart.current} playsInline muted={gif} loop={gif} preload="metadata" onPlay={e=>{if(!e.currentTarget.paused){autoStart.current=true;playback.claim();}}} onError={nextSource} style={{width:"100%",display:"block",borderRadius:12}}/>;
 return <div style={{position:"relative",overflow:"hidden",borderRadius:12}}>
  <img src={poster} alt="Miniatura del video" referrerPolicy="no-referrer" loading="lazy" style={{width:"100%",display:"block"}}/>
  <div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:8,background:status==="error"?"rgba(15,11,26,.55)":"transparent"}}>
   {status==="idle"?<button type="button" className="feed-native-play" aria-label="Reproducir video" title="Reproducir video" onClick={start}><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l12-7z" fill="currentColor"/></svg></button>:<><a className="feed-chip" href={"https://x.com/i/web/status/"+id} target="_blank" rel="noopener noreferrer">Ver en X ↗</a></>}
  </div>
 </div>;
}
type FxMedia={url?:string;thumbnail_url?:string;type?:string;formats?:{url?:string;container?:string;bitrate?:number}[]};
type FxPost={id:string;text:string;author:{name:string;screen_name:string;avatar_url?:string};media?:{photos?:FxMedia[];videos?:FxMedia[]};quote?:unknown};
function trustedXMedia(value:unknown,host:string){
 if(typeof value!=="string")return "";
 try{const url=new URL(value);return url.protocol==="https:"&&url.hostname===host&&!url.username&&!url.password&&!url.port?url.href:"";}catch{return "";}
}
type NativeTweet=NonNullable<ReturnType<typeof useTweet>["data"]>;
type XPreviewSnapshot={kind:"native";data:NativeTweet}|{kind:"alternate";data:FxPost};
function validFxPost(t:unknown,id:string):t is FxPost{
 const v=t as FxPost|null;
 return !!v&&v.id===id&&typeof v.text==="string"&&typeof v.author?.name==="string"&&typeof v.author?.screen_name==="string";
}
function readXPreviewSnapshot(id:string):XPreviewSnapshot|null{
 const cached=readPublicXPreview(id);
 if(!cached)return null;
 if(cached.kind==="alternate"&&validFxPost(cached.data,id))return {kind:"alternate",data:cached.data};
 if(cached.kind==="native"){
  const t=cached.data as NativeTweet;
  if(t?.id_str===id&&typeof t.text==="string"&&t.user&&t.entities)return {kind:"native",data:t};
 }
 return null;
}
// A bad cached object cannot permanently hide a later valid network response.
class XPreviewSnapshotCard extends Component<{id:string;snapshot:XPreviewSnapshot},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 componentDidUpdate(prev:Readonly<{id:string;snapshot:XPreviewSnapshot}>){if(this.state.failed&&prev.snapshot.data!==this.props.snapshot.data)this.setState({failed:false});}
 render(){const {id,snapshot}=this.props;return this.state.failed?<XPreviewFallback id={id}/>:snapshot.kind==="native"?<NativeXCard id={id} data={snapshot.data}/>:<FxXCard id={id} post={snapshot.data}/>;}
}
function AlternateXPreview({id,cached}:{id:string;cached:XPreviewSnapshot|null}){
 const [post,setPost]=useState<FxPost|null>(null);
 const [loading,setLoading]=useState(true);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  const timer=window.setTimeout(()=>controller.abort(),8000);
  let active=true;
  setLoading(true);setPost(null);
  fetch("https://api.fxtwitter.com/status/"+id,{signal:controller.signal,credentials:"omit",referrerPolicy:"no-referrer"})
   .then(async response=>{if(!response.ok)throw Error();return response.json();})
   .then(result=>{const t=result?.tweet;if(result?.code!==200||!validFxPost(t,id))throw Error();if(active){setPost(t);rememberPublicXPreview(id,{kind:"alternate",data:t});}})
   .catch(()=>{/* Preserve the last successful preview on transient failures. */}).finally(()=>{if(active)setLoading(false);window.clearTimeout(timer);});
  return()=>{active=false;controller.abort();window.clearTimeout(timer);};
 },[id,attempt]);
 // Keep the existing error fallback visible during an explicit retry, so the
 // ordered timeline does not collapse again after the first load has settled.
 if(loading)return cached?<XPreviewSnapshotCard id={id} snapshot={cached}/>:attempt>0?<><XPreviewFallback id={id}/><button type="button" className="feed-chip" disabled>Reintentando vista previa…</button></>:null;
 if(!post&&cached)return <XPreviewSnapshotCard id={id} snapshot={cached}/>;
 if(!post)return <><XPreviewFallback id={id}/><button type="button" className="feed-chip" onClick={()=>setAttempt(n=>n+1)}>Reintentar vista previa</button></>;
 return <XPreviewSnapshotCard id={id} snapshot={{kind:"alternate",data:post}}/>;
}
function FxPostContents({post,quoted=false}:{post:FxPost;quoted?:boolean}){
 const avatar=trustedXMedia(post.author.avatar_url,"pbs.twimg.com");
 const photos=(Array.isArray(post.media?.photos)?post.media.photos:[]).slice(0,4).map(photo=>trustedXMedia(photo?.url,"pbs.twimg.com")).filter(Boolean);
 const videos=(Array.isArray(post.media?.videos)?post.media.videos:[]).slice(0,4);
 const author=<><strong>{post.author.name}</strong><span>@{post.author.screen_name}</span></>;
 return <>
  <div className={"feed-fx-author"+(quoted?" feed-fx-quoted-author":"")}>
   {avatar&&<img src={avatar} alt="" loading="lazy" referrerPolicy="no-referrer"/>}
   {quoted?<a className="feed-fx-author-details" href={"https://x.com/i/web/status/"+post.id} target="_blank" rel="noopener noreferrer" aria-label={"Ver publicación citada de "+post.author.name+" en X"}>{author}</a>:<div className="feed-fx-author-details">{author}</div>}
  </div>
  <p className="feed-fx-text">{post.text}</p>
  {photos.length>1?<PhotoCarousel slides={photos.map((url,index)=><ImageSlide key={index} url={url} alt={"Imagen de X "+(index+1)} index={index}/>)}/>:photos[0]?<img src={photos[0]} alt="Imagen de X" loading="lazy" referrerPolicy="no-referrer" style={{width:"100%",display:"block",borderRadius:12,marginTop:8}}/>:null}
  {videos.map((item,index)=>{const formats=Array.isArray(item?.formats)?item.formats:[];const sources=[...new Set([item?.url,...formats.filter(v=>v?.container==="mp4").map(v=>v.url)].map(url=>trustedXMedia(url,"video.twimg.com")).filter(url=>url&&new URL(url).pathname.endsWith(".mp4")))].map(url=>"https://yojohan-video.madcapsoru.workers.dev/api/video?url="+encodeURIComponent(url));const poster=trustedXMedia(item?.thumbnail_url,"pbs.twimg.com");return poster?<div key={index} style={{marginTop:8}}>{sources.length?<YojohanVideo urls={sources} poster={poster} id={post.id} gif={item?.type==="gif"}/>:<img src={poster} alt="Miniatura del video" referrerPolicy="no-referrer" loading="lazy" style={{width:"100%",borderRadius:12}}/>}</div>:null;})}
 </>;
}
function FxQuotedPost({quote,parentId}:{quote:unknown;parentId:string}){
 if(!quote||typeof quote!=="object")return null;
 const candidate=quote as {id?:unknown;type?:unknown};
 const id=typeof candidate.id==="string"&&/^[1-9]\d{0,19}$/.test(candidate.id)&&candidate.id!==parentId?candidate.id:null;
 // FxTwitter can return an unavailable/tombstone quote. Keep the parent
 // visible even if the quoted author, media or identifier is missing.
 const post=id&&candidate.type!=="tombstone"&&validFxPost(quote,id)?quote:null;
 return <section className="feed-native-quote" aria-label="Publicación citada">
  {post?<FxPostContents key={post.id} post={post} quoted/>:<small>{id?<a href={"https://x.com/i/web/status/"+id} target="_blank" rel="noopener noreferrer">Publicación citada no disponible · Ver en X</a>:"Publicación citada no disponible"}</small>}
 </section>;
}
function FxXCard({id,post}:{id:string;post:FxPost}){
 return <div className="feed-native-x" data-theme="dark"><TweetContainer>
  <FxPostContents post={post}/>
  <FxQuotedPost quote={post.quote} parentId={id}/>
  <XPreviewFallback id={id}/>
 </TweetContainer></div>;
}
function NativeXPost({id,allowAlternate}:{id:string;allowAlternate:boolean}){
 const {data,error,isLoading}=useTweet(id);
 const [timedOut,setTimedOut]=useState(false);
 const [snapshot]=useState(()=>allowAlternate?readXPreviewSnapshot(id):null);
 const [hedge,setHedge]=useState(false);
 useEffect(()=>{if(!allowAlternate||snapshot)return;const timer=window.setTimeout(()=>setHedge(true),1200);return()=>window.clearTimeout(timer);},[id,allowAlternate,snapshot]);
 const cached=allowAlternate?snapshot:null;
 useEffect(()=>{const timer=window.setTimeout(()=>setTimedOut(true),8000);return()=>clearTimeout(timer)},[id]);
 useEffect(()=>{if(allowAlternate&&data&&!error&&data.id_str===id)rememberPublicXPreview(id,{kind:"native",data});},[allowAlternate,data,error,id]);
 if(data&&!error)return <XPreviewSnapshotCard id={id} snapshot={{kind:"native",data}}/>;
 if(error||timedOut||!isLoading||hedge)return allowAlternate?<AlternateXPreview id={id} cached={cached}/>:<XPreviewFallback id={id}/>;
 return cached?<XPreviewSnapshotCard id={id} snapshot={cached}/>:null;
}
function NativeXCard({id,data}:{id:string;data:NativeTweet}){
  const tweet=enrichTweet(data);
  const photoUrls=(entry:typeof tweet|NonNullable<typeof tweet.quoted_tweet>)=>(entry.mediaDetails??[]).filter(item=>item.type==="photo").map(item=>trustedXMedia(item.media_url_https,"pbs.twimg.com")).filter(Boolean);
  const renderPhotos=(urls:string[])=><PhotoCarousel slides={urls.map((url,index)=><ImageSlide key={index} url={url} alt={"Imagen de X "+(index+1)} index={index}/>)}/>;
  const renderMedia=(entry:typeof tweet|NonNullable<typeof tweet.quoted_tweet>)=>{
   const photos=entry.mediaDetails?.filter(item=>item.type==="photo");
   const videos=entry.mediaDetails?.filter(item=>item.type==="video"||item.type==="animated_gif")??[];
   const urls=photoUrls(entry);
   return <>{urls.length>1?renderPhotos(urls):!!photos?.length&&<TweetMedia tweet={{...entry,mediaDetails:photos}}/>}{videos.map((item,index)=>{
    const variants=("video_info" in item?item.video_info?.variants.filter(v=>v.content_type==="video/mp4"&&v.url.startsWith("https://video.twimg.com/")).sort((a,b)=>(b.bitrate??0)-(a.bitrate??0)):[])??[];
    const urls=[...new Set(variants.map(v=>"https://yojohan-video.madcapsoru.workers.dev/api/video?url="+encodeURIComponent(v.url)))];
    return <div key={index} style={{marginTop:"0.75rem",overflow:"hidden",border:"var(--tweet-border)",borderRadius:12}}>{urls.length?<YojohanVideo urls={urls} poster={item.media_url_https} id={id} gif={item.type==="animated_gif"}/>:<XPreviewFallback id={id}/>}</div>;
   })}</>;
  };
  const quote=tweet.quoted_tweet;
  const hasVideo=(entry:typeof tweet|NonNullable<typeof quote>)=>entry.mediaDetails?.some(item=>item.type==="video"||item.type==="animated_gif");
  const quotedPhotos=quote?photoUrls(quote):[];
  if(photoUrls(tweet).length<=1&&quotedPhotos.length<=1&&!hasVideo(tweet)&&!(quote&&hasVideo(quote)))return <div className="feed-native-x" data-theme="dark"><EmbeddedTweet tweet={data}/></div>;
  return <div className="feed-native-x" data-theme="dark"><TweetContainer><TweetHeader tweet={tweet}/>{tweet.in_reply_to_status_id_str&&<TweetInReplyTo tweet={tweet}/>}<TweetBody tweet={tweet}/>{renderMedia(tweet)}{quote&&<><QuotedTweet tweet={{...quote,mediaDetails:quotedPhotos.length>1?[]:quote.mediaDetails?.filter(item=>item.type==="photo")}}/>{quotedPhotos.length>1&&renderPhotos(quotedPhotos)}{hasVideo(quote)&&renderMedia({...quote,mediaDetails:quote.mediaDetails?.filter(item=>item.type!=="photo")})}</>}<TweetInfo tweet={tweet}/><TweetActions tweet={tweet}/><TweetReplies tweet={tweet}/></TweetContainer></div>;
}
function XPostEmbed({id,allowAlternate}: {id:string;allowAlternate:boolean}) {
 return <div className="feed-x-card"><XPreviewBoundary key={id} id={id}><NativeXPost id={id} allowAlternate={allowAlternate}/></XPreviewBoundary></div>;
}

function feedDate(value:string) {
 const date=new Date(value);
 if (!Number.isFinite(date.getTime())) return "";
 const seconds=Math.max(0,Math.floor((Date.now()-date.getTime())/1000));
 if(seconds<60)return seconds+"s";
 if(seconds<3600)return Math.floor(seconds/60)+"m";
 if(seconds<86400)return Math.floor(seconds/3600)+"h";
 return date.toLocaleDateString("en-US",{month:"short",day:"numeric",...(date.getFullYear()!==new Date().getFullYear()?{year:"numeric"}:{})});
}

function PostContent({post,api,syncCode,slug,privateAccount=false}:{post:FeedPost;api?:string;syncCode?:string;slug?:string;privateAccount?:boolean}) {
 const [revealed,setRevealed]=useState(false);
 const [mediaAllowed,setMediaAllowed]=useState(false);
 const xPost=splitXPost(post.text);
 const comment=xPost?.comment??post.text;
 const parts=youtubeTextParts(comment);
 const attached=post.media&&post.media.kind!=="cloudinary"?youtubeVideo(post.media.url):null;
 const videos=[...new Map(parts.flatMap(p=>p.video&&p.video.id!==attached?.id?[[p.video.id,p.video] as const]:[])).values()];
 const visibleComment=parts.filter(part=>!part.video).map(part=>part.text).join("").trim();
 const text=visibleComment&&<p className="feed-text">{visibleComment}</p>;
 const media=privateAccount&&!mediaAllowed&&(xPost||post.media||post.gallery?.length||videos.length)?<button type="button" className="feed-chip" onClick={()=>setMediaAllowed(true)}>Mostrar multimedia</button>:<>{xPost&&<XPostEmbed key={xPost.id} id={xPost.id} allowAlternate={!privateAccount&&post.visibility==="public"&&!post.draft}/>}<Media post={post} api={api} syncCode={syncCode} slug={slug}/>{videos.map(video=><YouTubePreview key={video.id+":"+video.start} video={video}/>)}</>;
 return post.spoiler
  ? <details onToggle={e=>setRevealed(e.currentTarget.open)}><summary>Mostrar spoiler</summary>{text}{revealed&&media}</details>
  : <>{text}{media}</>;
}
function FeedLike({api,slug,post}:{api:string;slug:string;post:string}){
 const [visitor]=useState(()=>{try{const old=localStorage.getItem("feed-like-visitor");if(old&&/^[a-f0-9-]{36}$/.test(old))return old;const id=crypto.randomUUID();localStorage.setItem("feed-like-visitor",id);return id}catch{return ""}});
 const [state,setState]=useState<{count:number;liked:boolean}|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 const url=api+"/api/likes?"+new URLSearchParams({slug,post,visitor});
 useEffect(()=>{if(!visitor)return;let active=true;fetch(url).then(async r=>{if(!r.ok)throw Error();return r.json()}).then(v=>{if(active)setState(v)}).catch(()=>{});return()=>{active=false}},[url,visitor]);
 if(!state)return null;
 return <><button className={"feed-like"+(state.liked?" liked":"")} type="button" aria-label={state.liked?"Quitar me gusta":"Me gusta"} aria-pressed={state.liked} disabled={busy} onClick={async()=>{setBusy(true);setError(false);try{const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({liked:!state.liked})});if(!r.ok)throw Error();setState(await r.json())}catch{setError(true)}finally{setBusy(false)}}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg>{state.count}</button>{error&&<small role="status">No se pudo guardar el like.</small>}</>;
}
export function FeedTimeline({posts,onEdit,onDelete,onPin,managePost,manageBusy=false,likesApi,slug,mediaApi,syncCode,streamlined=false,privateAccount=false,externalQuery}:{externalQuery?:string;managePost?:(post:FeedPost,operation:"edit"|"pin"|"unpin"|"delete",text?:string)=>Promise<void>;manageBusy?:boolean;streamlined?:boolean;privateAccount?:boolean;likesApi?:string;slug?:string;mediaApi?:string;syncCode?:string;posts:FeedPost[];onEdit?:(post:FeedPost)=>void;onDelete?:(id:string)=>void;onPin?:(id:string)=>void}) {
 const [query,setQuery]=useState("");
 const [copied,setCopied]=useState("");
 const [openMenu,setOpenMenu]=useState("");
 const [editingPost,setEditingPost]=useState<FeedPost|null>(null),[editingText,setEditingText]=useState("");
 useEffect(()=>{if(!managePost){setOpenMenu("");setEditingPost(null);setEditingText("");}},[!!managePost]);
 const postLink=(id:string)=>{const u=new URL(window.location.href);u.searchParams.set("post",id);u.hash="";return u.href};
 const [animeFilter,setAnimeFilter]=useState("all");
 const [tagFilter,setTagFilter]=useState("");
 const [visibilityFilter,setVisibilityFilter]=useState("all");
 const normalize=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const animeOptions=[...new Map(posts.filter(p=>p.animeId!=null).map(p=>[String(p.animeId),p.animeTitle||"MAL #"+p.animeId])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
 const tagOptions=[...new Set(posts.flatMap(p=>(p.tags??[]).map(t=>normalize(t))))].sort();
 const visible=posts.filter(p=>(!tagFilter||(p.tags??[]).some(t=>normalize(t)===tagFilter))&&(animeFilter==="all"||(animeFilter==="none"?p.animeId==null:String(p.animeId)===animeFilter))&&(!onEdit||visibilityFilter==="all"||p.visibility===visibilityFilter)&&normalize([p.spoiler&&!onEdit?"":p.text,p.animeTitle??"",...(p.tags??[]),p.episode?"EP "+p.episode:""].join(" ")).includes(normalize((externalQuery??query).trim())));
 const nativePreview=streamlined&&!privateAccount&&!onEdit&&new URLSearchParams(window.location.search).get("feedStyle")!=="classic";
 return <section className={"feed-timeline"+(!onEdit||privateAccount?" feed-journal":"")+(nativePreview?" feed-native-preview":"")} aria-label="Feed">{!onEdit&&!streamlined&&<header className="feed-journal-heading"><div><h2>Feed</h2><p lang="en">Anime journal</p></div><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4a16 16 0 0 1 16 16M4 11a9 9 0 0 1 9 9"/><circle cx="5" cy="19" r="1" fill="currentColor"/></svg></header>}{!streamlined&&<div className="feed-picker feed-timeline-filters"><div className="feed-search-wrap"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg><input type="search" aria-label="Buscar publicaciones" placeholder="Buscar publicaciones" value={query} onChange={e=>setQuery(e.target.value)}/></div><div className="feed-options"><select aria-label="Filtrar por anime" value={animeFilter} onChange={e=>setAnimeFilter(e.target.value)} style={{maxWidth:"100%",minWidth:0}}><option value="all">Todos los anime</option><option value="none">Sin anime asociado</option>{animeOptions.map(([id,title])=><option key={id} value={id}>{title}</option>)}</select>{tagOptions.length>0&&<select aria-label="Filtrar por etiqueta" value={tagFilter} onChange={e=>setTagFilter(e.target.value)}><option value="">Todas las etiquetas</option>{tagOptions.map(t=><option key={t} value={t}>#{t}</option>)}</select>}{onEdit&&<select aria-label="Filtrar visibilidad" value={visibilityFilter} onChange={e=>setVisibilityFilter(e.target.value)}><option value="all">Todas</option><option value="public">Públicas</option><option value="private">Privadas</option></select>}<button type="button" className="feed-chip" onClick={()=>{setQuery("");setTagFilter("");setAnimeFilter("all");setVisibilityFilter("all")}}>Limpiar</button></div><small className="feed-notice">{visible.length} de {posts.length} publicaciones</small></div>}{streamlined&&tagFilter&&<button type="button" className="feed-chip" onClick={()=>setTagFilter("")}>Quitar filtro de etiqueta</button>}{[...visible].sort((a,b)=>Number(b.pinned===true)-Number(a.pinned===true)||Date.parse(b.createdAt)-Date.parse(a.createdAt)).map(p=>{const xPost=splitXPost(p.text);const sharedX=streamlined&&!privateAccount&&!onEdit&&!!xPost;const xOnly=sharedX&&xPost?.comment===""&&!p.spoiler&&!p.media&&!p.gallery?.length&&!p.cloudGallery?.length&&!p.animeTitle&&p.episode==null;const attachedVideo=p.media&&p.media.kind!=="cloudinary"&&!p.gallery?.length?youtubeVideo(p.media.url):null;const textVideos=youtubeTextParts(splitXPost(p.text)?.comment??p.text).flatMap(part=>part.video?[part.video]:[]);const youtubeLinks=[...new Map([...(attachedVideo?[attachedVideo]:[]),...textVideos].map(video=>[video.watch,video] as const)).values()];const headerVideo=streamlined&&!privateAccount&&!onEdit&&!p.spoiler&&!sharedX&&youtubeLinks.length===1?youtubeLinks[0]:null;return <article className={"feed-post"+(sharedX?" feed-post-shared-x":"")+(xOnly?" feed-post-x-only":"")+(headerVideo?" feed-post-shared-youtube":"")} key={p.id}><div className="feed-post-content"><div className="feed-post-author"><img className="feed-avatar" src={avatar} alt=""/><div className="feed-byline"><strong>vonpeco</strong><small><time dateTime={p.createdAt} title={new Date(p.createdAt).toLocaleString("es-AR")}>{feedDate(p.createdAt)}</time></small>{p.pinned&&<span className="feed-pinned"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 3 5 5-4 2-3 5-5-5 5-3 2-4ZM9 10l-4 4 5 5 4-4M7 17l-4 4"/></svg>Publicación fijada</span>}{onEdit&&<span className="feed-meta">{p.visibility==="private"?"Privado":"Público"}</span>}</div>{sharedX&&<span className="feed-shared-x-label">Compartido desde X</span>}{headerVideo&&<a className="feed-shared-youtube-label" href={headerVideo.watch} target="_blank" rel="noopener noreferrer" aria-label="Ver en YouTube">Compartido desde YouTube</a>}{managePost&&<div className="feed-post-management" style={{marginLeft:"auto",position:"relative",flexShrink:0}}><button type="button" className="feed-action" aria-label="Administrar publicación" aria-expanded={openMenu===p.id} disabled={manageBusy} onClick={()=>setOpenMenu(openMenu===p.id?"":p.id)}>⋯</button>{openMenu===p.id&&<div className="feed-options" style={{position:"absolute",right:0,top:"100%",zIndex:5,background:"var(--surface, #19171f)",border:"1px solid #403a4a",borderRadius:8,padding:8,minWidth:130,display:"flex",flexDirection:"column",alignItems:"stretch"}}><button type="button" className="feed-chip" disabled={manageBusy} onClick={()=>{setOpenMenu("");setEditingPost(p);setEditingText(p.text);}}>Editar texto</button><button type="button" className="feed-chip" disabled={manageBusy} onClick={()=>{setOpenMenu("");void managePost(p,p.pinned?"unpin":"pin").catch(()=>{});}}>{p.pinned?"Desfijar":"Fijar"}</button><button type="button" className="feed-chip" disabled={manageBusy} onClick={()=>{setOpenMenu("");if(window.confirm("Eliminar esta publicación del Feed público?"))void managePost(p,"delete").catch(()=>{});}}>Eliminar</button></div>}</div>}</div>{editingPost?.id===p.id&&managePost&&<div className="feed-options" style={{display:"flex",flexDirection:"column",alignItems:"stretch"}}><textarea aria-label="Editar texto de publicación" maxLength={4000} value={editingText} onChange={e=>setEditingText(e.target.value)} disabled={manageBusy}/><div className="feed-options"><button type="button" className="feed-chip" disabled={manageBusy||editingText===editingPost.text||(!editingText.trim()&&!p.media&&!p.gallery?.length)} onClick={()=>{void managePost(editingPost,"edit",editingText).then(()=>{setEditingPost(null);setEditingText("");}).catch(()=>{});}}>Guardar</button><button type="button" className="feed-chip" disabled={manageBusy} onClick={()=>{setEditingPost(null);setEditingText("");}}>Cancelar</button></div></div>}{(p.animeTitle||p.episode!=null)&&<div className="feed-anime-context">{p.animeTitle&&<span>{p.animeTitle}</span>}{p.episode!=null&&<span>[Episode {p.episode}]</span>}</div>}<PostContent post={p} api={mediaApi??likesApi} slug={slug} syncCode={syncCode} privateAccount={privateAccount}/>{!!p.tags?.length&&<div className={"feed-tags"+(sharedX&&p.tags.every(t=>normalize(t)==="x")?" feed-x-only-tags":"")}>{p.tags.map(t=><button type="button" className={"feed-chip"+(sharedX&&normalize(t)==="x"?" feed-x-redundant-tag":"")} key={t} onClick={()=>setTagFilter(normalize(t))}>#{t}</button>)}</div>}{!onEdit&&p.visibility!=="private"&&<div className="feed-post-actions feed-public-actions">{likesApi&&slug&&<FeedLike api={likesApi} slug={slug} post={p.id}/>}{likesApi&&slug?<FeedComments api={likesApi} slug={slug} post={p.id} share={<button type="button" className="feed-action" aria-label="Compartir publicación" onClick={async()=>{try{await navigator.clipboard.writeText(postLink(p.id));setCopied(p.id)}catch{window.prompt("Copiá el enlace",postLink(p.id))}}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M5 13v8h14v-8"/></svg><span>{copied===p.id?"Copiado":"Compartir"}</span></button>}/>:<button type="button" className="feed-action" aria-label="Compartir publicación" onClick={async()=>{try{await navigator.clipboard.writeText(postLink(p.id));setCopied(p.id)}catch{window.prompt("Copiá el enlace",postLink(p.id))}}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M5 13v8h14v-8"/></svg><span>{copied===p.id?"Copiado":"Compartir"}</span></button>}</div>}{onEdit&&<div className="feed-post-actions"><button type="button" onClick={()=>onEdit(p)}>Editar</button>{onPin&&p.visibility==="public"&&<button type="button" onClick={()=>onPin(p.id)}>{p.pinned?"Desfijar":"Fijar"}</button>}{onDelete&&<button type="button" onClick={()=>{if(window.confirm("Eliminar esta publicación?"))onDelete(p.id)}}>Eliminar</button>}</div>}</div></article>})}{!visible.length&&<p className="feed-empty">{posts.length?"No hay publicaciones que coincidan con los filtros.":"Todavía no hay publicaciones."}</p>}</section>;
}
const emojiGroups=[{"name":"Caras","items":[{"emoji":"😀","label":"sonrisa"},{"emoji":"😂","label":"risa"},{"emoji":"🤣","label":"carcajada"},{"emoji":"🥹","label":"emoción"},{"emoji":"😭","label":"llanto"},{"emoji":"😍","label":"enamorado"},{"emoji":"🥰","label":"cariño"},{"emoji":"😎","label":"genial"},{"emoji":"🤔","label":"pensar"},{"emoji":"😮","label":"sorpresa"},{"emoji":"😳","label":"vergüenza"},{"emoji":"😤","label":"enfado"},{"emoji":"💀","label":"calavera"},{"emoji":"🤡","label":"payaso"},{"emoji":"🫠","label":"derretido"},{"emoji":"🥺","label":"suplicar"},{"emoji":"😩","label":"cansancio"},{"emoji":"😴","label":"dormir"},{"emoji":"😅","label":"nervios"},{"emoji":"😆","label":"risa"},{"emoji":"🙃","label":"revés"},{"emoji":"😏","label":"sonrisa"},{"emoji":"😱","label":"miedo"},{"emoji":"🤯","label":"explosión"}]},{"name":"Gestos","items":[{"emoji":"👀","label":"ojos"},{"emoji":"🙌","label":"celebración"},{"emoji":"👏","label":"aplauso"},{"emoji":"👍","label":"pulgar"},{"emoji":"👎","label":"pulgar abajo"},{"emoji":"🫶","label":"corazón manos"},{"emoji":"🙏","label":"gracias"},{"emoji":"✌️","label":"paz"},{"emoji":"🤝","label":"acuerdo"},{"emoji":"💪","label":"fuerza"}]},{"name":"Corazones","items":[{"emoji":"💜","label":"violeta"},{"emoji":"❤️","label":"rojo"},{"emoji":"🩷","label":"rosa"},{"emoji":"💙","label":"azul"},{"emoji":"🖤","label":"negro"},{"emoji":"🤍","label":"blanco"},{"emoji":"💔","label":"roto"},{"emoji":"💕","label":"amor"},{"emoji":"✨","label":"brillo"},{"emoji":"🔥","label":"fuego"},{"emoji":"💯","label":"cien"},{"emoji":"⭐","label":"estrella"}]},{"name":"Anime y otros","items":[{"emoji":"🎬","label":"cine"},{"emoji":"🤖","label":"robot"},{"emoji":"🗿","label":"estatua"},{"emoji":"🎉","label":"fiesta"},{"emoji":"🎵","label":"música"},{"emoji":"🎮","label":"juego"},{"emoji":"🍿","label":"pochoclo"},{"emoji":"🍜","label":"ramen"},{"emoji":"🌸","label":"flor"},{"emoji":"🌙","label":"luna"},{"emoji":"☀️","label":"sol"},{"emoji":"🚀","label":"cohete"},{"emoji":"⚔️","label":"espadas"},{"emoji":"🎨","label":"arte"},{"emoji":"📺","label":"televisión"}]}];
export default function AnimeFeed({posts,onChange,anime,api,syncCode,composerOnly=false,onPublish,accountDraftOnly=false,accountMode=false,accountMedia}:{accountDraftOnly?:boolean;accountMode?:boolean;accountMedia?:AccountMedia;api:string;syncCode:string;posts:FeedPost[];onChange:(posts:FeedPost[])=>void|Promise<void>;composerOnly?:boolean;onPublish?:(post:FeedPost,onConfirmed?:()=>void)=>Promise<void>;anime:{id:number;title:string}[]}) {
 const defaultVisibility = composerOnly&&!accountDraftOnly ? "public" : "private";
 const [showMore,setShowMore]=useState(false);
 const [saving,setSaving]=useState(false);
 const [saveError,setSaveError]=useState("");
 const saveInFlight=useRef(false);
 const pendingId=useRef<string | null>(null);
 const pendingDate=useRef<string|null>(null);
 const [draft,setDraft]=useState<FeedPost|null>(null);
 const [body,setBody]=useState("");
 const [tags,setTags]=useState<string[]>([]);
 const [tagInput,setTagInput]=useState("");
 const [showTags,setShowTags]=useState(false);
 const tagKey=(t:string)=>t.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const cleanTag=(t:string)=>t.trim().replace(/^#+/,"").trim().replace(/\s+/g," ");
 const pendingTag=cleanTag(tagInput);
 const allTags=pendingTag&&!tags.some(t=>tagKey(t)===tagKey(pendingTag))?[...tags,pendingTag]:tags;
 const validTags=allTags.length<=10&&allTags.every(t=>t.length>0&&t.length<=30);
 const addTag=()=>{if(validTags){setTags(allTags);setTagInput("")}};
 const suggestedTags=[...new Map(posts.flatMap(p=>(p.tags??[]).map(t=>[tagKey(t),t] as const))).values()].filter(t=>!tags.some(x=>tagKey(x)===tagKey(t))&&tagKey(t).includes(tagKey(pendingTag))).slice(0,8);
 const [customDate,setCustomDate]=useState("");
 const [showDate,setShowDate]=useState(false);
 const localDate=(iso:string)=>{const d=new Date(iso);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
 const validDate=!customDate||Number.isFinite(new Date(customDate).getTime());
 const [mediaUrl,setMediaUrl]=useState("");
 const [extraImages,setExtraImages]=useState<string[]>([]);
 const images=[mediaUrl,...extraImages].map(url=>url.trim()).filter(Boolean);
 const validUrl=(url:string)=>/^https:\/\/[^\s]+$/i.test(url)&&url.length<=2048;
 const [cloudImages,setCloudImages]=useState<CloudImage[]>([]);
 const [uploadError,setUploadError]=useState("");
 const [uploading,setUploading]=useState(false);
 const upload=useRef<AbortController|null>(null);
 useEffect(()=>()=>upload.current?.abort(),[api,syncCode]);
 async function attachImages(files:File[]) {
  if(!files.length||upload.current)return;
  if(cloudImages.length+files.length>4){
   setUploadError("Podés adjuntar hasta cuatro imágenes.");
   return;
  }
  if(files.some(file=>file.size>5*1024*1024)){
   setUploadError("Cada imagen puede pesar hasta 5 MiB.");
   return;
  }
  const controller=new AbortController();
  upload.current=controller;
  setUploadError("");
  setUploading(true);
  try {
   for(const file of files){
    const image=await (accountMedia?accountMedia.upload(file,controller.signal):uploadFeedImage(api,syncCode,file,controller.signal));
    if(controller.signal.aborted)return;
    setCloudImages(items=>[...items,image]);
    setMediaUrl("");
    setExtraImages([]);
    setMediaKind("image");
   }
  } catch(error) {
   if(!controller.signal.aborted)setUploadError(error instanceof Error?error.message:"No se pudo subir la imagen.");
  } finally {
   if(upload.current===controller){upload.current=null;setUploading(false)}
  }
 }
 function clearUpload() {
  upload.current?.abort();
  upload.current=null;
  setUploading(false);
  setUploadError("");
 }

 const [showMedia,setShowMedia]=useState(false);
 const [mediaKind,setMediaKind]=useState<"image"|"video">("image");
 const validMedia=mediaKind==="image"?images.length<=4&&images.every(validUrl):!extraImages.length&&(!mediaUrl||validUrl(mediaUrl));
 const hasMedia=cloudImages.length>0||(mediaKind==="image"?images.length>0:!!mediaUrl);
 const [animeId,setAnimeId]=useState("");
 const [episode,setEpisode]=useState("");
 const [spoiler,setSpoiler]=useState(false);
 const [visibility,setVisibility]=useState<FeedPost["visibility"]>(defaultVisibility);
 useEffect(()=>{if(accountMode)setVisibility(defaultVisibility);},[accountMode,defaultVisibility]);
 const [showAnime,setShowAnime]=useState(false);
 const [search,setSearch]=useState("");
 const input=useRef<HTMLTextAreaElement>(null);
 const [showEmoji,setShowEmoji]=useState(false);
 const [emojiQuery,setEmojiQuery]=useState("");
 const [emojiGroup,setEmojiGroup]=useState("Caras");
 const [recentEmoji,setRecentEmoji]=useState<string[]>(()=>{try{const v=JSON.parse(localStorage.getItem("feed-recent-emoji")||"[]");return Array.isArray(v)?v.filter(x=>typeof x==="string"&&emojiGroups.some(g=>g.items.some(i=>i.emoji===x))).slice(0,16):[]}catch{return []}});
 const insertEmoji=(emoji:string)=>{const el=input.current;const start=el?.selectionStart??body.length;const end=el?.selectionEnd??start;const next=body.slice(0,start)+emoji+body.slice(end);if(next.length>4000)return;setBody(next);const recent=[emoji,...recentEmoji.filter(x=>x!==emoji)].slice(0,16);setRecentEmoji(recent);try{localStorage.setItem("feed-recent-emoji",JSON.stringify(recent))}catch{}requestAnimationFrame(()=>{input.current?.focus();input.current?.setSelectionRange(start+emoji.length,start+emoji.length)})};
 const emojiItems=emojiQuery.trim()?emojiGroups.flatMap(g=>g.items).filter(i=>(i.emoji+" "+i.label).toLowerCase().includes(emojiQuery.trim().toLowerCase())):emojiGroup==="Recientes"?recentEmoji.map(emoji=>({emoji,label:emojiGroups.flatMap(g=>g.items).find(i=>i.emoji===emoji)?.label??emoji})):emojiGroups.find(g=>g.name===emojiGroup)?.items??[];

 const reset=()=>{setShowMore(false);pendingId.current=null;pendingDate.current=null;setSaveError("");clearUpload();setCloudImages([]);setDraft(null);setTags([]);setTagInput("");setShowTags(false);setCustomDate("");setShowDate(false);setShowEmoji(false);setEmojiQuery("");setShowMedia(false);setBody("");setMediaUrl("");setExtraImages([]);setMediaKind("image");setAnimeId("");setEpisode("");setSpoiler(false);setVisibility(defaultVisibility);setShowAnime(false);setSearch("")};
 const edit=(p:FeedPost)=>{pendingId.current=null;pendingDate.current=null;setSaveError("");clearUpload();setCloudImages(p.media?.kind==="cloudinary"?[p.media,...(p.cloudGallery??[])]:[]);setDraft(p);setTags(p.tags??[]);setTagInput("");setShowTags(!!p.tags?.length);setCustomDate(p.draft?(p.customDate?localDate(p.createdAt):""):localDate(p.createdAt));setShowDate(false);setShowEmoji(false);setEmojiQuery("");setShowMedia(Boolean(p.media||p.gallery?.length));setBody(p.text);setMediaUrl(p.gallery?.[0]??(p.media?.kind==="cloudinary"?"":p.media?.url??""));setExtraImages(p.gallery?.slice(1)??[]);setMediaKind(p.media?.kind==="video"?"video":"image");setAnimeId(String(p.animeId||""));setEpisode(String(p.episode||""));setSpoiler(p.spoiler);setVisibility(p.draft?defaultVisibility:p.visibility);setShowAnime(false);input.current?.focus();input.current?.scrollIntoView({block:"center"})};
 const selected=anime.find(a=>String(a.id)===animeId)??(draft?.animeId&&String(draft.animeId)===animeId?{id:draft.animeId,title:draft.animeTitle??"MAL #"+draft.animeId}:undefined);
 const matches=anime.filter(a=>a.title.toLowerCase().includes(search.toLowerCase())).slice(0,30);
 const save=async(asDraft:boolean)=>{asDraft=asDraft||accountDraftOnly||accountMode&&visibility==="private";if(saveInFlight.current||(uploading||(!body.trim()&&!hasMedia))||!validMedia||!validDate||!validTags||body.length>4000||(episode&&(!Number.isSafeInteger(Number(episode))||Number(episode)<1)))return;const p:FeedPost={id:draft?.id??pendingId.current??(accountMode||accountDraftOnly?"private-feed:":"")+crypto.randomUUID(),createdAt:customDate?(draft&&localDate(draft.createdAt)===customDate?draft.createdAt:new Date(customDate).toISOString()):(accountMode?(draft?.createdAt??pendingDate.current??new Date().toISOString()):new Date().toISOString()),customDate:!!customDate,text:body.trim(),tags:allTags,media:cloudImages[0]??(mediaKind==="video"&&mediaUrl?{kind:"video",url:mediaUrl}:images.length===1?{kind:"image",url:images[0]}:undefined),cloudGallery:cloudImages.length>1?cloudImages.slice(1):undefined,gallery:!cloudImages.length&&mediaKind==="image"&&images.length>1?images:undefined,visibility:asDraft?"private":visibility,draft:asDraft,spoiler,pinned:!asDraft&&visibility==="public"&&posts.find(x=>x.id===draft?.id)?.pinned===true,animeId:selected?.id,animeTitle:selected?.title,episode:episode?Number(episode):undefined};
  saveInFlight.current=true;
  setSaving(true);
  setSaveError("");
  try {
    if(onPublish&&p.visibility==="public"&&!p.draft) await onPublish(p,accountMode?reset:undefined);
    else await onChange([...posts.filter(x=>x.id!==p.id),p]);
    reset();
  } catch(error) {
    pendingId.current=p.id;pendingDate.current=p.createdAt;
    setSaveError(error instanceof Error?error.message:"No se pudo guardar la publicación.");
  } finally {
    saveInFlight.current=false;
    setSaving(false);
  }
 };
 const episodeField=<label className="feed-chip feed-episode">EP <input aria-label="Episodio" type="number" min="1" step="1" placeholder="—" value={episode} onChange={e=>setEpisode(e.target.value)}/></label>;
 const composerButtons=<><button className={"feed-chip"+(showEmoji?" selected":"")} type="button" aria-expanded={showEmoji} aria-label="Emojis" title="Emojis" onClick={()=>setShowEmoji(v=>!v)}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 008 0M9 9h.01M15 9h.01"/></svg><span>Emojis</span></button><button className={"feed-chip"+(showMedia||hasMedia||extraImages.length>0?" selected":"")} type="button" aria-label="Multimedia" title="Multimedia" aria-expanded={showMedia} onClick={()=>setShowMedia(v=>!v)}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/></svg><span>Multimedia</span></button><button className="feed-chip" type="button" aria-expanded={showAnime} onClick={()=>setShowAnime(!showAnime)} aria-label={selected?.title??"Agregar anime"} title={selected?.title??"Agregar anime"}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="2"/><path d="m10 8 5 3-5 3zM9 21h6"/></svg><span>{selected?.title??"Agregar anime"}</span></button>{!composerOnly&&episodeField}<button className={"feed-chip"+(spoiler?" selected":"")} type="button" aria-label="Spoiler" title="Spoiler" aria-pressed={spoiler} onClick={()=>setSpoiler(!spoiler)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10 10a3 3 0 004 4M6 6C3 8 2 12 2 12s4 7 10 7c2 0 4-.7 5-1.5M9 5c1-.5 2-.5 3-.5 6 0 10 7.5 10 7.5s-1 2-3 4"/></svg><span>Spoiler</span></button></>;
 const postSettings=<><div className="feed-tag-editor"><button type="button" className="feed-chip" aria-expanded={showTags} onClick={()=>setShowTags(v=>!v)}># Etiquetas{tags.length?" ("+tags.length+")":""}</button>{showTags&&<div className="feed-picker"><div className="feed-tags">{tags.map(t=><button key={t} type="button" className="feed-chip" aria-label={"Quitar etiqueta "+t} onClick={()=>setTags(tags.filter(x=>x!==t))}>#{t} ×</button>)}</div><div className="feed-tag-input"><input aria-label="Nueva etiqueta" placeholder="Ej. Sakuga" maxLength={31} value={tagInput} onChange={e=>setTagInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();addTag()}}}/><button type="button" className="feed-chip" disabled={!pendingTag||!validTags} onClick={addTag}>Agregar</button></div>{!validTags&&<small>Hasta 10 etiquetas de 30 caracteres.</small>}<div className="feed-tags">{suggestedTags.map(t=><button type="button" key={t} className="feed-chip" disabled={tags.length>=10} onClick={()=>{setTags([...tags,t]);setTagInput("")}}>+ {t}</button>)}</div></div>}</div><div className="feed-date"><button type="button" className="feed-chip" aria-expanded={showDate} onClick={()=>setShowDate(v=>!v)}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>{customDate?new Date(customDate).toLocaleString("es-AR"):"Fecha actual"}</button>{showDate&&<div className="feed-date-fields"><label>Fecha y hora local <input type="datetime-local" aria-label="Fecha y hora de publicación" value={customDate} onChange={e=>setCustomDate(e.target.value)}/></label><button type="button" className="feed-chip" onClick={()=>setCustomDate("")}>Usar fecha actual</button></div>}</div></>;
 const visibilityButton=accountDraftOnly?<span className="feed-chip">Borrador privado</span>:<button type="button" className="feed-chip feed-visibility" onClick={()=>setVisibility(v=>v==="private"?"public":"private")} title={visibility==="private"?"Privado":"Público"} aria-label={"Visibilidad: "+(visibility==="private"?"Privada":"Pública")}><svg viewBox="0 0 24 24" aria-hidden="true">{visibility==="private"?<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/></>:<><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></>}</svg><span>{visibility==="private"?"Privado":"Público"}</span></button>;
 const draftButton=<>{(!draft||draft.draft)&&<button className="feed-chip" type="button" disabled={(uploading||(!body.trim()&&!hasMedia))||!validMedia||!validDate} onClick={()=>void save(true)}>Guardar borrador</button>}</>;
 const postButton=<button className="feed-send" type="submit" disabled={(uploading||(!body.trim()&&!hasMedia))||!validMedia}>{saving?"Guardando…":accountDraftOnly||accountMode&&visibility==="private"?"Guardar borrador":draft?.draft?"Publicar":draft?"Guardar":"Post"}</button>;
 return <section className="feed-shell"><form className={"feed-composer"+(composerOnly?" feed-composer-compact":"")} onSubmit={e=>{e.preventDefault();void save(false)}}>
 <img className="feed-avatar" src={avatar} alt="vonpeco"/><fieldset disabled={saving} className="feed-composer-content">{draft&&<small className="feed-anime">{draft.draft?"Editando borrador":"Editando publicación"}</small>}<textarea ref={input} aria-label="Publicación" placeholder="Qué estás viendo?" maxLength={4000} rows={3} value={body} onChange={e=>setBody(e.target.value)}/>
 <div className="feed-options feed-composer-actions">
 {composerButtons}
 {composerOnly&&<><button type="button" className="feed-chip feed-more" aria-label="Más opciones" title="Más opciones" aria-expanded={showMore} onClick={()=>setShowMore(v=>!v)}><Ellipsis aria-hidden="true"/></button>{visibilityButton}{postButton}</>}
 </div>
 {showEmoji&&<div className="feed-picker feed-emoji-picker" aria-label="Selector de emojis"><input type="search" aria-label="Buscar emojis" placeholder="Buscar emojis" value={emojiQuery} onChange={e=>setEmojiQuery(e.target.value)}/><div className="feed-emoji-tabs">{["Recientes",...emojiGroups.map(g=>g.name)].map(name=><button type="button" key={name} className={"feed-chip"+(emojiGroup===name?" selected":"")} aria-pressed={emojiGroup===name} onClick={()=>{setEmojiGroup(name);setEmojiQuery("")}}>{name}</button>)}</div><div className="feed-emoji-grid">{emojiItems.map(i=><button key={i.emoji} type="button" aria-label={i.label} title={i.label} onClick={()=>insertEmoji(i.emoji)}>{i.emoji}</button>)}</div>{!emojiItems.length&&<small>{emojiGroup==="Recientes"&&!emojiQuery?"Todavía no usaste emojis.":"Sin resultados."}</small>}</div>}
 {showAnime&&<div className="feed-picker"><input aria-label="Buscar anime" placeholder="Buscar en tu lista" value={search} onChange={e=>setSearch(e.target.value)}/><div className="feed-results"><button type="button" onClick={()=>{setAnimeId("");setShowAnime(false)}}>Sin anime asociado</button>{matches.map(a=><button key={a.id} type="button" onClick={()=>{setAnimeId(String(a.id));setShowAnime(false);setSearch("")}}>{a.title}</button>)}{!matches.length&&<small>No hay resultados en tu lista.</small>}</div></div>}
 {(showMedia||hasMedia||extraImages.length>0)&&<div className="feed-picker feed-attachment">{(syncCode||accountMedia)&&<label>Subir imágenes <input aria-label="Subir imágenes" type="file" multiple disabled={uploading||cloudImages.length>=4} accept="image/jpeg,image/png,image/gif,image/webp" onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value="";void attachImages(files)}}/></label>}
 {uploading&&<small role="status">Subiendo imágenes…</small>}{uploadError&&<small role="alert">{uploadError}</small>}
 {cloudImages.map((image,index)=><div key={image.mediaId}>
  <CloudAttachment image={image} api={api} syncCode={syncCode} accountMedia={accountMedia} preview/>
  <button type="button" className="feed-chip" disabled={uploading} onClick={()=>setCloudImages(items=>items.filter(item=>item.mediaId!==image.mediaId))}>Quitar imagen {index+1}</button>
 </div>)}
 {!cloudImages.length&&<><label>Adjuntar multimedia <select aria-label="Tipo de multimedia" value={mediaKind} onChange={e=>{setMediaKind(e.target.value as "image"|"video");setExtraImages([])}} disabled={extraImages.length>0}><option value="image">Imagen / GIF</option><option value="video">Video / YouTube</option></select></label><input aria-label="Enlace multimedia" type="url" placeholder="https://..." value={mediaUrl} onChange={e=>{clearUpload();setMediaUrl(e.target.value)}} maxLength={2048}/>{!validMedia&&<small>Usá un enlace HTTPS válido.</small>}{mediaUrl&&<button type="button" className="feed-chip" onClick={()=>setMediaUrl("")}>Quitar adjunto</button>}{mediaKind==="image"&&<><div className="feed-gallery-inputs">{extraImages.map((url,i)=><div key={i}><input type="url" aria-label={"Enlace imagen "+(i+2)} placeholder="https://..." maxLength={2048} value={url} onChange={e=>setExtraImages(v=>v.map((x,j)=>j===i?e.target.value:x))}/><button type="button" className="feed-chip" aria-label={"Quitar imagen "+(i+2)} onClick={()=>setExtraImages(v=>v.filter((_,j)=>j!==i))}>×</button></div>)}</div>{extraImages.length<3&&<button type="button" className="feed-chip" onClick={()=>setExtraImages(v=>[...v,""])}>+ Agregar imagen</button>}<small>{images.length}/4 imágenes o GIF</small>{validMedia&&images.length>0&&<div className={"feed-gallery gallery-"+images.length}>{images.map((url,i)=><img key={i} src={url} alt={"Vista previa "+(i+1)} referrerPolicy="no-referrer"/>)}</div>}</>}</>}</div>}{composerOnly
   ? showMore&&<div className="feed-picker feed-more-options">{episodeField}{postSettings}{!accountDraftOnly&&draftButton}<small>{body.length}/4000</small></div>
   : <>{postSettings}<div className="feed-toolbar">{visibilityButton}<div className="feed-submit"><small>{body.length}/4000</small>{draftButton}{postButton}</div></div></>}
 {draft&&<button className="feed-chip" type="button" onClick={reset}>Cancelar edición</button>}
 {accountDraftOnly&&<small className="feed-notice">Guardado en tu cuenta. La publicación pública aún no está disponible desde esta sesión.</small>}{visibility==="public"&&!composerOnly&&<small className="feed-notice">Visible al actualizar tu página pública.</small>}{saveError&&<p role="alert" className="feed-notice">{saveError}</p>}</fieldset></form><details className="feed-drafts"><summary>Borradores ({posts.filter(p=>p.draft).length})</summary>{posts.filter(p=>p.draft).map(p=><div className="feed-draft-row" key={p.id}><p>{p.text||p.animeTitle||"Borrador multimedia"}</p><div className="feed-post-actions"><button type="button" disabled={saving} onClick={()=>edit(p)}>Continuar</button><button type="button" disabled={saving} onClick={async()=>{if(saveInFlight.current||!window.confirm("Eliminar este borrador?"))return;saveInFlight.current=true;setSaving(true);setSaveError("");try{await onChange(posts.filter(x=>x.id!==p.id));if(draft?.id===p.id)reset()}catch(error){setSaveError(error instanceof Error?error.message:"No se confirmó la eliminación.")}finally{saveInFlight.current=false;setSaving(false)}}}>Eliminar</button></div></div>)}</details>{!composerOnly&&<FeedTimeline mediaApi={api} syncCode={syncCode} posts={posts.filter(p=>!p.draft)} onEdit={edit} onPin={id=>onChange(posts.map(p=>({...p,pinned:p.id===id&&p.visibility==="public"&&!p.pinned})))} onDelete={id=>onChange(posts.filter(p=>p.id!==id))}/>}</section>;
}
