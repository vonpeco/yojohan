const hosts=new Set(["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com","youtu.be"]);
export function youtubeVideo(value){
 try{
  const u=new URL(value);
  if(u.protocol!=="https:"||u.username||u.password||u.port||!hosts.has(u.hostname))return null;
  const parts=u.pathname.split("/").filter(Boolean);
  const id=u.hostname==="youtu.be"?parts[0]:parts[0]==="watch"?u.searchParams.get("v"):["embed","shorts","live","v"].includes(parts[0])?parts[1]:null;
  if(!id||!/^[A-Za-z0-9_-]{11}$/.test(id))return null;
  const raw=u.searchParams.get("start")??u.searchParams.get("t")??new URLSearchParams(u.hash.slice(1)).get("t")??"";
  let start=0;
  if(/^\d{1,7}$/.test(raw))start=Number(raw);
  else if(/^(?:\d{1,4}h)?(?:\d{1,4}m)?(?:\d{1,4}s)?$/.test(raw)){
   for(const match of raw.matchAll(/(\d+)([hms])/g))start+=Number(match[1])*({h:3600,m:60,s:1}[match[2]]);
  }
  const watch=new URL("https://www.youtube.com/watch");watch.searchParams.set("v",id);if(start)watch.searchParams.set("t",String(start));
  return {id,start,watch:watch.href};
 }catch{return null;}
}
export function youtubeTextParts(text){
 const parts=[];let cursor=0;
 for(const match of text.matchAll(/https:\/\/[^\s<>"'\[\]{}]+/gi)){
  const url=match[0].replace(/[.,!?;:)]+$/g,"");
  const video=youtubeVideo(url);if(!video)continue;
  const index=match.index;
  if(index>cursor)parts.push({text:text.slice(cursor,index)});
  parts.push({text:url,video});
  cursor=index+url.length;
 }
 if(cursor<text.length)parts.push({text:text.slice(cursor)});
 return parts;
}
export function youtubeEmbed(video,origin){
 const url=new URL("https://www.youtube-nocookie.com/embed/"+video.id);
 url.searchParams.set("autoplay","1");url.searchParams.set("playsinline","1");url.searchParams.set("origin",origin);
 if(video.start)url.searchParams.set("start",String(video.start));
 return url.href;
}
