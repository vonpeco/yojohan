// Candidate legacy export route. Not deployed or wired to the production Worker.
// Reuses the legacy owner proof, not a Google session or the staging recovery key.
// No database mutation. Short-lived signed READ requests may be retried within the window.
import {readInteractionSnapshot} from "./interaction-export.mjs";
const origin="https://vonpeco.github.io",host="vonpeco-challenges-sync.madcapsoru.workers.dev",path="/api/backup/interactions";
const hex64=/^[a-f0-9]{64}$/,workspace=/^[a-f0-9]{32}$/,slugPattern=/^[a-z0-9-]{3,48}$/;
const enc=new TextEncoder();
function json(data,status,allowed=false){
 return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin",...(allowed?{"Access-Control-Allow-Origin":origin}:{})}});
}
async function bodyOf(request){
 if(request.headers.get("Content-Type")?.split(";")[0]!=="application/json"||!request.body)throw Error("Invalid body");
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let size=0,raw="";
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();throw Error("Too large");}raw+=decoder.decode(value,{stream:true});}return JSON.parse(raw+decoder.decode());}finally{reader.releaseLock();}
}
export async function handleLegacyInteractionRead(request,env,{now=Date.now()}={}){
 if(env.LEGACY_BACKUP_READ_ENABLED!=="true"||!env.AWC_DB)return json({error:"Disabled"},503);
 const u=new URL(request.url);
 if(u.protocol!=="https:"||u.hostname!==host||u.port||u.pathname!==path||u.search||request.headers.get("Origin")!==origin)return json({error:"Forbidden"},403);
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Cache-Control":"no-store","Vary":"Origin"}});
 if(request.method!=="POST")return json({error:"Method not allowed"},405,true);
 let b;try{b=await bodyOf(request);}catch{return json({error:"Invalid request"},400,true);}
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).sort().join(",")!=="auth,slug,updatedAt,workspaceId"||typeof b.workspaceId!=="string"||!workspace.test(b.workspaceId)||typeof b.slug!=="string"||!slugPattern.test(b.slug)||typeof b.auth!=="string"||!hex64.test(b.auth)||typeof b.updatedAt!=="string"||!Number.isFinite(Date.parse(b.updatedAt))||Math.abs(now-Date.parse(b.updatedAt))>30000)return json({error:"Invalid request"},400,true);
 try{
  const db=env.AWC_DB;
  const owner=await db.prepare("SELECT w.auth_key FROM awc_workspaces w JOIN awc_publications p ON p.workspace_id=w.id WHERE w.id=? AND p.slug=?").bind(b.workspaceId,b.slug).first();
  if(!owner||typeof owner.auth_key!=="string"||!hex64.test(owner.auth_key))return json({error:"Access denied"},403,true);
  const key=await crypto.subtle.importKey("raw",Uint8Array.from(owner.auth_key.match(/../g),x=>parseInt(x,16)),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  const message=[0,b.updatedAt,"backup:interactions:"+b.workspaceId,JSON.stringify({slug:b.slug,action:"read"})].join("\n");
  if(!await crypto.subtle.verify("HMAC",key,Uint8Array.from(b.auth.match(/../g),x=>parseInt(x,16)),enc.encode(message)))return json({error:"Access denied"},403,true);
  const snapshot=await readInteractionSnapshot(db,b.workspaceId);
  if(Object.values(snapshot).some(s=>s.rows.some(r=>r.slug!==b.slug)))return json({error:"Publication changed"},409,true);
  return json({format:"yojohan-private-interactions",version:1,snapshot},200,true);
 }catch{return json({error:"Export unavailable"},503,true);}
}
