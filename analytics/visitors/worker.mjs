import {checkVisitorSignature,parseVisitorSignature,VISITORS_PUBLIC_KEY} from "./signing.mjs";
import {dayOf,utcDayOf,hourOf,sketchDay,sections,sources,devices,referrers,browsers,validExtendedReferrer,validRegion,slots,estimateConnections} from "./visit.mjs";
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
function normalize(event,now,legacy=false,detail=false,extended=false){
 if(!event||typeof event!=="object"||Array.isArray(event)||Object.keys(event).sort().join(",")!==(extended?"browser,country,day,device,page,referrer,region,slot,source":detail?"browser,country,day,device,page,referrer,slot,source":"country,day,device,page,slot,source"))return null;
 if((detail||extended)&&(!(extended?validExtendedReferrer(event.referrer,event.source):referrers.has(event.referrer))||!browsers.has(event.browser)))return null;
 if(!sections.has(event.page)||!devices.has(event.device)||!sources.has(event.source))return null;
 if(typeof event.country!=="string"||!(/^(?:[A-Z]{2}|Unknown)$/.test(event.country)))return null;
 if(extended&&!validRegion(event.region,event.country))return null;
 if(event.slot!==null&&(!Number.isInteger(event.slot)||event.slot<0||event.slot>=slots))return null;
 // A request may cross midnight in transit; do not create a cross-day linkage.
 const calendarDay=legacy?utcDayOf:dayOf;
 if(event.day!==calendarDay(now)&&event.day!==calendarDay(new Date(now.getTime()-60000)))return null;
 if(!legacy)return event;
 // During rolling deploy, continue counting old proxy requests in Argentina time.
 // An old UTC sketch is compatible only during the first three UTC hours.
 const local=dayOf(now);
 return {...event,day:local,slot:event.day===sketchDay(local)?event.slot:null};
}
export async function purgeExpired(env,now=new Date()){
 if(!env.VISITORS_DB)throw Error("Visitor storage unavailable");
 const db=env.VISITORS_DB;
 await db.batch([
  db.prepare("DELETE FROM visitor_daily_slots WHERE day < ?").bind(utcDayOf(new Date(now.getTime()-days))),
  db.prepare("DELETE FROM visitor_local_slots WHERE day < ?").bind(dayOf(new Date(now.getTime()-days))),
  db.prepare("DELETE FROM visitor_aggregate_counts WHERE day < ?").bind(utcDayOf(new Date(now.getTime()-29*days))),
  db.prepare("DELETE FROM visitor_local_counts WHERE day < ?").bind(dayOf(new Date(now.getTime()-29*days))),
  db.prepare("DELETE FROM visitor_detail_counts WHERE day < ?").bind(dayOf(new Date(now.getTime()-29*days))),
  db.prepare("DELETE FROM visitor_region_counts WHERE day < ?").bind(dayOf(new Date(now.getTime()-29*days))),
  db.prepare("DELETE FROM visitor_aggregate_nonces WHERE expires_at <= ?").bind(Math.floor(now.getTime()/1000)),
  db.prepare("DELETE FROM visitor_requests WHERE expires_at <= ?").bind(now.toISOString()),
 ]);
}
async function aggregate(db,event,nonce,now){
 const facets=[["total","all"],["page",event.page],["hour",event.day===dayOf(now)?hourOf(now):"23"],["country",event.country],["source",event.source],["device",event.device]];
 if(event.slot!==null)facets.push(["measured","all"]);
 // A duplicate nonce causes the whole D1 batch to roll back before any counts change.
 const statements=[db.prepare("INSERT INTO visitor_aggregate_nonces(nonce,expires_at) VALUES(?,?)").bind(nonce,Math.floor(now.getTime()/1000)+120)];
 for(const [kind,label] of facets)statements.push(db.prepare("INSERT INTO visitor_local_counts(day,kind,label,requests) VALUES(?,?,?,1) ON CONFLICT(day,kind,label) DO UPDATE SET requests=requests+1").bind(event.day,kind,label));
 if(event.referrer!==undefined)for(const [kind,label] of [["referrer",event.referrer],["browser",event.browser]])statements.push(db.prepare("INSERT INTO visitor_detail_counts(day,kind,label,requests) VALUES(?,?,?,1) ON CONFLICT(day,kind,label) DO UPDATE SET requests=requests+1").bind(event.day,kind,label));
 if(event.region!==undefined)statements.push(db.prepare("INSERT INTO visitor_region_counts(day,label,requests) VALUES(?,?,1) ON CONFLICT(day,label) DO UPDATE SET requests=requests+1").bind(event.day,event.region));
 if(event.slot!==null)statements.push(db.prepare("INSERT OR IGNORE INTO visitor_local_slots(day,slot) VALUES(?,?)").bind(event.day,event.slot));
 await db.batch(statements);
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
  return new Response(null,{status:204,headers:{"Cache-Control":"no-store","X-Visitors-Mode":"aggregate"}});
 }
 // Retire the raw-IP endpoint, including on legacy signed requests.
 if(url.pathname==="/internal/visit")return json({error:"Retired"},410);
 if(url.pathname==="/internal/aggregate"||url.pathname==="/internal/aggregate-local"||url.pathname==="/internal/aggregate-detail"||url.pathname==="/internal/aggregate-v2"){
  const legacy=url.pathname==="/internal/aggregate";
  if(env.VISITORS_ENABLED!=="true"||env.VISITORS_READ_ENABLED!=="true"||!env.VISITORS_DB||!ownerConfigured(env))return json({error:"Disabled"},503);
  if(request.method!=="POST"||url.search)return json({error:"Not found"},404);
  const authorization=bearer(request),parsed=parseVisitorSignature(authorization);
  if(!parsed)return json({error:"Forbidden"},403);
  let body;try{body=await readSmallText(request);}catch{return json({error:"Invalid request"},400);}
  if(await checkVisitorSignature(authorization,"POST",url.pathname,body,{now,publicKey:verificationKey})!=="verified")return json({error:"Forbidden"},403);
  let event;try{event=normalize(JSON.parse(body),now,legacy,url.pathname==="/internal/aggregate-detail",url.pathname==="/internal/aggregate-v2");}catch{return json({error:"Invalid request"},400);}
  if(!event)return json({error:"Invalid request"},400);
  try{await aggregate(env.VISITORS_DB,event,parsed.nonce,now);return new Response(null,{status:204,headers:{"Cache-Control":"no-store"}});}
  catch{return json({error:"Storage unavailable"},503);}
 }
 if(url.pathname!=="/api/visitors")return json({error:"Not found"},404);
 // The authenticated dashboard can read existing statistics while collection is OFF.
 if(env.VISITORS_READ_ENABLED!=="true"||!env.VISITORS_DB||!ownerConfigured(env))return json({error:"Disabled"},503);
 if(request.headers.get("Origin")!==origin)return json({error:"Forbidden"},403);
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Authorization","Cache-Control":"no-store","Vary":"Origin"}});
 if(request.method!=="GET")return json({error:"Method not allowed"},405,true);
 if(!await ownerAllowed(request,env))return json({error:"Forbidden"},403,true);
 const today=dayOf(now),week=dayOf(new Date(now.getTime()-6*days));
 try{
  const db=env.VISITORS_DB;
  const totals=await db.prepare("SELECT day,requests FROM visitor_local_counts WHERE kind='total' AND label='all' AND day>=? ORDER BY day").bind(week).all();
  const measured=await db.prepare("SELECT requests FROM visitor_local_counts WHERE day=? AND kind='measured' AND label='all'").bind(today).first();
  const occupied=await db.prepare("SELECT COUNT(*) AS occupied FROM visitor_local_slots WHERE day=?").bind(today).first();
  const facets=await db.prepare("SELECT kind,label,requests FROM visitor_local_counts WHERE day=? AND kind IN ('page','hour','country','source','device') ORDER BY kind,requests DESC,label").bind(today).all();
  const details=await db.prepare("SELECT kind,label,requests FROM visitor_detail_counts WHERE day=? ORDER BY kind,requests DESC,label").bind(today).all();
  const regions=await db.prepare("SELECT 'region' AS kind,label,requests FROM visitor_region_counts WHERE day=? ORDER BY requests DESC,label").bind(today).all();
  const n=Number(measured?.requests??0),unique=estimateConnections(Number(occupied?.occupied??0),n);
  // Backward-compatible empty legacy fields during a rolling frontend deployment.
  return json({mode:"aggregate",timezone:"UTC-3",today,days:totals.results??[],uniqueConnections:unique,repeatRequests:Math.max(0,n-unique),breakdowns:[...(facets.results??[]),...(details.results??[]),...(regions.results??[])],uniqueAddresses:0,recent:[],next:null},200,true);

 }catch{return json({error:"Storage unavailable"},503,true);}
}
export default {fetch(request,env){return handleVisitors(request,env);},scheduled(_event,env,ctx){ctx.waitUntil(purgeExpired(env));}};
