import {musicPlaylistResponse} from "./music/playlist-api.mjs";
import {signVisitorRequest,checkVisitorSignature} from "./analytics/visitors/signing.mjs";
import {geolocation,ipAddress,next,waitUntil} from "@vercel/functions";
import {forwardVisit} from "./analytics/visitors/forward.mjs";
export default async function proxy(request:Request){
 const url=new URL(request.url);
 if(url.pathname==="/api/music/playlist")return musicPlaylistResponse(request,{key:process.env.YOUTUBE_DATA_API_KEY});
 // The temporary OIDC key relay has been retired.
 if(url.pathname.startsWith("/api/visitors/oidc-keys/"))return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
 // Probe only: no visitor metadata is read or transmitted.
 if(url.pathname==="/api/visitors/connection-check"){
  if(process.env.VERCEL_ENV!=="production"||process.env.VISITORS_CONNECTION_CHECK!=="true"||request.method!=="GET"||url.search)return new Response(null,{status:404});
  const result=(stage:string,status=503)=>new Response(null,{status,headers:{"Cache-Control":"no-store","X-Visitors-Check":stage}});
  const privateKey=process.env.VISITORS_SIGNING_KEY_V1;
  if(!privateKey)return result("signing-key-unavailable");
  let authorization:string;
  try{authorization=await signVisitorRequest(privateKey,"GET","/internal/connection-check");}
  catch{return result("signing-failed");}
  const stage=await checkVisitorSignature(authorization,"GET","/internal/connection-check");
  if(stage!=="verified")return result("local-"+stage);
  try{
   const response=await fetch("https://yojohan-visitors.madcapsoru.workers.dev/internal/connection-check",{headers:{Authorization:authorization},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5000)});
   if(response.status===204){
    const ready=result("connected",204);
    if(response.headers.get("X-Visitors-Mode")==="aggregate"&&process.env.VISITORS_AGGREGATE_ENABLED==="true"&&process.env.VISITORS_PRIVACY_NOTICE_READY==="true"&&/^[0-9a-f]{64}$/i.test(process.env.VISITORS_SKETCH_KEY_V1??""))ready.headers.set("X-Visitors-Mode","aggregate-ready");
    return ready;
   }
   if(response.status===403){
    const code=response.headers.get("X-Visitors-Worker-Check");
    return result(code&&["malformed","time-window","signature","verification-error"].includes(code)?"worker-"+code:"worker-identity-rejected");
   }
   return result("worker-unavailable");
  }catch{return result("connection-failed");}
 }
 if(process.env.VERCEL_ENV==="production"&&process.env.VISITORS_AGGREGATE_ENABLED==="true"&&process.env.VISITORS_PRIVACY_NOTICE_READY==="true"){
  try{
   const geo=geolocation(request);
   const trusted={ip:ipAddress(request),country:geo.country,countryRegion:geo.countryRegion};
   waitUntil(forwardVisit(request,trusted,process.env));
  }catch{/* Analytics must never prevent a page from loading. */}
 }
 return next();
}
