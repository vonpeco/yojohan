import {geolocation,ipAddress,next,waitUntil} from "@vercel/functions";
import {forwardVisit} from "./analytics/visitors/forward.mjs";
export default async function proxy(request:Request){
 // Probe only: no request metadata or visitor address is transmitted.
 if(new URL(request.url).pathname==="/api/visitors/connection-check"){
  if(process.env.VERCEL_ENV!=="production"||process.env.VISITORS_CONNECTION_CHECK!=="true")return new Response(null,{status:404});
  const token=request.headers.get("x-vercel-oidc-token");
  if(!token)return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});
  try{
   const result=await fetch("https://yojohan-visitors.madcapsoru.workers.dev/internal/connection-check",{headers:{Authorization:"Bearer "+token},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5000)});
   return new Response(null,{status:result.status===204?204:503,headers:{"Cache-Control":"no-store"}});
  }catch{return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});}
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
