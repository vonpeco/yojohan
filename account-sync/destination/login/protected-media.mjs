import {parseSyncCode,deriveWorkspaceAuthKey,signWorkspaceUpdate} from "../../../src/cloudSync.js";
const origin="https://vonpeco.github.io",api="https://vonpeco-challenges-sync.madcapsoru.workers.dev",storageKey="awc2027-vonpeco-workspace-v1";
const formats={jpg:"image/jpeg",png:"image/png",gif:"image/gif",webp:"image/webp"};
const uuid="[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const limit=5*1024*1024;
export function protectedAttachments(post){
 const refs=[post?.media,...(Array.isArray(post?.cloudGallery)?post.cloudGallery:[])].filter(x=>x?.kind==="cloudinary");
 const seen=new Set();
 return refs.filter(x=>typeof x.mediaId==="string"&&Object.hasOwn(formats,x.format)&&new RegExp("^feed/[a-f0-9]{32}/"+uuid+"$").test(x.mediaId)&&!seen.has(x.mediaId)&&seen.add(x.mediaId)).slice(0,20).map(({mediaId,format})=>({kind:"cloudinary",mediaId,format}));
}
function matches(bytes,format){
 const ascii=(a,b)=>String.fromCharCode(...bytes.slice(a,b));
 if(format==="jpg")return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(format==="png")return bytes[0]===137&&ascii(1,8)==="PNG\r\n\x1a\n";
 if(format==="gif")return ["GIF87a","GIF89a"].includes(ascii(0,6));
 return format==="webp"&&ascii(0,4)==="RIFF"&&ascii(8,12)==="WEBP";
}
// Invoked only after explicit owner action. Never persist or return the legacy credential.
export async function readProtectedAttachment(image,{location,storage,request=fetch,signal}){
 if(location?.origin!==origin||location.pathname!=="/yojohan/account/")throw Error("Wrong account origin");
 const code=JSON.parse(storage.getItem(storageKey)??"null")?.syncCode;
 const workspace=typeof code==="string"?parseSyncCode(code):null;
 if(!workspace||image?.kind!=="cloudinary"||!Object.hasOwn(formats,image.format)||typeof image.mediaId!=="string"||!new RegExp("^feed/"+workspace.id+"/"+uuid+"$").test(image.mediaId))throw Error("Legacy attachment unavailable");
 const data={kind:"cloudinary",mediaId:image.mediaId,format:image.format},payload={action:"read",data},updatedAt=new Date().toISOString();
 const auth=await signWorkspaceUpdate(await deriveWorkspaceAuthKey(workspace.secret),0,{updatedAt,iv:"media:"+workspace.id,ciphertext:JSON.stringify(payload)});
 if(signal?.aborted)throw Error("Cancelled");
 const response=await request(api+"/api/media?id="+workspace.id,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,updatedAt,auth}),cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal});
 if(!response.ok||!response.body||response.headers.get("content-type")?.split(";")[0].trim()!==formats[image.format])throw Error("Attachment unavailable");
 const reader=response.body.getReader(),chunks=[];let total=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;if(signal?.aborted||total+value.byteLength>limit)throw Error("Invalid image size");chunks.push(value);total+=value.byteLength;}
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 if(signal?.aborted||!matches(bytes,image.format))throw Error("Invalid image");
 return new Blob([bytes],{type:formats[image.format]});
}
