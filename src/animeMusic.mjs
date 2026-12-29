// Classify public ListenBrainz metadata only; never submit or modify a listen.
const mbid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const themes="https://api.animethemes.moe/";
const metadata="https://api.listenbrainz.org/1/metadata/recording/";
export const recentAnimeListenCount=12;
const cacheName="yojohan-anime-music-v2";
const animeTags=new Set(["anime","anime music","anime soundtrack","anime ost","anisong","anison","anime song","anime opening","anime ending","anime score","japanese animation","アニメ","アニソン"]);
// Exact title + artist overrides, for music that is missing from public databases.
// A deny wins if both lists contain the same recording.
export const animeMusicOverrides={allow:[],deny:[]};
const list=value=>Array.isArray(value)?value:[];
const str=value=>typeof value==="string"?value.trim():"";
export const normalizeMusic=value=>str(value).normalize("NFKD").replace(/(\p{Script=Latin})\p{M}+/gu,"$1").normalize("NFC").toLowerCase()
 .replace(/[\p{P}\p{S}]+/gu," ").replace(/\s+/g," ").trim();
export const cleanMusicTitle=value=>str(value).replace(/\s*[\[(](?:official\s+)?(?:music\s+video|official\s+video|official\s+audio|lyric\s+video|tv\s+(?:size|ver\.?))[\])]\s*$/i,"").trim();
const explicitAnime=value=>/\b(?:anime|anisong|anison)\s+(?:music|soundtrack|ost|opening|ending|theme|insert song|score)\b|\b(?:opening|ending|soundtrack|ost)\s+(?:of|from)\s+(?:the\s+)?anime\b|アニメ(?:主題歌|サウンドトラック|OST)/i.test(str(value));
// YouTube scrobbles often have the video title and the uploader, not music
// database IDs. Trust explicit theme/score labels, not Japanese text alone.
const officialAnimeChannels=new Set(["crunchyroll","crunchyroll collection","crunchyroll anime","netflix anime","ani one asia","muse asia"]);
function explicitAnimeVideo(title,channel){
 const t=str(title).normalize("NFKC");
 if(/\b(?:reaction|reacts?|review|unboxing|trailer|teaser|preview|analysis|gameplay)\b|予告編|リアクション/i.test(t))return false;
 const context=/\b(?:tv\s+)?anime\b|(?:TV)?アニメ|アニソン/i.test(t);
 const musical=/\b(?:opening|ending|op|ed|ost|sound[\s-]*track|theme\s+song|insert\s+song|music\s+video|mv|apertura|cierre)\b|オープニング|エンディング|主題歌|挿入歌|サウンドトラック|OPテーマ|EDテーマ/i.test(t);
 const creditless=/(?:ノンクレジット|ノンテロップ).{0,25}(?:オープニング|エンディング|OP|ED)|\b(?:creditless|non[-\s]?credit).{0,25}(?:opening|ending|OP|ED)\b/i.test(t);
 return creditless||musical&&(context||officialAnimeChannels.has(normalizeMusic(channel)));
}
function artistChannelName(value){
 return normalizeMusic(str(value).replace(/\s*[-–]\s*Topic\s*$|\s*\(official\)\s*$|\s*Official(?:\s+YouTube(?:\s+Channel)?)?\s*$|VEVO\s*$/i,""));
}
function fields(row){
 const m=row?.track_metadata??{},i=m.additional_info??{},mapping=m.mbid_mapping??{};
 const title=cleanMusicTitle(m.track_name),artist=str(m.artist_name),release=str(m.release_name);
 const id=[mapping.recording_mbid,i.recording_mbid].find(x=>typeof x==="string"&&mbid.test(x))?.toLowerCase()??"";
 const names=[title,cleanMusicTitle(mapping.recording_name)].filter(Boolean);
 const artists=[artist,str(mapping.artist_credit_name),...list(mapping.artists).map(x=>str(x?.artist_credit_name)||str(x?.name))].filter(Boolean);
 // "Artist - Song" is only stripped when the uploader agrees with the prefix;
 // do not trust arbitrary text masquerading as a credited performer.
 const channel=artistChannelName(artist);
 const split=title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
 if(split&&channel&&normalizeMusic(split[1]).replace(/\s/g,"")===channel.replace(/\s/g,"")){
  names.push(cleanMusicTitle(split[2]));artists.push(split[1]);
 }
 if(channel)artists.push(channel);
 // Keep artist/title/release context even for mapped recordings: a shared recording
 // can appear on different albums, and unmapped metadata can later improve.
 const key=JSON.stringify([id,normalizeMusic(title),normalizeMusic(artist),normalizeMusic(release)]);
 return {title,artist,release,id,names,artists,key,raw:m};
}
function matchingOverride(f,entries){
 return list(entries).some(x=>normalizeMusic(x?.title)===normalizeMusic(f.title)&&normalizeMusic(x?.artist)===normalizeMusic(f.artist)&&f.title&&f.artist);
}
function hasAnimeTag(tags){
 return list(tags).some(tag=>{
  const name=typeof tag==="string"?tag:tag?.tag??tag?.name;
  return (typeof tag==="string"||tag?.count===undefined||tag.count>0)&&animeTags.has(normalizeMusic(name));
 });
}
function known(f,meta,overrides){
 if(matchingOverride(f,overrides.deny))return false;
 if(matchingOverride(f,overrides.allow))return true;
 const raw=f.raw,info=raw.additional_info??{};
 if(hasAnimeTag(info.tags)||hasAnimeTag(info.genres)||hasAnimeTag(meta?.tag?.recording)||hasAnimeTag(meta?.tag?.release_group))return true;
 // An artist being Japanese, or having made anime music before, is not sufficient.
 if([raw.release_name,meta?.release?.name].some(explicitAnime)||explicitAnimeVideo(raw.track_name,f.artist))return true;
 if(explicitAnime(raw.track_name)&&!/\b(?:reaction|reacts?|review|unboxing|trailer|teaser|preview|analysis|gameplay)\b|予告編|リアクション/i.test(str(raw.track_name)))return true;
 return null;
}
function themeMatch(data,f){
 return list(data?.songs).some(song=>{
  const title=normalizeMusic(song?.title);
  const names=f.names.map(normalizeMusic);
  if(!title||!names.includes(title)||!list(song?.animethemes).length)return false;
  const artists=list(song.artists).map(a=>normalizeMusic(a?.name)).filter(Boolean);
  return artists.some(a=>f.artists.map(normalizeMusic).includes(a));
 });
}
function soundtrackName(value){
 // Only an album explicitly called a soundtrack/OST can match an anime title.
 const s=str(value);
 const match=s.match(/^(.*?)\s*[-–—:（(\[]?\s*(?:(?:original|official|anime|tv anime)\s+)?(?:sound[\s-]*track|ost)\b/i);
 const jp=s.match(/^(.*?)\s*[-–—:（(\[]?\s*(?:オリジナル)?サウンドトラック/);
 const name=(match?.[1]??jp?.[1]??"").replace(/[\s\-:–—「『（(\[]+$/u,"").replace(/^[「『"“]+|[」』"”]+$/gu,"").trim();
 return normalizeMusic(name).length>=4?name:"";
}
function soundtrackMatch(data,name){
 const value=normalizeMusic(name);
 return list(data?.anime).some(a=>[a?.name,...list(a?.animesynonyms).map(s=>s?.text??s?.name)].some(n=>normalizeMusic(n)===value));
}
function query(path,params){return themes+path+"?"+new URLSearchParams(params);}
export function createAnimeMusicFilter({readJson,storage,now=Date.now,overrides=animeMusicOverrides}){
 let saved={};
 try{const parsed=JSON.parse(storage?.getItem(cacheName)??"{}");if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed))saved=parsed;}catch{}
 const cache=new Map(Object.entries(saved).filter(([,x])=>typeof x?.yes==="boolean"&&Number.isFinite(x.until)&&x.until>now()));
 const albumCache=new Map();
 let themesUnavailableUntil=0;
 function remember(key,yes,until){
  cache.set(key,{yes,until});
  if(cache.size>250)cache.delete(cache.keys().next().value);
  try{storage?.setItem(cacheName,JSON.stringify(Object.fromEntries(cache)));}catch{}
 }
 async function lookup(url,signal){
  if(signal.aborted)return null;
  try{return await readJson(url,signal);}catch{return null;}
 }
 async function lookupThemes(path,params,field,signal){
  if(themesUnavailableUntil>now()||signal.aborted)return null;
  const data=await lookup(query(path,params),signal);
  // Avoid sending a request for every historical title during downtime.
  if(!Array.isArray(data?.[field])){
   if(!signal.aborted)themesUnavailableUntil=now()+90000;
   return null;
  }
  return data;
 }
 async function albumMatch(name,signal){
  const key=normalizeMusic(name);
  if(albumCache.has(key))return albumCache.get(key);
  const data=await lookupThemes("anime/",{q:name,include:"animesynonyms","page[size]":"15"},"anime",signal);
  if(!Array.isArray(data?.anime))return null;
  const matched=soundtrackMatch(data,name);
  if(!signal.aborted){
   if(albumCache.size>=100)albumCache.delete(albumCache.keys().next().value);
   albumCache.set(key,matched);
  }
  return matched;
 }
 async function check(f,meta,signal){
  const direct=known(f,meta,overrides);
  if(direct!==null)return {yes:direct,complete:true};
  const cached=cache.get(f.key);
  if(cached&&cached.until>now())return {yes:cached.yes,complete:true,cached:true};
  // Verify title AND credited performer; a title-only match is too permissive.
  let complete=true;
  if(f.title&&f.artist){
   const data=await lookupThemes("song/",{q:f.names.at(-1)??f.title,include:"artists,animethemes","page[size]":"25"},"songs",signal);
   if(Array.isArray(data?.songs)){
    if(themeMatch(data,f))return {yes:true,complete:true};
   }else complete=false;
  }
  for(const name of new Set([f.release,str(meta?.release?.name)].map(soundtrackName).filter(Boolean))){
   const matched=await albumMatch(name,signal);
   if(matched)return {yes:true,complete:true};
   if(matched===null)complete=false;
  }
  // Without a metadata response a negative answer is only provisional.
  return {yes:false,complete:complete&&(!f.id||!!meta)};
 }
 return {
  async find(rows,signal){
   if(signal.aborted)return null;
   const candidates=list(rows).slice(0,recentAnimeListenCount).map(row=>({row,f:fields(row)})).filter(x=>x.f.title);
   if(candidates.length&&known(candidates[0].f,null,overrides)===true)return candidates[0].row;
   const ids=[...new Set(candidates.filter(({f})=>known(f,null,overrides)===null&&!(cache.get(f.key)?.until>now())).map(({f})=>f.id).filter(Boolean))];
   const details=ids.length?await lookup(metadata+"?"+new URLSearchParams({recording_mbids:ids.join(","),inc:"tag release"}),signal):null;
   if(signal.aborted)return null;
   // Check in newest-first groups, with bounded parallelism. Never display an
   // unknown or failed classification, and never let older tracks win a race.
   for(let offset=0;offset<candidates.length;offset+=3){
    const group=candidates.slice(offset,offset+3);
    const results=await Promise.all(group.map(async({f})=>{
     const result=await check(f,details?.[f.id],signal);
     if(!signal.aborted&&result.complete&&!result.cached&&known(f,null,overrides)===null)remember(f.key,result.yes,now()+(result.yes?7*86400000:3*3600000));
     return result.yes;
    }));
    if(signal.aborted)return null;
    const index=results.indexOf(true);
    if(index>=0)return group[index].row;
   }
   return null;
  }
 };
}
