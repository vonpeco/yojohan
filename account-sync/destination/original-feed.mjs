import {createDestinationKeyClient} from "./key-client.mjs";
import {createDestinationRecordClient} from "./record-client.mjs";
import {readAccountWithOrder} from "./account-order.mjs";
import {projectDraft,saveFeedTextDraft,createFeedTextDraft} from "./account-draft.mjs";
import {classifyFeedMedia} from "./login/feed-media-preview.mjs";
import {worker} from "./login/auth.mjs";

// Private projection for the existing React Feed. Never carry legacy auth or public routing metadata.
export function projectOriginalFeed(draft){
 const rows=draft?.projection?.sections?.feedPosts;
 if(!Array.isArray(rows)||draft.projection.readOnly!==true||!Number.isSafeInteger(draft.revision))throw Error("Verified account required");
 return {revision:draft.revision,posts:rows.map(({id,payload:p})=>{
  if(typeof id!=="string"||typeof p?.text!=="string"||typeof p.createdAt!=="string"||!Number.isFinite(Date.parse(p.createdAt)))throw Error("Unsupported imported post");
  const media=classifyFeedMedia(p),images=media.available.filter(m=>m.kind==="image"),videos=media.available.filter(m=>m.kind!=="image");
  const post={id,text:p.text,createdAt:p.createdAt,visibility:"private",spoiler:p.spoiler===true,draft:p.draft===true,pinned:p.pinned===true};
  if(typeof p.animeTitle==="string")post.animeTitle=p.animeTitle;
  if(Number.isSafeInteger(p.animeId)&&p.animeId>0)post.animeId=p.animeId;
  if(Number.isSafeInteger(p.episode)&&p.episode>0)post.episode=p.episode;
  if(Array.isArray(p.tags))post.tags=p.tags.filter(t=>typeof t==="string");
  if(images.length)post.gallery=images.map(m=>m.url);
  else if(videos.length)post.media={kind:"video",url:videos[0].url};
  return post;
 })};
}

export function openOriginalFeed({owner,getAccessToken,draftEditsEnabled,request=fetch}){
 const keys=createDestinationKeyClient({origin:worker,owner,getAccessToken,request});
 let records=null,closed=false,busy=false;
 const check=()=>{if(closed)throw Error("Account locked");};
 async function run(fn){check();if(busy)throw Error("Operation in progress");busy=true;try{const result=await fn();check();return result;}finally{busy=false;}}
 async function read(){return projectOriginalFeed(projectDraft(await readAccountWithOrder(records)));}
 return {
  async unlock(code){return run(async()=>{if(records)throw Error("Already unlocked");const key=await keys.unlock(code);check();records=createDestinationRecordClient({origin:worker,owner,key,getAccessToken,request});return read();});},
  async save({id,text,expectedRevision}){return run(async()=>{
   if(!records||draftEditsEnabled!==true)throw Error("Editing unavailable");
   const result=await (id?saveFeedTextDraft({client:records,id,text,expectedRevision}):createFeedTextDraft({client:records,text,expectedRevision}));
   if(result?.conflict)return {ok:false,conflict:true};
   if(result?.ok!==true)throw Error("Unconfirmed save");
   return {ok:true,...projectOriginalFeed(result)};
  });},
  lock(){closed=true;keys.lock();records?.lock();records=null;getAccessToken=null;}
 };
}
