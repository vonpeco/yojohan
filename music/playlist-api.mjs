import {featuredPlaylists,formatMusicDuration} from "../src/musicPlaylists.mjs";

const allowed=new Set(featuredPlaylists.map(p=>p.id));
const videoPattern=/^[A-Za-z0-9_-]{11}$/;
const fail=(status,error)=>Response.json({error},{status,headers:{"Cache-Control":"no-store"}});
const clean=(value,limit=240)=>typeof value==="string"?value.trim().slice(0,limit):"";
function image(value){
 try{
  const u=new URL(value);
  if(u.protocol==="https:"&&!u.port&&!u.username&&!u.password&&["i.ytimg.com","img.youtube.com"].includes(u.hostname))return u.href;
 }catch{}
 return "";
}
function thumbnail(snippet){
 const thumbs=snippet?.thumbnails??{};
 for(const quality of ["maxres","standard","high","medium","default"]){
  const url=image(thumbs[quality]?.url);
  if(url)return url;
 }
 return "";
}
async function youtube(endpoint,params,key,fetcher,signal){
 const url=new URL("https://www.googleapis.com/youtube/v3/"+endpoint);
 for(const [name,value] of Object.entries(params))url.searchParams.set(name,String(value));
 const result=await fetcher(url.href,{headers:{"X-Goog-Api-Key":key},redirect:"error",signal});
 if(!result.ok)throw Error("YouTube metadata unavailable");
 const json=await result.json();
 if(!Array.isArray(json?.items))throw Error("Invalid YouTube metadata");
 return json;
}
export async function musicPlaylistResponse(request,{key,fetcher=fetch}={}){
 if(request.method!=="GET")return fail(405,"Method not allowed");
 const query=new URL(request.url).searchParams,id=query.get("list");
 if(!id||!allowed.has(id)||query.getAll("list").length!==1||[...query.keys()].some(k=>k!=="list"))return fail(404,"Playlist not found");
 if(!key)return fail(503,"Playlist details unavailable");
 const signal=AbortSignal.timeout(10000);
 try{
  const [info,first]=await Promise.all([
   youtube("playlists",{part:"snippet,contentDetails,status",id},key,fetcher,signal),
   youtube("playlistItems",{part:"snippet,contentDetails",playlistId:id,maxResults:50},key,fetcher,signal)
  ]);
  const playlist=info.items[0];
  if(!playlist||playlist.status?.privacyStatus==="private")return fail(404,"Playlist not found");
  const entries=[...first.items];
  let token=first.nextPageToken;
  // Keep the endpoint bounded; ordinary seasonal playlists fit in one page.
  for(let i=1;i<4&&typeof token==="string"&&token;i++){
   const page=await youtube("playlistItems",{part:"snippet,contentDetails",playlistId:id,maxResults:50,pageToken:token},key,fetcher,signal);
   entries.push(...page.items);token=page.nextPageToken;
  }
  const ids=[...new Set(entries.map(row=>row.contentDetails?.videoId??row.snippet?.resourceId?.videoId).filter(id=>typeof id==="string"&&videoPattern.test(id)))];
  const groups=[];
  for(let i=0;i<ids.length;i+=50)groups.push(ids.slice(i,i+50));
  const details=await Promise.all(groups.map(group=>youtube("videos",{part:"snippet,contentDetails,status",id:group.join(",")},key,fetcher,signal)));
  const videos=new Map(details.flatMap(d=>d.items).map(v=>[v.id,v]));
  const items=entries.flatMap((row,index)=>{
   const snippet=row.snippet??{},id=row.contentDetails?.videoId??snippet.resourceId?.videoId;
   if(typeof id!=="string"||!videoPattern.test(id))return [];
   const video=videos.get(id),meta=video?.snippet??snippet;
   return [{id,position:Number.isInteger(snippet.position)&&snippet.position>=0?snippet.position:index,
    title:clean(meta.title)||"Unavailable video",channel:clean(video?.snippet?.channelTitle??snippet.videoOwnerChannelTitle),
    cover:thumbnail(meta)||thumbnail(snippet),duration:formatMusicDuration(video?.contentDetails?.duration),
    playable:!!video&&video.status?.embeddable===true}];
  }).sort((a,b)=>a.position-b.position);
  return Response.json({id,title:clean(playlist.snippet?.title),channel:clean(playlist.snippet?.channelTitle),cover:thumbnail(playlist.snippet),
   total:Number.isSafeInteger(playlist.contentDetails?.itemCount)?playlist.contentDetails.itemCount:items.length,
   items,partial:!!token},{headers:{"Cache-Control":"public, max-age=60, s-maxage=600, stale-while-revalidate=1800","X-Content-Type-Options":"nosniff"}});
 }catch{return fail(503,"Playlist details unavailable");}
}
