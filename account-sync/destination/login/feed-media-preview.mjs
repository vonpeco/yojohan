const imageHosts=new Set(["i.imgur.com","pbs.twimg.com","i.redd.it","media.tenor.com","cdn.myanimelist.net","i.ytimg.com"]);
const videoHosts=new Set(["video.twimg.com","i.imgur.com","v.redd.it"]);
export function classifyFeedMedia(post){
 const available=[];let protectedCount=0,unavailableCount=0;
 const seen=new Set();
 function add(kind,value){
  if(typeof value!=="string"||value.length>4096){unavailableCount++;return;}
  let u;
  try{u=new URL(value);}catch{unavailableCount++;return;}
  if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash){unavailableCount++;return;}
  const parts=u.pathname.split("/").filter(Boolean);
  const youtube=u.hostname==="youtu.be"?parts.length===1?parts[0]:null:["youtube.com","www.youtube.com","m.youtube.com","www.youtube-nocookie.com"].includes(u.hostname)?u.pathname==="/watch"?u.searchParams.get("v"):parts.length===2&&["embed","shorts","live"].includes(parts[0])?parts[1]:null:null;
  let item;
  if(youtube&&/^[A-Za-z0-9_-]{11}$/.test(youtube))item={kind:"youtube",id:youtube,url:"https://www.youtube.com/watch?v="+youtube};
  else if(kind==="image"&&imageHosts.has(u.hostname)&&/\.(?:jpe?g|png|gif|webp|avif)$/i.test(u.pathname))item={kind,url:u.href};
  else if(kind==="video"&&videoHosts.has(u.hostname)&&/\.(?:mp4|webm)$/i.test(u.pathname))item={kind,url:u.href};
  if(!item){unavailableCount++;return;}
  if(!seen.has(item.url)){seen.add(item.url);available.push(item);}
 }
 if(Array.isArray(post?.gallery))for(const url of post.gallery.slice(0,20))add("image",url);
 if(post?.media?.kind==="cloudinary")protectedCount++;
 else if(post?.media&&["image","video"].includes(post.media.kind))add(post.media.kind,post.media.url);
 else if(post?.media)unavailableCount++;
 if(Array.isArray(post?.cloudGallery))protectedCount+=post.cloudGallery.length;
 return {available,protectedCount,unavailableCount};
}
export function mountFeedMedia(container,items){
 const doc=container.ownerDocument,cleanups=[];
 for(const item of items){
  const card=doc.createElement("div");card.className="account-media-item";
  let media;
  if(item.kind==="youtube"){
   media=doc.createElement("iframe");media.title="Video de YouTube";
   media.referrerPolicy="no-referrer";media.setAttribute("sandbox","allow-scripts allow-same-origin allow-presentation");
   media.setAttribute("allow","autoplay; encrypted-media; picture-in-picture; fullscreen");media.setAttribute("allowfullscreen","");
   media.src="https://www.youtube-nocookie.com/embed/"+item.id;
   cleanups.push(()=>{media.src="about:blank";});
  }else if(item.kind==="video"){
   media=doc.createElement("video");media.controls=true;media.playsInline=true;media.preload="none";
   // Anonymous CORS avoids sending cross-origin credentials; failure keeps the source link.
   media.crossOrigin="anonymous";media.src=item.url;
   cleanups.push(()=>{media.pause?.();media.removeAttribute?.("src");media.load?.();});
  }else{
   media=doc.createElement("img");media.alt="Imagen adjunta";media.loading="lazy";media.referrerPolicy="no-referrer";media.src=item.url;
   cleanups.push(()=>{media.removeAttribute?.("src");});
  }
  const source=doc.createElement("a");source.textContent="Abrir original";source.href=item.url;source.target="_blank";source.rel="noopener noreferrer";
  card.append(media,source);container.append(card);
 }
 return ()=>{for(const cleanup of cleanups)cleanup();container.replaceChildren();};
}
