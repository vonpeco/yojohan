import {openAccountSession} from "./account-session.mjs";
import {classifyFeedMedia} from "./login/feed-media-preview.mjs";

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

export function openOriginalFeed(options){
 const session=openAccountSession(options);
 return {
  async unlock(code){return projectOriginalFeed(await session.unlock(code));},
  async save({id,text,expectedRevision}){
   const result=await session.edit(id?"feedText":"createFeed",{id,text,expectedRevision});
   if(result.conflict)return result;
   return {ok:true,...projectOriginalFeed(result)};
  },
  lock(){session.lock();}
 };
}

import {validAccountFeedDraft} from "./account-draft.mjs";
export function projectComposerDrafts(snapshot){
 const rows=snapshot?.projection?.sections?.feedPosts;
 if(snapshot?.projection?.readOnly!==true||!Array.isArray(rows))throw Error("Verified account required");
 const drafts=rows.filter(r=>r.payload?.draft===true);
 const posts=drafts.filter(r=>validAccountFeedDraft(r.id,r.payload)).map(r=>structuredClone(r.payload));
 return {posts,protectedCount:drafts.length-posts.length};
}
