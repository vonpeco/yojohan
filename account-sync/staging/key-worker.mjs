// Authenticated staging-only wrapped-key endpoint. No raw keys or recovery secrets.
import {verifyAccount} from "./login/auth-worker.mjs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===keys;
function wrapped(x){
 if(!exact(x,"ciphertext,iv,version")||x.version!==1||typeof x.iv!=="string"||!/^[A-Za-z0-9+/]{16}$/.test(x.iv)||typeof x.ciphertext!=="string"||!/^[A-Za-z0-9+/]{64}$/.test(x.ciphertext))throw Error("Invalid wrapped key");
 return {version:1,iv:x.iv,ciphertext:x.ciphertext};
}
function json(body,status,origin){
 return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin",...(origin?{"Access-Control-Allow-Origin":origin}:{})}});
}
async function body(request){
 if(request.headers.get("Content-Type")?.split(";")[0]!=="application/json"||!request.body)throw Error("Invalid body");
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
 let n=0,s="";
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>1024){await reader.cancel();throw Error("Oversized");}s+=decoder.decode(value,{stream:true});}return JSON.parse(s+decoder.decode());}finally{reader.releaseLock();}
}
export async function handleKeyFixture(request,env,fetcher=fetch){
 if(env.ACCOUNT_ENV!=="staging"||env.ACCOUNT_AUTH_ENABLED!=="true"||env.ACCOUNT_KEY_FIXTURES_ENABLED!=="true"||!env.ACCOUNT_RECORD_FIXTURE_DB)return json({error:"Disabled"},503);
 const origin=request.headers.get("Origin"),allowed=env.ACCOUNT_STAGING_ORIGIN,url=new URL(request.url);
 if(!allowed||!(allowed==="https://yojohan-auth-staging.vercel.app"||/^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(allowed))||origin!==allowed)return json({error:"Forbidden"},403);
 if(url.pathname!=="/api/keys/fixture"||url.search)return json({error:"Not found"},404,origin);
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type","Cache-Control":"no-store","Vary":"Origin"}});
 if(request.method!=="POST")return json({error:"Method not allowed"},405,origin);
 const auth=await verifyAccount(request,env,fetcher);
 if(auth.status!==200)return json({error:"Access denied"},auth.status,origin);
 let b,key;try{
  b=await body(request);
  if(!b||typeof b.accountId!=="string"||!uuid.test(b.accountId)||!["read","initialize"].includes(b.action)||!exact(b,b.action==="read"?"accountId,action":"accountId,action,wrappedKey"))throw Error("Invalid request");
  if(b.action==="initialize")key=wrapped(b.wrappedKey);
 }catch{return json({error:"Invalid request"},400,origin);}
 if(b.accountId!==auth.userId)return json({error:"Access denied"},403,origin);
 const db=env.ACCOUNT_RECORD_FIXTURE_DB,owner=auth.userId;
 try{
  const enrolled=await db.prepare("SELECT user_id FROM account_users WHERE user_id=?").bind(owner).first();
  if(!enrolled)return json({error:"Account not enrolled"},403,origin);
  if(b.action==="initialize"){
   // One statement guards concurrent initialization and existing account data.
   const result=await db.prepare("INSERT INTO account_key_envelopes(user_id,wrapped_key) SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM account_records WHERE user_id=?) ON CONFLICT(user_id) DO NOTHING RETURNING user_id").bind(owner,JSON.stringify(key),owner).all();
   if(result.success!==true||!Array.isArray(result.results)||result.results.length>1)throw Error("Unconfirmed key");
   if(!result.results.length)return json({error:"Key initialization refused"},409,origin);
   return json({initialized:true},201,origin);
  }
  const row=await db.prepare("SELECT wrapped_key FROM account_key_envelopes WHERE user_id=?").bind(owner).first();
  if(!row){
   const existing=await db.prepare("SELECT 1 AS present FROM account_records WHERE user_id=? LIMIT 1").bind(owner).first();
   if(existing)return json({error:"Existing data without enrolled key"},409,origin);
   return json({wrappedKey:null},200,origin);
  }
  return json({wrappedKey:wrapped(JSON.parse(row.wrapped_key))},200,origin);
 }catch{return json({error:"Key operation unavailable"},503,origin);}
}
