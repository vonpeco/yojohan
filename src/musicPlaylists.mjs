const playlistHosts=new Set(["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com"]);
const playlistIdPattern=/^[A-Za-z0-9_-]{10,128}$/;
const videoIdPattern=/^[A-Za-z0-9_-]{11}$/;

export function youtubePlaylist(value){
 try{
  const u=new URL(value);
  if(u.protocol!=="https:"||u.username||u.password||u.port||!playlistHosts.has(u.hostname)||!["/playlist","/watch"].includes(u.pathname))return null;
  const id=u.searchParams.get("list");
  if(!id||!playlistIdPattern.test(id))return null;
  return {id,url:"https://www.youtube.com/playlist?list="+id};
 }catch{return null;}
}

const spring=youtubePlaylist("https://youtube.com/playlist?list=PLIWbgJrMqNac");
export const featuredPlaylists=Object.freeze([
 Object.freeze({...spring,title:"Anime Opening 2026 Spring"}),
]);

export function playlistEmbed(id,videoId="",autoplay=false){
 if(!playlistIdPattern.test(id)||videoId&&!videoIdPattern.test(videoId))throw Error("Invalid playlist or video ID");
 const url=new URL("https://www.youtube-nocookie.com/embed/"+(videoId||"videoseries"));
 url.searchParams.set("listType","playlist");
 url.searchParams.set("list",id);
 url.searchParams.set("playsinline","1");
 url.searchParams.set("rel","0");
 if(autoplay)url.searchParams.set("autoplay","1");
 return url.href;
}

export function formatMusicDuration(value){
 if(typeof value!=="string")return "";
 const match=/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value);
 if(!match||!match.slice(1).some(Boolean))return "";
 const total=Number(match[1]||0)*3600+Number(match[2]||0)*60+Number(match[3]||0);
 if(!Number.isSafeInteger(total)||total<0)return "";
 const hours=Math.floor(total/3600),minutes=Math.floor(total/60)%60,seconds=String(total%60).padStart(2,"0");
 return hours?hours+":"+String(minutes).padStart(2,"0")+":"+seconds:minutes+":"+seconds;
}
