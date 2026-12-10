const origin="https://platform.twitter.com";
export function findXPost(text){
 if(typeof text!=="string")return null;
 const pattern=/https:\/\/(?:(?:www|mobile)\.)?(?:x|twitter)\.com\/(?:[a-z0-9_]{1,15}|i\/web)\/status\/(\d{1,20})(?:\/(?:photo|video)\/\d+)?(?:\?[^\s<>"'()[\]]*)?(?=$|[\s.,!?;:)\]}>])/gi;
 for(const match of text.matchAll(pattern)){
  if(match.index>0&&!/[\s([<{]/.test(text[match.index-1]))continue;
  const u=new URL(match[0]);return {id:match[1],url:"https://x.com"+u.pathname.replace(/\/(?:photo|video)\/\d+$/,"")};
 }
 return null;
}
export function mountXFrame(container,id){
 if(typeof id!=="string"||!/^\d{1,20}$/.test(id))throw Error("Invalid X post");
 const doc=container.ownerDocument,win=doc.defaultView,frame=doc.createElement("iframe");
 const scale=.75;
 frame.title="Reproductor de X";frame.referrerPolicy="no-referrer";
 frame.setAttribute("sandbox","allow-scripts allow-same-origin allow-popups");
 frame.setAttribute("allow","autoplay; fullscreen; picture-in-picture");
 frame.setAttribute("allowfullscreen","");frame.setAttribute("scrolling","no");
 const resize=height=>{frame.style.height=height+"px";container.style.height=(height*scale)+"px";};
 resize(690);frame.style.width=(100/scale)+"%";frame.style.transform="scale("+scale+")";
 const onMessage=event=>{
  if(event.origin!==origin||!frame.contentWindow||event.source!==frame.contentWindow)return;
  const m=event.data?.["twttr.embed"],h=m?.params?.[0]?.height;
  if(["twttr.private.resize","twttr.private.render"].includes(m?.method)&&typeof h==="number"&&Number.isFinite(h)&&h>0&&h<=5000)resize(Math.ceil(h)+2);
 };
 win?.addEventListener("message",onMessage);
 frame.src=origin+"/embed/Tweet.html?"+new URLSearchParams({id,theme:"light",dnt:"true",hideThread:"true",lang:"es"});
 container.append(frame);
 return ()=>{win?.removeEventListener("message",onMessage);frame.src="about:blank";container.replaceChildren();};
}
