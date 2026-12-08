// Inventory media references from already captured snapshots. No external URL fetches.
// This is NOT an account-wide Cloudinary inventory: unreferenced hosted assets need a
// separate authorized provider inventory. Never mark a full media backup complete without it.
const uuid="[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const formats=new Set(["jpg","png","gif","webp"]);
const enc=new TextEncoder();
function object(x){return x!==null&&typeof x==="object"&&!Array.isArray(x);}
function snapshotPosts(value){
 if(!object(value)||!Array.isArray(value.feedPosts))throw Error("Feed snapshot unavailable");
 return value.feedPosts;
}
export function inventoryFeedMedia({workspaceId,local,remote,publications,recovery}){
 if(typeof workspaceId!=="string"||!/^[a-f0-9]{32}$/.test(workspaceId))throw Error("Invalid workspace");
 if(!Array.isArray(publications)||!object(recovery)||!Array.isArray(recovery.checkpoints))throw Error("Incomplete media source inventory");
 const hosted=new Map(),external=new Map();
 const pattern=new RegExp("^feed/"+workspaceId+"/"+uuid+"$");
 function addExternal(url,kind,source,postId){
  if(typeof url!=="string"||!/^https:\/\/[^\s]+$/i.test(url)||url.length>2048)throw Error("Invalid external reference");
  const key=JSON.stringify([kind,url]);
  if(!external.has(key))external.set(key,{kind,url,references:[]});
  external.get(key).references.push({source,postId});
 }
 function addImage(media,source,postId){
  if(!object(media)||media.kind!=="cloudinary"||typeof media.mediaId!=="string"||!pattern.test(media.mediaId)||!formats.has(media.format))throw Error("Invalid hosted media reference");
  const existing=hosted.get(media.mediaId);
  if(existing&&existing.format!==media.format)throw Error("Conflicting image format");
  if(!existing)hosted.set(media.mediaId,{kind:"cloudinary",mediaId:media.mediaId,format:media.format,references:[]});
  hosted.get(media.mediaId).references.push({source,postId});
 }
 function scan(posts,source){
  const seen=new Set();
  for(const post of posts){
   if(!object(post)||typeof post.id!=="string"||!post.id||seen.has(post.id))throw Error("Invalid or duplicate post identity");
   seen.add(post.id);
   if(post.media!=null){
    if(post.media.kind==="cloudinary")addImage(post.media,source,post.id);
    else if(["image","video"].includes(post.media.kind))addExternal(post.media.url,post.media.kind,source,post.id);
    else throw Error("Unknown media kind");
   }
   if(post.cloudGallery!=null){
    if(!Array.isArray(post.cloudGallery)||post.media?.kind!=="cloudinary")throw Error("Invalid hosted gallery");
    for(const image of post.cloudGallery)addImage(image,source,post.id);
   }
   if(post.gallery!=null){
    if(!Array.isArray(post.gallery))throw Error("Invalid gallery");
    for(const url of post.gallery)addExternal(url,"image",source,post.id);
   }
  }
 }
 scan(snapshotPosts(local),"workspaceLocal");
 scan(snapshotPosts(remote?.payload),"workspaceCloud");
 for(const item of publications){
  if(!object(item?.publication)||typeof item.slug!=="string")throw Error("Invalid publication");
  // Stack publication does not contain a Feed. Any other missing Feed is ambiguous.
  if(item.slug.startsWith("stacks-")&&item.publication.feedPosts===undefined)continue;
  scan(snapshotPosts(item.publication),"publication:"+item.slug);
 }
 for(const checkpoint of recovery.checkpoints){
  if(!Number.isSafeInteger(checkpoint.id))throw Error("Invalid checkpoint");
  scan(snapshotPosts(checkpoint.backup),"checkpoint:"+checkpoint.id);
 }
 if(recovery.recovery!==null)scan(snapshotPosts(recovery.recovery),"recovery");
 return {hosted:[...hosted.values()].sort((a,b)=>a.mediaId.localeCompare(b.mediaId)),external:[...external.values()].sort((a,b)=>JSON.stringify([a.kind,a.url]).localeCompare(JSON.stringify([b.kind,b.url])))};
}
function b64(bytes){let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s);}
function matches(bytes,format){
 const ascii=(a,b)=>String.fromCharCode(...bytes.slice(a,b));
 if(format==="jpg")return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(format==="png")return bytes[0]===137&&ascii(1,8)==="PNG\r\n\x1a\n";
 if(format==="gif")return ["GIF87a","GIF89a"].includes(ascii(0,6));
 return format==="webp"&&ascii(0,4)==="RIFF"&&ascii(8,12)==="WEBP";
}
// Provider listing must be a trusted complete, owner-scoped snapshot, not inferred
// from the Feed. Referenced external images/videos remain links, not copied binaries.
export async function archiveHostedMedia({workspaceId,inventory,providerInventory,readImage,maxBytes=20*1024*1024}){
 if(typeof workspaceId!=="string"||!/^[a-f0-9]{32}$/.test(workspaceId)||!object(inventory)||!Array.isArray(inventory.hosted)||!Array.isArray(inventory.external)||providerInventory?.complete!==true||!Array.isArray(providerInventory.assets)||typeof readImage!=="function"||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>20*1024*1024)throw Error("Complete provider inventory required");
 const pattern=new RegExp("^feed/"+workspaceId+"/"+uuid+"$"),assets=new Map();
 for(const a of providerInventory.assets){
  if(a?.kind!=="cloudinary"||typeof a.mediaId!=="string"||!pattern.test(a.mediaId)||!formats.has(a.format)||assets.has(a.mediaId))throw Error("Invalid provider asset");
  assets.set(a.mediaId,{kind:a.kind,mediaId:a.mediaId,format:a.format});
 }
 for(const a of inventory.hosted){if(assets.get(a.mediaId)?.format!==a.format)throw Error("Referenced asset missing from provider inventory");}
 const images=[];let total=0;
 for(const a of [...assets.values()].sort((x,y)=>x.mediaId.localeCompare(y.mediaId))){
  const bytes=await readImage(a);
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>5*1024*1024||!matches(bytes,a.format)||bytes.length>maxBytes-total)throw Error("Image unavailable, invalid or too large");
  total+=bytes.length;
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  images.push({...a,byteLength:bytes.length,sha256:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join(""),bytes:b64(bytes)});
 }
 return {complete:true,recordCount:images.length,bytes:enc.encode(JSON.stringify({format:"yojohan-hosted-media",version:1,images}))};
}
