// Isolated fixture API for encrypted record history and recovery. No production deployment.
import {verifyAccount} from "./login/auth-worker.mjs";
import {listRecords,readRecord,readHistory,restoreRecord,saveRecord,deleteRecord,readChanges} from "./record-store.mjs";
const path="/api/records/fixture";
const collections=new Set(["challenges","categories","missions","criteriaPacks","feedPosts","favorites","stacks","seasonalPlanner","settings","profiles","commands","dateOverrides","ruleTemplates","activityLog","externalEntries","media","askPeco","askSettings","feedLikes","feedComments","feedCommentSettings","publications"]);
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===keys;
const id=x=>typeof x==="string"&&x.trim().length>0&&x.length<=200;
const revision=x=>Number.isSafeInteger(x)&&x>=1&&x<Number.MAX_SAFE_INTEGER;
function json(body,status,origin){
 const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin"};
 if(origin)headers["Access-Control-Allow-Origin"]=origin;
 return new Response(JSON.stringify(body),{status,headers});
}
async function bodyOf(request){
 if(request.headers.get("Content-Type")?.split(";")[0]!=="application/json"||!request.body)throw Error("Invalid body");
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let size=0,text="";
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>510000){await reader.cancel();throw Error("Oversized");}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}
 finally{reader.releaseLock();}
}
export async function handleRecordFixture(request,env,fetcher=fetch){
 if(env.ACCOUNT_ENV!=="staging"||env.ACCOUNT_AUTH_ENABLED!=="true"||env.ACCOUNT_RECORD_FIXTURES_ENABLED!=="true"||!env.ACCOUNT_RECORD_FIXTURE_DB)return json({error:"Disabled"},503);
 const origin=request.headers.get("Origin"),allowed=env.ACCOUNT_STAGING_ORIGIN;
 if(typeof allowed!=="string"||!(allowed==="https://yojohan-auth-staging.vercel.app"||/^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(allowed))||origin!==allowed)return json({error:"Forbidden"},403);
 const url=new URL(request.url);
 if(url.pathname!==path||url.search)return json({error:"Not found"},404,origin);
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type","Cache-Control":"no-store","Vary":"Origin"}});
 if(request.method!=="POST")return json({error:"Method not allowed"},405,origin);
 const auth=await verifyAccount(request,env,fetcher);
 if(auth.status!==200)return json({error:"Access denied"},auth.status,origin);
 let b;try{b=await bodyOf(request);}catch{return json({error:"Invalid request"},400,origin);}
 const bad=()=>json({error:"Invalid request"},400,origin);
 if(!b||!(b.action==="changes"||collections.has(b.collection)))return bad();
 const db=env.ACCOUNT_RECORD_FIXTURE_DB,owner=auth.userId;
 if(b.accountId!==owner)return json({error:"Access denied"},403,origin);
 try{
  if(b.action==="changes"){
   if(!exact(b,"accountId,action,after,limit")||!Number.isSafeInteger(b.after)||b.after<0||!Number.isSafeInteger(b.limit)||b.limit<1||b.limit>50)return bad();
   if(b.accountId!==owner)return json({error:"Access denied"},403,origin);
   return json(await readChanges(db,owner,{after:b.after,limit:b.limit}),200,origin);
  }
  if(b.action==="list"){
   if(!exact(b,"accountId,action,after,collection,limit,view")||!["active","trash"].includes(b.view)||!(b.after===null||id(b.after))||!Number.isSafeInteger(b.limit)||b.limit<1||b.limit>50)return bad();
   return json(await listRecords(db,owner,b.collection,{view:b.view,after:b.after,limit:b.limit}),200,origin);
  }
  if(b.action==="history"){
   if(!exact(b,"accountId,action,beforeRevision,collection,recordId")||!id(b.recordId)||!(b.beforeRevision===null||revision(b.beforeRevision)))return bad();
   const record=await readRecord(db,owner,b.collection,b.recordId);
   if(!record)return json({error:"Not found"},404,origin);
   const history=await readHistory(db,owner,b.collection,b.recordId,b.beforeRevision??Number.MAX_SAFE_INTEGER);
   return json({record,history},200,origin);
  }
  if(b.action==="save"||b.action==="delete"){
   // Account ID is only an assertion against the verified token, never an authority.
   if(b.accountId!==owner)return json({error:"Access denied"},403,origin);
   if(!id(b.recordId))return bad();
   if(b.action==="save"){
    if(!exact(b,"accountId,action,collection,expectedRevision,payload,recordId")||!(b.expectedRevision===0||revision(b.expectedRevision))||!exact(b.payload,"ciphertext,iv,version")||b.payload.version!==1||typeof b.payload.iv!=="string"||! /^[A-Za-z0-9+/]{16}$/.test(b.payload.iv)||typeof b.payload.ciphertext!=="string"||b.payload.ciphertext.length<24||b.payload.ciphertext.length>500000||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b.payload.ciphertext))return bad();
    const result=await saveRecord(db,owner,b.collection,b.recordId,b.expectedRevision,b.payload);
    return json(result,result.ok?200:409,origin);
   }
   if(!exact(b,"accountId,action,collection,expectedRevision,recordId")||!revision(b.expectedRevision))return bad();
   const result=await deleteRecord(db,owner,b.collection,b.recordId,b.expectedRevision);
   return json(result,result.ok?200:409,origin);
  }
  if(b.action==="restore"){
   if(!exact(b,"accountId,action,collection,expectedRevision,recordId,sourceRevision")||!id(b.recordId)||!revision(b.expectedRevision)||!revision(b.sourceRevision)||b.sourceRevision>=b.expectedRevision)return bad();
   const result=await restoreRecord(db,owner,b.collection,b.recordId,b.expectedRevision,b.sourceRevision);
   return json(result,result.ok?200:409,origin);
  }
  return bad();
 }catch{return json({error:"Record operation unavailable"},503,origin);}
}
