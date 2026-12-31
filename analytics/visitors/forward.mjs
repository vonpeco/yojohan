import {classifyVisit} from "./visit.mjs";
import {signVisitorRequest} from "./signing.mjs";
const origin="https://yojohan-visitors.madcapsoru.workers.dev";
export async function forwardVisit(request,trusted,env,fetcher=(url,options)=>fetch(url,options)){
 if(env.VISITORS_AGGREGATE_ENABLED!=="true"||env.VISITORS_PRIVACY_NOTICE_READY!=="true"||typeof env.VISITORS_SIGNING_KEY_V1!=="string"||!(/^[0-9a-f]{64}$/i.test(env.VISITORS_SKETCH_KEY_V1??"")))return false;
 try{
  const now=new Date(),key=env.VISITORS_SKETCH_KEY_V1;
  const rawForwarded=request.headers.get("x-forwarded-for");
  const visitorIp=request.headers.get("cf-connecting-ip")||(rawForwarded?rawForwarded.split(",")[0].trim():"")||request.headers.get("x-real-ip")||"";
  async function send(path,event){
   const body=JSON.stringify(event);
   const authorization=await signVisitorRequest(env.VISITORS_SIGNING_KEY_V1,"POST",path,body);
   const headers={"Content-Type":"application/json",Authorization:authorization};
   if(visitorIp)headers["x-visitor-ip"]=visitorIp;
   return fetcher(origin+path,{method:"POST",headers,body,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(2500)});
  }
  const event=await classifyVisit(request,trusted,key,now,{extended:true});
  if(!event)return false;
  let response=await send("/internal/aggregate-v2",event);
  if(response.status===404){
   // The older detail endpoint only accepts fixed labels; classify without extended metadata.
   const detail=await classifyVisit(request,trusted,key,now,{details:true});
   if(!detail)return false;
   response=await send("/internal/aggregate-detail",detail);
  }
  // Only fallback for old Workers that explicitly do not have the new endpoint.
  // Never retry a request that may already have been counted.
  if(response.status===404){
   const {referrer,browser,region,...local}=event;
   response=await send("/internal/aggregate-local",local);
  }
  if(response.status===404){
   const legacy=await classifyVisit(request,trusted,key,now,{legacy:true});
   if(!legacy)return false;
   response=await send("/internal/aggregate",legacy);
  }
  return response.status===204;
 }catch{return false;}
}
