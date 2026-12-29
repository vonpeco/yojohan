import test from "node:test";
import assert from "node:assert/strict";
import {featuredPlaylists,youtubePlaylist,playlistEmbed,formatMusicDuration} from "../src/musicPlaylists.mjs";
import {musicPlaylistResponse} from "../music/playlist-api.mjs";
const playlist=featuredPlaylists[0],id=playlist.id;
const request=(list=id,method="GET")=>new Request("https://yojohan.net/api/music/playlist?list="+list,{method});
test("user supplied playlist is canonicalized; fake hosts and query injections are rejected",()=>{
 assert.equal(id,"PLWR6u1CLH8ZI");
 assert.deepEqual(youtubePlaylist("https://youtube.com/playlist?list="+id+"&si=test"),{id,url:"https://www.youtube.com/playlist?list="+id});
 for(const url of ["http://youtube.com/playlist?list="+id,"https://youtube.com.evil/playlist?list="+id,"https://user@youtube.com/playlist?list="+id,"https://youtube.com:88/playlist?list="+id,"https://youtube.com/playlist?list=x%26test","https://youtube.com/shorts/xyz?list="+id])assert.equal(youtubePlaylist(url),null);
 const embed=new URL(playlistEmbed(id));
 assert.equal(embed.origin,"https://www.youtube-nocookie.com");
 assert.equal(embed.searchParams.get("list"),id);
 assert.equal(embed.searchParams.get("autoplay"),null);
 const selected=new URL(playlistEmbed(id,"a1b2c3d4e5F",true));
 assert.equal(selected.pathname,"/embed/a1b2c3d4e5F");
 assert.equal(selected.searchParams.get("autoplay"),"1");
 assert.throws(()=>playlistEmbed("invalid&list=evil"));
 assert.throws(()=>playlistEmbed(id,"bad/abc"));
});
test("formats YouTube ISO 8601 durations",()=>{
 for(const [input,expected] of [["PT1M31S","1:31"],["PT1H3S","1:00:03"],["PT90S","1:30"],["PT0S","0:00"],["bad",""],["PT",""]])assert.equal(formatMusicDuration(input),expected);
});
test("proxy rejects unknown IDs and unconfigured access without upstream calls",async()=>{
 const fetcher=()=>{throw Error("Unexpected upstream call")};
 assert.equal((await musicPlaylistResponse(request("PLforged1234"),{key:"private",fetcher})).status,404);
 assert.equal((await musicPlaylistResponse(request("PLIWbgJrMqNac"),{key:"private",fetcher})).status,404);
 assert.equal((await musicPlaylistResponse(request(id,"POST"),{key:"private",fetcher})).status,405);
 assert.equal((await musicPlaylistResponse(request(),{fetcher})).status,503);
 assert.equal((await musicPlaylistResponse(request(id+"&list="+id),{key:"private",fetcher})).status,404);
});
test("proxy combines playlist and video metadata in order without exposing key or playlist owner",async()=>{
 const seen=[],a="a1b2c3d4e5F",b="b1b2c3d4e5F",c="c1b2c3d4e5F";
 const response=await musicPlaylistResponse(request(),{key:"server-secret-for-test",fetcher:async(url,options)=>{
  const u=new URL(url);seen.push(u.pathname);
  assert.equal(u.origin,"https://www.googleapis.com");assert.equal(u.searchParams.has("key"),false);assert.equal(options.headers["X-Goog-Api-Key"],"server-secret-for-test");
  if(u.pathname.endsWith("/playlists"))return Response.json({items:[{snippet:{title:"Playlist Test",channelTitle:"Owner"},contentDetails:{itemCount:3},status:{privacyStatus:"unlisted"}}]});
  if(u.pathname.endsWith("/playlistItems"))return Response.json(u.searchParams.has("pageToken")?{items:[{contentDetails:{videoId:c},snippet:{position:2,title:"Unavailable"}}]}:{nextPageToken:"next",items:[{contentDetails:{videoId:b},snippet:{position:1}},{contentDetails:{videoId:a},snippet:{position:0}}]});
  if(u.pathname.endsWith("/videos"))return Response.json({items:[{id:a,snippet:{title:"A",channelTitle:"Channel",thumbnails:{high:{url:"https://i.ytimg.com/vi/a1b2c3d4e5F/hqdefault.jpg"}}},contentDetails:{duration:"PT1M31S"},status:{embeddable:true}},{id:b,snippet:{title:"B",thumbnails:{high:{url:"https://untrusted.test/cover.jpg"}}},contentDetails:{duration:"PT2M"},status:{embeddable:false}}]});
  throw Error("Unexpected endpoint");
 }});
 assert.equal(response.status,200);assert.equal(seen.length,4);
 const data=await response.json();
 assert.deepEqual(data.items.map(t=>[t.title,t.position,t.duration,t.playable]),[["A",0,"1:31",true],["B",1,"2:00",false],["Unavailable",2,"",false]]);
 assert.equal(data.items[1].cover,"");assert.equal(data.total,3);
 assert.equal(data.items[0].channel,"Channel");
 assert.equal(Object.hasOwn(data,"channel"),false);
 assert.ok(!JSON.stringify(data).includes("Owner"));
 assert.ok(!JSON.stringify(data).includes("server-secret-for-test"));
});
test("upstream errors fail closed",async()=>{
 const res=await musicPlaylistResponse(request(),{key:"private",fetcher:async()=>new Response("private debug text",{status:403})});
 assert.equal(res.status,503);assert.equal(res.headers.get("cache-control"),"no-store");
 assert.ok(!(await res.text()).includes("private"));
});
