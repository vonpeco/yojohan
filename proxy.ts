import {geolocation,ipAddress,next,waitUntil} from "@vercel/functions";
import {forwardVisit} from "./analytics/visitors/forward.mjs";
export default function proxy(request:Request){
 if(process.env.VERCEL_ENV==="production"&&process.env.VISITORS_ENABLED==="true"&&process.env.VISITORS_PRIVACY_NOTICE_READY==="true"){
  try{
   const trusted={ip:ipAddress(request),country:geolocation(request).country};
   waitUntil(forwardVisit(request,trusted,process.env));
  }catch{/* Analytics must never prevent a page from loading. */}
 }
 return next();
}
