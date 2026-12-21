import {checkVisitorSignature,parseVisitorSignature,VISITORS_PUBLIC_KEY} from "./signing.mjs";
import {isIP} from "node:net";
import {maskIp,retentionDays} from "./visit.mjs";
const pages=new Set(["feed","challenges","schedule","seasonal-planner","stacks","ask-peco","statistics","history","favorites-by-year"]);
const accountEndpoint="https://yojohan-account.madcapsoru.workers.dev/api/session";
const origin="https://yojohan.net";
const accountDestination="d7b493dc-29c9-4c89-a973-5c17f68f73aa";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const days=86400000;
const json=(body,status=200,cors=false)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff",...(cors?{"Access-Control-Allow-Origin":origin,"Vary":"Origin"}:{})}});
const bearer=(request)=>request.headers.get("Authorization")??"";
function ownerConfigured(env){return typeof env.VISITORS_OWNER_ID==="string"&&uuid.test(env.VISITORS_OWNER_ID)&&typeof env.VISITORS_ACCOUNT_SERVICE?.fetch==="function";}
async function ownerAllowed(request,env){
 const authorization=bearer(request);
 if(!ownerConfigured(env)||authorization.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization))return false;
 try{
  const response=await env.VISITORS_ACCOUNT_SERVICE.fetch(new Request(accountEndpoint,{method:"GET",headers:{Authorization:authorization,Origin:origin,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(5000)}));
  if(!response.ok)return false;
  const data=await response.json();
  return data?.userId===env.VISITORS_OWNER_ID&&data?.destination===accountDestination;
 }catch{return false;}
}
async function readSmallText(request){
 if(request.headers.get("Content-Type")?.split(";")[0]!=="application/json"||!request.body)throw Error("invalid");
 const reader=request.body.getReader();let size=0;const decoder=new TextDecoder("utf-8",{fatal:true});let value="";
 try{while(true){const {done,value:part}=await reader.read();if(done)break;size+=part.byteLength;if(size>2048){await reader.cancel();throw Error("too large");}value+=decoder.decode(part,{stream:true});}return value+decoder.decode();}finally{reader.releaseLock();}
}
function normalize(event,now){
 if(!event||typeof event!=="object"||Array.isArray(event)||!pages.has(event.page)||!["bot","mobile","desktop","unknown"].includes(event.device))return null;
 if(event.ip!==null&&(typeof event.ip!=="string"||!isIP(event.ip)))return null;
 if(event.country!==null&&(typeof event.country!=="string"||!(/^[A-Z]{2}$/.test(event.country))))return null;
 let source=null;if(event.source!==null){try{if(typeof event.source!=="string"||event.source.length>250)return null;const url=new URL(event.source);if(!["http:","https:"].includes(url.protocol)||url.origin!==event.source)return null;source=url.origin;}catch{return null;}}
 // Use receipt time, never a caller-supplied expiry.
 return [now.toISOString(),new Date(now.getTime()+retentionDays*days).toISOString(),event.page,event.ip,event.country,source,event.device];
}
export async function purgeExpired(env,now=new Date()){
 if(!env.VISITORS_DB)throw Error("Visitor storage unavailable");
 await env.VISITORS_DB.prepare("DELETE FROM visitor_requests WHERE expires_at <= ?").bind(now.toISOString()).run();
}
export async function handleVisitors(request,env,{now=new Date(),verificationKey=VISITORS_PUBLIC_KEY}={}){
 const url=new URL(request.url);
 // Readiness probe is intentionally storage-free and works with collection OFF.
 if(url.pathname==="/internal/connection-check"&&request.method==="GET"&&!url.search){
  const stage=await checkVisitorSignature(bearer(request),"GET","/internal/connection-check","",{now,publicKey:verificationKey});
  if(stage!=="verified"){
   const denied=json({error:"Forbidden"},403);
   denied.headers.set("X-Visitors-Worker-Check",stage);
   return denied;
  }
  return new Response(null,{status:204,headers:{"Cache-Control":"no-store"}});
 }
 if(url.pathname==="/internal/visit"){
  if(env.VISITORS_ENABLED!=="true"||env.VISITORS_READ_ENABLED!=="true"||!env.VISITORS_DB||!ownerConfigured(env))return json({error:"Disabled"},503);
  if(request.method!=="POST"||url.search)return json({error:"Not found"},404);
  const authorization=bearer(request);
  if(!parseVisitorSignature(authorization))return json({error:"Forbidden"},403);
  let body;try{body=await readSmallText(request);}catch{return json({error:"Invalid request"},400);}
  if(await checkVisitorSignature(authorization,"POST","/internal/visit",body,{now,publicKey:verificationKey})!=="verified")return json({error:"Forbidden"},403);
  let fields;try{fields=normalize(JSON.parse(body),now);}catch{return json({error:"Invalid request"},400);}
  if(!fields)return json({error:"Invalid request"},400);
  try{await env.VISITORS_DB.prepare("INSERT INTO visitor_requests(at,expires_at,page,ip,country,source,device) VALUES(?,?,?,?,?,?,?)").bind(...fields).run();return new Response(null,{status:204,headers:{"Cache-Control":"no-store"}});}
  catch{return json({error:"Storage unavailable"},503);}
 }
 if(url.pathname!=="/api/visitors")return json({error:"Not found"},404);
 // The authenticated dashboard can read existing statistics while collection is OFF.
 if(env.VISITORS_READ_ENABLED!=="true"||!env.VISITORS_DB||!ownerConfigured(env))return json({error:"Disabled"},503);
 if(request.headers.get("Origin")!==origin)return json({error:"Forbidden"},403);
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Authorization","Cache-Control":"no-store","Vary":"Origin"}});
 if(request.method!=="GET")return json({error:"Method not allowed"},405,true);
 if(!await ownerAllowed(request,env))return json({error:"Forbidden"},403,true);
 const reveal=url.searchParams.get("reveal")==="1";
 const before=url.searchParams.get("before");if(before!==null&&(!/^\d{1,15}$/.test(before)||!Number.isSafeInteger(Number(before))))return json({error:"Invalid cursor"},400,true);
 const today=now.toISOString().slice(0,10),week=new Date(now.getTime()-6*days).toISOString().slice(0,10);
 try{
  const db=env.VISITORS_DB,cutoff=now.toISOString();
  const totals=await db.prepare("SELECT day,SUM(requests) AS requests FROM visitor_daily_counts WHERE day>=? GROUP BY day ORDER BY day").bind(week).all();
  const uniques=await db.prepare("SELECT COUNT(DISTINCT ip) AS addresses FROM visitor_requests WHERE at>=? AND expires_at>? AND device!='bot'").bind(today+"T00:00:00.000Z",cutoff).first();
  const rows=await db.prepare("SELECT id,at,page,ip,country,source,device FROM visitor_requests WHERE expires_at>? AND id<? ORDER BY id DESC LIMIT 51").bind(cutoff,before===null?Number.MAX_SAFE_INTEGER:Number(before)).all();
  const recent=(rows.results??[]).slice(0,50).map(row=>({...row,ip:reveal?row.ip:maskIp(row.ip)}));
  return json({today,days:totals.results??[],uniqueAddresses:uniques?.addresses??0,recent,next:(rows.results??[]).length>50?recent.at(-1).id:null},200,true);
 }catch{return json({error:"Storage unavailable"},503,true);}
}
export default {fetch(request,env){return handleVisitors(request,env);},scheduled(_event,env,ctx){ctx.waitUntil(purgeExpired(env));}};
