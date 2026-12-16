import {classifyVisit} from "./visit.mjs";
const endpoint="https://yojohan-visitors.madcapsoru.workers.dev/internal/visit";
export async function forwardVisit(request, trusted, env, fetcher=fetch){
 if(env.VISITORS_ENABLED!=="true"||env.VISITORS_PRIVACY_NOTICE_READY!=="true"||typeof env.VISITORS_INGEST_SECRET!=="string"||env.VISITORS_INGEST_SECRET.length<32)return false;
 const event=classifyVisit(request,trusted);
 if(!event)return false;
 try{
  const response=await fetcher(endpoint,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.VISITORS_INGEST_SECRET},body:JSON.stringify(event),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(2500)});
  return response.status===204;
 }catch{return false;}
}
