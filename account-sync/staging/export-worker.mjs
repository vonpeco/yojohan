// Isolated integration prototype. Not imported by the deployed login-only application.
// Bind exclusively to synthetic staging databases; never bind the legacy production DB.
import {verifyAccount} from "./login/auth-worker.mjs";
import {issueExportChallenge,consumeExportProof} from "./legacy-proof.mjs";
import {readInteractionSnapshot} from "./interaction-export.mjs";
const workspace=/^[a-f0-9]{32}$/;
const hex64=/^[a-f0-9]{64}$/;
const paths=new Set(["/api/export/challenge","/api/export/interactions"]);
function json(body,status,origin){
 const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin"};
 if(origin)headers["Access-Control-Allow-Origin"]=origin;
 return new Response(JSON.stringify(body),{status,headers});
}
async function readBody(request){
 if(request.headers.get("Content-Type")?.split(";")[0]!=="application/json"||!request.body)throw Error("Invalid body");
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
 let size=0,raw="";
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();throw Error("Body too large");}raw+=decoder.decode(value,{stream:true});}
  return JSON.parse(raw+decoder.decode());
 }finally{reader.releaseLock();}
}
function exact(value,keys){return value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).sort().join(",")===keys;}
export async function handleExportRequest(request,env,fetcher=fetch){
 if(env.ACCOUNT_ENV!=="staging"||env.ACCOUNT_AUTH_ENABLED!=="true"||env.ACCOUNT_EXPORT_FIXTURES_ENABLED!=="true"||!env.ACCOUNT_PROOF_FIXTURE_DB||!env.LEGACY_EXPORT_FIXTURE_DB||env.ACCOUNT_PROOF_FIXTURE_DB===env.LEGACY_EXPORT_FIXTURE_DB)return json({error:"Disabled"},503);
 const allowed=env.ACCOUNT_STAGING_ORIGIN,origin=request.headers.get("Origin");
 if(typeof allowed!=="string"||!(/^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(allowed)||allowed==="https://yojohan-auth-staging.vercel.app")||origin!==allowed)return json({error:"Forbidden"},403);
 const url=new URL(request.url);
 if(!paths.has(url.pathname)||url.search)return json({error:"Not found"},404,origin);
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type","Cache-Control":"no-store","Vary":"Origin"}});
 if(request.method!=="POST")return json({error:"Method not allowed"},405,origin);
 const auth=await verifyAccount(request,env,fetcher);
 if(auth.status!==200)return json({error:"Access denied"},auth.status,origin);
 let body;try{body=await readBody(request);}catch{return json({error:"Invalid request"},400,origin);}
 const stage=env.ACCOUNT_PROOF_FIXTURE_DB,legacy=env.LEGACY_EXPORT_FIXTURE_DB;
 try{
  if(url.pathname.endsWith("/challenge")){
   if(!exact(body,"workspaceId")||typeof body.workspaceId!=="string"||!workspace.test(body.workspaceId))return json({error:"Invalid request"},400,origin);
   return json(await issueExportChallenge(stage,auth.userId,body.workspaceId),200,origin);
  }
  if(!exact(body,"challenge,proof")||!exact(body.challenge,"expiresAt,nonce,workspaceId")||typeof body.challenge.workspaceId!=="string"||!workspace.test(body.challenge.workspaceId)||typeof body.challenge.nonce!=="string"||!hex64.test(body.challenge.nonce)||!Number.isSafeInteger(body.challenge.expiresAt)||typeof body.proof!=="string"||!hex64.test(body.proof))return json({error:"Invalid request"},400,origin);
  if(!await consumeExportProof(stage,legacy,auth.userId,body.challenge,body.proof))return json({error:"Access denied"},403,origin);
  const snapshot=await readInteractionSnapshot(legacy,body.challenge.workspaceId);
  return json({format:"yojohan-private-interactions",version:1,snapshot},200,origin);
 }catch{return json({error:"Export unavailable"},503,origin);}
}
