import {checkVercel} from "./analytics/visitors/oidc.mjs";
import {geolocation,ipAddress,next,waitUntil} from "@vercel/functions";
import {forwardVisit} from "./analytics/visitors/forward.mjs";
export default async function proxy(request:Request){
 // Probe only: no request metadata or visitor address is transmitted.
 if(new URL(request.url).pathname==="/api/visitors/connection-check"){
  if(process.env.VERCEL_ENV!=="production"||process.env.VISITORS_CONNECTION_CHECK!=="true"||request.method!=="GET")return new Response(null,{status:404});
  // Fixed status labels only; never log or return a token, claims, IP, or response body.
  const result=(stage:string,status=503)=>new Response(null,{status,headers:{"Cache-Control":"no-store","X-Visitors-Check":stage}});
  const token=request.headers.get("x-vercel-oidc-token");
  if(!token)return result("identity-unavailable");
  try{
   const response=await fetch("https://yojohan-visitors.madcapsoru.workers.dev/internal/connection-check",{headers:{Authorization:"Bearer "+token},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5000)});
   if(response.status===204)return result("connected",204);
   if(response.status===403){
    const stage=await checkVercel("Bearer "+token);
    const remote=response.headers.get("X-Visitors-Worker-Check");
    const categories=["malformed","header","issuer","audience","scope","time-claims","time-window","keys-unavailable","key-mismatch","signature","verification-error"];
    return result(stage==="verified"?(remote&&categories.includes(remote)?"worker-"+remote:"worker-identity-rejected"):"local-"+stage);
   }
   return result("worker-unavailable");
  }catch{return result("connection-failed");}
 }
 if(process.env.VERCEL_ENV==="production"&&process.env.VISITORS_ENABLED==="true"&&process.env.VISITORS_PRIVACY_NOTICE_READY==="true"){
  try{
   const trusted={ip:ipAddress(request),country:geolocation(request).country};
   const token=request.headers.get("x-vercel-oidc-token");
   if(token)waitUntil(forwardVisit(request,trusted,{...process.env,VISITORS_OIDC_TOKEN:token}));
  }catch{/* Analytics must never prevent a page from loading. */}
 }
 return next();
}
