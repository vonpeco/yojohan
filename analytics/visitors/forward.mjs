import {classifyVisit} from "./visit.mjs";
import {signVisitorRequest} from "./signing.mjs";
const endpoint="https://yojohan-visitors.madcapsoru.workers.dev/internal/aggregate";
export async function forwardVisit(request,trusted,env,fetcher=(url,options)=>fetch(url,options)){
 if(env.VISITORS_AGGREGATE_ENABLED!=="true"||env.VISITORS_PRIVACY_NOTICE_READY!=="true"||typeof env.VISITORS_SIGNING_KEY_V1!=="string"||!(/^[0-9a-f]{64}$/i.test(env.VISITORS_SKETCH_KEY_V1??"")))return false;
 try{
  const event=await classifyVisit(request,trusted,env.VISITORS_SKETCH_KEY_V1);
  if(!event)return false;
  const body=JSON.stringify(event);
  const authorization=await signVisitorRequest(env.VISITORS_SIGNING_KEY_V1,"POST","/internal/aggregate",body);
  const response=await fetcher(endpoint,{method:"POST",headers:{"Content-Type":"application/json",Authorization:authorization},body,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(2500)});
  return response.status===204;
 }catch{return false;}
}
