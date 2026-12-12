import {useEffect,useRef,useState} from "react";
import {getVerifiedFeedSession,useGoogleAccount} from "./GoogleAccount";
import {createAccountFeedBridge,publicFeedPost} from "./accountFeedBridge";
import type {Publication} from "./PublicPage";

const token = location.hash.match(/^#share-x=([a-z0-9-]+)$/)?.[1];

async function consumeShare(){
  if(!token || token==="invalid")return null;
  const cache=await caches.open("yojohan-share-v1");
  const key=new URL("receive-x/"+token,location.href).href;
  const response=await cache.match(key);
  if(!response || !await cache.delete(key))return null;
  const {id,time}=await response.json();
  return typeof id==="string" && /^[1-9]\d{0,19}$/.test(id) && Date.now()-time<300000 ? id : null;
}

export default function SharedTweet({publication,onPublished}:{
  publication:Publication;onPublished:(value:Publication)=>void
}){
  const account=useGoogleAccount();
  const started=useRef(false);
  const [message,setMessage]=useState(token?"Comprobando el enlace compartido…":"");
  useEffect(()=>{
    if(!token || account.busy || started.current)return;
    started.current=true;
    history.replaceState(history.state,"",location.pathname+location.search);
    async function send(){
      const id=await consumeShare();
      if(!id)return setMessage("Compartí un solo enlace de un post de X. Si venció, volvé a compartirlo.");
      if(!matchMedia("(display-mode: standalone)").matches)return setMessage("Compartí el enlace desde Android a la app instalada de yojohan.");
      if(!account.verified)return setMessage("Iniciá sesión con Google y volvé a compartir el post desde X.");
      if(publication.feedPosts?.some(post=>post.text.match(/\/status\/(\d+)/)?.[1]===id))
        return setMessage("Este post de X ya está en el Feed.");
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
      setMessage("Publicado en el Feed con #X.");
    }
    void send().catch(()=>setMessage("No se pudo confirmar la publicación. Revisá el Feed antes de volver a compartir."));
  },[account.busy,account.verified,publication,onPublished]);
  return message?<p role="status" className="feed-notice">{message}</p>:null;
}
