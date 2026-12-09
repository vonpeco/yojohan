// Staging-only, read-only remote adapter. Never call legacy sync functions (they can write).
// API base is supplied by the trusted application configuration, not an archive.
import {parseSyncCode,decryptWorkspace,deriveWorkspaceAuthKey,signWorkspaceUpdate,hashWorkspaceSnapshot} from "../../src/cloudSync.js";
import {stacksCredentials} from "../../src/stacksSync.js";
import {plannerCredentials} from "../../src/plannerSync.js";
const enc=new TextEncoder();
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
function output(value,recordCount){return {complete:true,bytes:enc.encode(JSON.stringify(value)),recordCount};}
function rejectSecrets(value){
 if(Array.isArray(value)){for(const x of value)rejectSecrets(x);return;}
 if(!object(value))return;
 for(const [k,v] of Object.entries(value)){
  if(/^(syncCode|auth[_-]?key|access[_-]?token|refresh[_-]?token|authorization|password|secret|api[_-]?key|recoveryCode|privateKey)$/i.test(k))throw Error("Unexpected credential field");
  rejectSecrets(v);
 }
}
const fields=["categories","missions","challenges","criteriaPacks","favorites","feedPosts","externalEntries","cachedEntries","ruleTemplates","activityLog","dateOverrides","profiles","commands","activeChallengeId","activeProfileId"];
function cleanWorkspace(value){
 if(!object(value)||!["categories","missions","challenges"].every(k=>Array.isArray(value[k]))||Object.keys(value).some(k=>!fields.includes(k)&&!["format","version","exportedAt","username"].includes(k)))throw Error("Unknown workspace structure");
 const clean=Object.fromEntries(fields.filter(k=>Object.hasOwn(value,k)).map(k=>[k,value[k]]));
 rejectSecrets(clean);return clean;
}
export function remoteSourceReaders({api,syncCode,slug,request=fetch,onPlannerState=()=>{},archiveAbsentPlanner=false}){
 const base=new URL(api);
 if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash)throw Error("Invalid configured API");
 const owner=parseSyncCode(syncCode);
 if(!owner||typeof slug!=="string"||!/^[a-z0-9-]{3,48}$/.test(slug))throw Error("Invalid legacy context");
 function url(path,params){const u=new URL(path,base.origin);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);return u;}
 async function get(path,params){
  const response=await request(url(path,params),{method:"GET",cache:"no-store",redirect:"error",credentials:"omit"});
  if(!response.ok)throw Error("Remote source unavailable");
  return response.json();
 }
 async function workspace(credentials,onState=()=>{},allowAbsent=false){
  const data=await get("/api/workspace",{id:credentials.id});
  if(data.version===0&&data.record===null){onState("not-created");if(allowAbsent)return {version:0,record:null,state:"confirmed-absent"};throw Error("Missing remote snapshot");}
  if(!Number.isSafeInteger(data.version)||data.version<1||data.record?.version!==data.version)throw Error("Missing or invalid remote snapshot");
  onState("record-found");
  return {version:data.version,payload:await decryptWorkspace(data.record,credentials.secret)};
 }
 async function selections(credentials,format,onState,allowAbsent=false){
  const data=await workspace(await credentials(syncCode),onState,allowAbsent);
  if(data.state==="confirmed-absent")return output(data,0);
  if(data.payload?.format!==format||data.payload.version!==1||!object(data.payload.selections)||Object.keys(data.payload).some(k=>!["format","version","selections"].includes(k)))throw Error("Unknown remote selections format");
  rejectSecrets(data.payload);
  return output(data,Object.keys(data.payload.selections).length);
 }
 return new Map([
 ["workspaceCloud",async()=>{
  const data=await workspace(owner),clean=cleanWorkspace(data.payload);
  const count=Object.values(clean).reduce((n,v)=>n+(Array.isArray(v)?v.length:object(v)?Object.keys(v).length:0),0);
  return output({version:data.version,payload:clean},count);
 }],
 ["stacksCloud",()=>selections(stacksCredentials,"yojohan-interest-stacks")],
 ["plannerCloud",()=>selections(plannerCredentials,"yojohan-seasonal-planner",onPlannerState,archiveAbsentPlanner===true)],
 ["publications",async()=>{
  const stackSlug="stacks-"+(await hashWorkspaceSnapshot("yojohan:stacks:publication:v1:"+slug)).slice(0,32);
  const entries=[];
  for(const s of [slug,stackSlug]){
   const body=await get("/api/publication",{slug:s});
   if(!object(body.publication)||typeof body.updatedAt!=="string"||!Array.isArray(body.publication.challenges))throw Error("Invalid public snapshot");
   rejectSecrets(body.publication);entries.push({slug:s,...body});
  }
  return output(entries,entries.length);
 }]
 ]);
}
// Only explicit, already-inventoried references. No account-wide media listing exists here.
// The legacy endpoint uses POST for an authenticated READ, never upload or delete.
export async function readRemoteImage({api,syncCode,reference,request=fetch}){
 const owner=parseSyncCode(syncCode),base=new URL(api);
 if(!owner||base.protocol!=="https:"||base.username||base.password||base.search||base.hash||reference?.kind!=="cloudinary"||!["jpg","png","gif","webp"].includes(reference.format)||typeof reference.mediaId!=="string"||!new RegExp("^feed/"+owner.id+"/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$").test(reference.mediaId))throw Error("Invalid media context");
 const data={kind:"cloudinary",mediaId:reference.mediaId,format:reference.format};
 const payload={action:"read",data};
 const updatedAt=new Date().toISOString();
 const auth=await signWorkspaceUpdate(await deriveWorkspaceAuthKey(owner.secret),0,{updatedAt,iv:"media:"+owner.id,ciphertext:JSON.stringify(payload)});
 const u=new URL("/api/media",base.origin);u.searchParams.set("id",owner.id);
 const response=await request(u,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,updatedAt,auth}),redirect:"error",cache:"no-store",credentials:"omit"});
 const types={jpg:"image/jpeg",png:"image/png",gif:"image/gif",webp:"image/webp"};
 if(!response.ok||response.headers.get("Content-Type")?.split(";")[0]!==types[data.format])throw Error("Image unavailable");
 const reader=response.body?.getReader();if(!reader)throw Error("Missing image body");
 const parts=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>5*1024*1024){await reader.cancel();throw Error("Image too large");}parts.push(value);}}finally{reader.releaseLock();}
 if(!size)throw Error("Empty image");
 const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
 return bytes;
}
