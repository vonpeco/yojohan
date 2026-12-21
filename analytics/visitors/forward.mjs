import {classifyVisit} from "./visit.mjs";
import {signVisitorRequest} from "./signing.mjs";
const endpoint="https://yojohan-visitors.madcapsoru.workers.dev/internal/visit";
export async function forwardVisit(request,trusted,env,fetcher=(url,options)=>fetch(url,options)){
 if(env.VISITORS_ENABLED!=="true"||env.VISITORS_PRIVACY_NOTICE_READY!=="true"||typeof env.VISITORS_SIGNING_KEY_V1!=="string")return false;
 const event=classifyVisit(request,trusted);
 if(!event)return false;
 try{
  const body=JSON.stringify(event);
  const authorization=await signVisitorRequest(env.VISITORS_SIGNING_KEY_V1,"POST","/internal/visit",body);
  const response=await fetcher(endpoint,{method:"POST",headers:{"Content-Type":"application/json",Authorization:authorization},body,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(2500)});
  return response.status===204;
 }catch{return false;}
}
