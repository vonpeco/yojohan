import {useEffect,useRef,useState} from "react";
import {getVerifiedFeedSession,useGoogleAccount} from "./GoogleAccount";
import {createAccountFeedBridge,publicFeedPost} from "./accountFeedBridge";
import type {Publication} from "./PublicPage";

function readToken(){
  return location.hash.match(/^#share-x=([a-z0-9-]+)$/)?.[1]??null;
}

async function readShare(token:string){
  if(token==="invalid")return null;
  const cache=await caches.open("yojohan-share-v1");
  const key=new URL("receive-x/"+token,location.href).href;
  const response=await cache.match(key);
  if(!response)return null;
  const {id,time}=await response.json();
  const age=Date.now()-time;
  if(typeof id!=="string" || !/^[1-9]\d{0,19}$/.test(id) || typeof time!=="number" || age<0 || age>=300000){
    await cache.delete(key);
    return null;
  }
  return {id,remove:()=>cache.delete(key)};
}

export default function SharedTweet({publication,onPublished}:{
  publication:Publication;onPublished:(value:Publication)=>void
}){
  const account=useGoogleAccount();
  const [token,setToken]=useState(readToken);
  const [running,setRunning]=useState(false);
  const [retry,setRetry]=useState(0);
  const [canRetry,setCanRetry]=useState(false);
  const attempted=useRef<string|null>(null);
  const active=useRef(false);
  const [message,setMessage]=useState(token?"Comprobando el enlace compartido…":"");
  useEffect(()=>{
    const update=()=>setToken(readToken());
    window.addEventListener("hashchange",update);
    update();
    return()=>window.removeEventListener("hashchange",update);
  },[]);
  useEffect(()=>{
    if(!token || active.current || running || attempted.current===token)return;
    if(!account.verified && account.busy){
      setCanRetry(false);
      setMessage("Esperando la verificación de tu cuenta para publicar el enlace de X…");
      return;
    }
    if(!account.verified){
      setCanRetry(false);
      setMessage("Iniciá sesión con Google y volvé a compartir el post desde X.");
      return;
    }
    attempted.current=token;
    active.current=true;
    setRunning(true);
    setCanRetry(false);
    function finish(text:string){
      setMessage(text);
      if(readToken()===token){
        history.replaceState(history.state,"",location.pathname+location.search);
        setToken(null);
      }
    }
    async function send(){
      if(!matchMedia("(display-mode: standalone)").matches){
        finish("Compartí el enlace desde Android a la app instalada de yojohan.");
        return;
      }
      const share=await readShare(token!);
      if(!share){
        finish("Compartí un solo enlace de un post de X. Si venció, volvé a compartirlo.");
        return;
      }
      const {id,remove}=share;
      if(publication.feedPosts?.some(post=>post.text.match(/\/status\/(\d+)/)?.[1]===id)){
        await remove().catch(()=>false);
        finish("Este post de X ya está en el Feed.");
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
        createdAt:new Date().toISOString(),visibility:"public",spoiler:false,tags:["X"]
      });
      const result=await bridge.publish(post,signal);
      onPublished(result);
      await remove().catch(()=>false);
      finish("Publicado en el Feed con #X.");
    }
    void send().catch(()=>{
      setMessage("No se pudo confirmar la publicación. El enlace queda disponible para reintentar durante cinco minutos.");
      setCanRetry(true);
    }).finally(()=>{
      active.current=false;
      setRunning(false);
    });
  },[token,account.busy,account.verified,publication,onPublished,running,retry]);
  return message?<div className="feed-notice"><p role="status">{message}</p>{canRetry&&token&&<button type="button" disabled={running||!account.verified} onClick={()=>{attempted.current=null;setRetry(n=>n+1);}}>Reintentar publicación</button>}</div>:null;
}
