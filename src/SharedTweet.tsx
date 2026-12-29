import {useEffect,useRef,useState} from "react";
import {getVerifiedFeedSession,useGoogleAccount} from "./GoogleAccount";
import {createAccountFeedBridge,publicFeedPost} from "./accountFeedBridge";
import type {Publication} from "./PublicPage";

function readToken(){
  const native=location.hash.match(/^#android-share-x=([1-9]\d{0,19})$/)?.[1];
  if(native)return "native-"+native;
  const query=new URLSearchParams(location.search).get("share-x");
  if(query && /^[a-z0-9-]+$/.test(query))return query;
  return location.hash.match(/^#share-x=([a-z0-9-]+)$/)?.[1]??null;
}

const shareBase=()=>new URL(import.meta.env.BASE_URL,location.origin);
const shareKey=(token:string)=>new URL("receive-x/"+token,shareBase()).href;
type Receipt={token:string;state:"pending"|"success"|"error"};
async function readShare(token:string){
  if(token==="invalid")return null;
  if(/^native-[1-9]\d{0,19}$/.test(token))return {id:token.slice(7),time:Date.now(),desktop:true,remove:async()=>true};
  const cache=await caches.open("yojohan-share-v1");
  // Stable app-root keys work even when the owner is browsing another section.
  // Accept older extension entries stored relative to the page during rollout.
  let key=shareKey(token);
  let response=await cache.match(key);
  if(!response){
    key=new URL("receive-x/"+token,location.href).href;
    response=await cache.match(key);
  }
  if(!response)return null;
  const {id,time}=await response.json();
  const age=Date.now()-time;
  if(typeof id!=="string" || !/^[1-9]\d{0,19}$/.test(id) || typeof time!=="number" || age<0 || age>=300000){
    await cache.delete(key);
    return null;
  }
  return {id,time,desktop:token.startsWith("desktop-"),remove:()=>cache.delete(key)};
}

async function findPendingShare(){
  if(!("caches" in window))return null;
  const cache=await caches.open("yojohan-share-v1");
  const prefix=new URL("receive-x/",shareBase()).href;
  let latest:{token:string;time:number}|null=null;
  for(const request of await cache.keys()){
    if(!request.url.startsWith(prefix))continue;
    const token=request.url.slice(prefix.length);
    if(!/^[a-z0-9-]+$/.test(token))continue;
    const response=await cache.match(request);
    if(!response)continue;
    const {id,time}=await response.json().catch(()=>({}));
    if(typeof id!=="string" || !/^[1-9]\d{0,19}$/.test(id) || typeof time!=="number" || Date.now()-time<0 || Date.now()-time>=300000){
      await cache.delete(request);
      continue;
    }
    if(!latest||time>latest.time)latest={token,time};
  }
  return latest?.token??null;
}

export default function SharedTweet({publication,onPublished}:{
  publication:Publication;onPublished:(value:Publication)=>void
}){
  const account=useGoogleAccount();
  const [token,setToken]=useState(readToken);
  const [running,setRunning]=useState(false);
  const [approved,setApproved]=useState<string|null>(null);
  const [retry,setRetry]=useState(0);
  const [canRetry,setCanRetry]=useState(false);
  const attempted=useRef<string|null>(null);
  const active=useRef(false);
  const [message,setMessage]=useState(token?"Comprobando el enlace compartido…":"");
  const [receipt,setReceipt]=useState<Receipt|null>(null);
  useEffect(()=>{
    const update=()=>setToken(readToken());
    window.addEventListener("hashchange",update);
    window.addEventListener("popstate",update);
    update();
    return()=>{window.removeEventListener("hashchange",update);window.removeEventListener("popstate",update);};
  },[]);
  useEffect(()=>{
    if(token || !account.verified || !matchMedia("(display-mode: standalone)").matches)return;
    let cancelled=false;
    // The explicit Android share action already authorizes this one public post.
    // Recover a recent OS share automatically if the navigation lost its opaque token.
    const check=()=>{
      if(document.visibilityState!=="visible")return;
      void findPendingShare().then(value=>{
        if(cancelled||!value||active.current||readToken()||document.visibilityState!=="visible")return;
        const url=new URL(location.href);
        url.searchParams.set("share-x",value);
        history.replaceState(history.state,"",url.pathname+url.search+url.hash);
        setToken(value);
      }).catch(()=>{});
    };
    check();
    window.addEventListener("focus",check);
    document.addEventListener("visibilitychange",check);
    return()=>{cancelled=true;window.removeEventListener("focus",check);document.removeEventListener("visibilitychange",check);};
  },[token,account.verified]);
  useEffect(()=>{
    if(!token || active.current || running || attempted.current===token)return;
    setReceipt({token,state:"pending"});
    if(token.startsWith("native-")&&approved!==token){setMessage("Confirmá que querés publicar este enlace de X en tu Feed público.");return;}
    if(!account.verified && account.busy){
      setCanRetry(false);
      setMessage("Esperando la verificación de tu cuenta para publicar el enlace de X…");
      return;
    }
    if(!account.verified){
      setCanRetry(false);
      setMessage("Iniciá sesión con Google y volvé a compartir el post desde X.");
      setReceipt({token,state:"error"});
      return;
    }
    attempted.current=token;
    active.current=true;
    setRunning(true);
    setCanRetry(false);
    function finish(text:string,success=false){
      setMessage(text);
      setReceipt({token:token!,state:success?"success":"error"});
      if(readToken()===token){
        const url=new URL(location.href);
        url.searchParams.delete("share-x");
        if(url.hash.startsWith("#share-x=")||url.hash.startsWith("#android-share-x="))url.hash="";
        history.replaceState(history.state,"",url.pathname+url.search+url.hash);
        setToken(null);
      }
    }
    async function send(){
      const share=await readShare(token!);
      if(!share){
        finish("Compartí un solo enlace de un post de X. Si venció, volvé a compartirlo.");
        return;
      }
      if(!share.desktop && !matchMedia("(display-mode: standalone)").matches){
        finish("Compartí el enlace desde Android a la app instalada de yojohan.");
        return;
      }
      const {id,time,remove}=share;
      if(publication.feedPosts?.some(post=>post.text.match(/\/status\/(\d+)/)?.[1]===id)){
        await remove().catch(()=>false);
        finish("Este post de X ya está en el Feed.",true);
        return;
      }
      setMessage("Publicando en el Feed con #X…");
      const session=await getVerifiedFeedSession();
      const bridge=createAccountFeedBridge(session.getAccessToken);
      const signal=AbortSignal.timeout(60000);
      if(!(await bridge.check(signal)).feed)throw Error();
      // A concurrent share of the same status must resolve to the same server ID.
      const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("yojohan:x:"+id));
      const hex=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
      const postId=[hex.slice(0,8),hex.slice(8,12),"4"+hex.slice(13,16),"8"+hex.slice(17,20),hex.slice(20,32)].join("-");
      const post=publicFeedPost({
        id:postId,text:"https://x.com/i/web/status/"+id,
        createdAt:new Date(time).toISOString(),visibility:"public",spoiler:false,tags:["X"]
      });
      const result=await bridge.publish(post,signal);
      onPublished(result);
      await remove().catch(()=>false);
      finish("Publicado en el Feed con #X.",true);
    }
    void send().catch(()=>{
      setMessage("No se pudo confirmar la publicación. El enlace queda disponible para reintentar durante cinco minutos.");
      setCanRetry(true);
      setReceipt({token:token!,state:"error"});
    }).finally(()=>{
      active.current=false;
      setRunning(false);
    });
  },[token,account.busy,account.verified,publication,onPublished,running,retry,approved]);
  return <><span hidden data-yojohan-share-bridge="2" data-share-ready={account.verified?"true":"false"} data-share-token={receipt?.token??token??""} data-share-state={receipt?.state??"idle"} data-share-pending={token||running?"true":"false"}/>{message?<div className="feed-notice"><p role="status">{message}</p>{token&&account.enabled&&!account.verified&&!account.busy&&<a href={import.meta.env.BASE_URL+"login/"}>Abrir acceso privado</a>}{token?.startsWith("native-")&&approved!==token&&<><a href={"https://x.com/i/web/status/"+token.slice(7)} target="_blank" rel="noopener noreferrer">Ver post de X</a><button type="button" disabled={!account.verified||account.busy} onClick={()=>setApproved(token)}>Publicar en el Feed</button>{!account.verified&&<small>Iniciá sesión con Google y volvé a compartir el enlace.</small>}</>}{canRetry&&token&&<button type="button" disabled={running||!account.verified} onClick={()=>{attempted.current=null;setRetry(n=>n+1);}}>Reintentar publicación</button>}</div>:null}</>;
}
