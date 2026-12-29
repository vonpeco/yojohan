import test from "node:test";
import assert from "node:assert/strict";
import {createAnimeMusicFilter,normalizeMusic,recentAnimeListenCount} from "../src/animeMusic.mjs";
const signal=()=>new AbortController().signal;
const id="e97f805a-ab48-4c52-855e-07049142113d";
const row=(title,artist,extra={})=>({track_metadata:{track_name:title,artist_name:artist,...extra}});
function filter(routes={},options={}){
 const calls=[];
 const readJson=async url=>{
  const u=new URL(url);calls.push(u);
  if(u.host==="api.listenbrainz.org")return routes.metadata??{};
  if(u.pathname==="/song/")return typeof routes.songs==="function"?routes.songs(u):{songs:routes.songs??[]};
  if(u.pathname==="/anime/")return {anime:routes.anime??[]};
  throw new Error("Unexpected endpoint");
 };
 return {calls,...createAnimeMusicFilter({readJson,...options})};
}
test("accepts explicit recording/release anime tags, not Japanese or generic soundtracks",async()=>{
 const other=row("Game music","Japanese composer",{release_name:"Game Original Soundtrack",additional_info:{tags:["soundtrack","j-pop"]}});
 const anime=row("Theme","Artist",{additional_info:{tags:["anisong"]}});
 const f=filter();
 assert.equal(await f.find([other,anime],signal()),anime);
 assert.equal(await f.find([other],signal()),null);
});
test("MusicBrainz metadata is requested in one batch, no artist-wide false positives",async()=>{
 const anime=row("Instrumental","Composer",{mbid_mapping:{recording_mbid:id}});
 const f=filter({metadata:{[id]:{tag:{release_group:[{tag:"anime soundtrack",count:2}]}}}});
 assert.equal(await f.find([anime],signal()),anime);
 assert.equal(f.calls.length,1);
 assert.equal(f.calls[0].searchParams.get("recording_mbids"),id);
 assert.equal(f.calls[0].searchParams.get("inc"),"tag release");
 const unknown=filter({metadata:{[id]:{tag:{artist:[{tag:"anime",count:9}],recording:[{tag:"soundtrack",count:2}]}}}});
 assert.equal(await unknown.find([anime],signal()),null);
});
test("AnimeThemes must match both song and performer and have an anime theme",async()=>{
 const wrong=row("Shared Title","Other artist");
 const right=row("Shared Title (Official Music Video)","Artist");
 const f=filter({songs:[{title:"Shared Title",artists:[{name:"Artist"}],animethemes:[{id:1,type:"OP"}]}]});
 assert.equal(await f.find([wrong,right],signal()),right);
 assert.equal(await f.find([wrong],signal()),null);
 assert.equal(await filter({songs:[{title:"Shared Title",artists:[{name:"Artist"}]}]}).find([right],signal()),null);
 assert.equal(f.calls[0].searchParams.get("include"),"artists,animethemes");
});
test("an instrumental OST is accepted only when its release title matches a known anime or synonym",async()=>{
 const row1=row("BG1","Composer",{release_name:"Fictional Space (Original Soundtrack)"});
 const row2=row("BG2","Composer",{release_name:"Another Game OST"});
 const f=filter({anime:[{name:"Space Story",animesynonyms:[{text:"Fictional Space"}]}]});
 assert.equal(await f.find([row2,row1],signal()),row1);
 assert.equal(await f.find([row2],signal()),null);
 assert.equal(await f.find([row("BG","Composer",{release_name:"Fictional Space"})],signal()),null);
});
test("exact manual exceptions take precedence, and do not approve an entire artist",async()=>{
 const f=filter({}, {overrides:{allow:[{title:"Track",artist:"Composer"}],deny:[{title:"Blocked",artist:"Composer"}]}});
 const allow=row("Track","Composer"),deny=row("Blocked","Composer",{additional_info:{tags:["anime"]}});
 assert.equal(await f.find([deny,allow],signal()),allow);
 assert.equal(await f.find([row("Another","Composer")],signal()),null);
});
test("cache survives refresh, expires without being extended by reads, and retries API failures",async()=>{
 let time=0,value=null;
 const storage={getItem:()=>value,setItem:(_,v)=>{value=v;}};
 const other=row("No match","Artist");
 const f=filter({}, {storage,now:()=>time});
 assert.equal(await f.find([other],signal()),null);
 assert.ok(f.calls.length>0);
 const cached=filter({}, {storage,now:()=>time});
 assert.equal(await cached.find([other],signal()),null);
 assert.equal(cached.calls.length,0);
 time=2*3600000;await cached.find([other],signal());
 time=4*3600000;await cached.find([other],signal());
 assert.ok(cached.calls.length>0);
 let retryTime=0;
 const recovering=filter({songs:()=>{throw new Error("503");}},{now:()=>retryTime});
 await recovering.find([other],signal());await recovering.find([other],signal());
 assert.equal(recovering.calls.length,1);
 retryTime=91000;await recovering.find([other],signal());
 assert.equal(recovering.calls.length,2);
});
test("unknown results fail closed, bounded history and abort prevent accidental exposure",async()=>{
 const f=filter({songs:()=>{throw new Error("503");}});
 const unknown=row("Unverified","Artist");
 assert.equal(await f.find([unknown],signal()),null);
 const anime=row("Anime theme","Performer",{additional_info:{tags:["anime"]}});
 assert.equal(await f.find([...Array(recentAnimeListenCount).fill(unknown),anime],signal()),null);
 const c=new AbortController();c.abort();
 assert.equal(await f.find([anime],c.signal),null);
 assert.notEqual(normalizeMusic("が"),normalizeMusic("か"));
});

test("realistic YouTube title/channel scrobbles work even when AnimeThemes is unavailable",async()=>{
 const regular=row("Performer - Pop Song","PerformerVEVO");
 const japanese=row("TVアニメ『Example』ノンクレジットオープニング映像｜Artist「Theme」","DMM pictures");
 const english=row('Example Opening "Song" by Artist',"Crunchyroll");
 const spanish=row("Canción de apertura de Example | Song, de Artist | Netflix Anime","Netflix Anime");
 const creditless=row("『Example Season 2』ノンクレジットOPムービー｜Artist「Theme」","アニプレックス チャンネル");
 const notMusic=row("TVアニメ『Example』Official Trailer","DMM pictures");
 const reaction=row("Anime opening reaction","Some channel");
 const f=filter({songs:()=>{throw new Error("503");}});
 for(const anime of [japanese,english,spanish,creditless]){
  assert.equal(await f.find([regular,notMusic,reaction,anime],signal()),anime);
 }
 assert.equal(await f.find([regular,notMusic,reaction],signal()),null);
});
test("matches YouTube Artist - Song and official channel variants without accepting arbitrary uploaders",async()=>{
 const title="Artist - Shared Title (Official Music Video)";
 const song={title:"Shared Title",artists:[{name:"Artist"}],animethemes:[{id:1,type:"OP"}]};
 const f=filter({songs:[song]});
 assert.ok(await f.find([row(title,"ArtistVEVO")],signal()));
 assert.ok(await f.find([row(title,"Artist - Topic")],signal()));
 assert.equal(await f.find([row(title,"Unrelated uploader")],signal()),null);
});
