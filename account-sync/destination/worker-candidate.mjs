// Dedicated owner account destination candidate. Do not bind the legacy or fixture DB.
// All imported records are create-only; separately gated draft revisions are isolated.
const verifyAccount=(()=>{
// Isolated staging-only identity gate. No legacy or production data bindings.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function config(env) {
  const project=String(env.SUPABASE_URL??"").replace(/\/$/,"");
  const key=String(env.SUPABASE_PUBLISHABLE_KEY??"");
  const allowed=String(env.ACCOUNT_ALLOWED_SUBJECTS??"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(project)||!key.startsWith("sb_publishable_")||!allowed.length||!allowed.every(x=>uuid.test(x)))return null;
  return {project,key,allowed:new Set(allowed)};
}
function result(status,userId=null){return {status,userId};}

// Verify the bearer token with the project's Auth server; never trust a
// locally decoded token or an identity supplied in a request body.
async function verifyAccount(request,env,fetcher=fetch){
  const cfg=config(env);
  if(!cfg)return result(503);
  const header=request.headers.get("Authorization")??"";
  if(header.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(header))return result(401);
  try{
    const response=await fetcher(cfg.project+"/auth/v1/user",{
      method:"GET",headers:{apikey:cfg.key,Authorization:header,Accept:"application/json"},
      redirect:"manual",signal:AbortSignal.timeout(5000)
    });
    // Never follow redirects with an Authorization header. Manual mode also works on older Workers.
    if(response.status>=300&&response.status<400)return result(503);
    if(response.status===401||response.status===403)return result(401);
    if(!response.ok)return result(503);
    const user=await response.json();
    const id=typeof user?.id==="string"?user.id.toLowerCase():"";
    if(!uuid.test(id)||user.role!=="authenticated"||user.is_anonymous===true)return result(401);
    if(!cfg.allowed.has(id))return result(403);
    return result(200,id);
  }catch{return result(503);}
}


return verifyAccount;
})();
const store=(()=>{
// Staging-only repository. Callers must pass an already verified owner subject.
// No HTTP route, key recovery, or migration is enabled by this module.
const collections=new Set(["challenges","categories","missions","criteriaPacks","feedPosts","favorites","stacks","seasonalPlanner","settings","profiles","commands","dateOverrides","ruleTemplates","activityLog","externalEntries","media","askPeco","askSettings","feedLikes","feedComments","feedCommentSettings","publications"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function identity(owner,collection,id){
  if(typeof owner!=="string"||!uuid.test(owner)||!collections.has(collection)||typeof id!=="string"||!id.trim()||id.length>200)throw Error("Invalid record identity");
  return [owner.toLowerCase(),collection,id];
}
function revision(value,min=0){
  if(!Number.isSafeInteger(value)||value<min||value>=Number.MAX_SAFE_INTEGER)throw Error("Invalid revision");
  return value;
}
// Experimental opaque envelope only; the production key design remains undecided.
// Validate shape, never accept plaintext or keys as extra fields.
function envelope(value){
  if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).sort().join(",")!=="ciphertext,iv,version"||value.version!==1||
    typeof value.iv!=="string"||!/^[A-Za-z0-9+/]{16}$/.test(value.iv)||
    typeof value.ciphertext!=="string"||value.ciphertext.length<24||value.ciphertext.length>500000||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.ciphertext))throw Error("Invalid encrypted envelope");
  return JSON.stringify({version:1,iv:value.iv,ciphertext:value.ciphertext});
}
const where="user_id=? AND collection=? AND record_id=?";
const now="strftime('%Y-%m-%dT%H:%M:%fZ','now')";
async function mutation(db,sql,args,next){
  // D1 mutation metadata may count trigger side effects (history/journal).
  // RETURNING identifies the changed account record itself, not auxiliary rows.
  const result=await db.prepare(sql+" RETURNING revision").bind(...args).all();
  if(result.success!==true||!Array.isArray(result.results))throw Error("Storage confirmation unavailable");
  if(result.results.length===0)return {ok:false,conflict:true};
  if(result.results.length!==1||result.results[0].revision!==next)throw Error("Unexpected mutation confirmation");
  return {ok:true,revision:next};
}
async function saveRecord(db,owner,collection,id,expected,payload){
  const key=identity(owner,collection,id);
  revision(expected);
  const encrypted=envelope(payload);
  if(expected===0)return mutation(db,"INSERT INTO account_records(user_id,collection,record_id,payload) VALUES(?,?,?,?) ON CONFLICT(user_id,collection,record_id) DO NOTHING",[...key,encrypted],1);
  return mutation(db,`UPDATE account_records SET payload=?,revision=revision+1,updated_at=${now} WHERE ${where} AND revision=? AND deleted_at IS NULL`,[encrypted,...key,expected],expected+1);
}
async function deleteRecord(db,owner,collection,id,expected){
  const key=identity(owner,collection,id);revision(expected,1);
  return mutation(db,`UPDATE account_records SET revision=revision+1,updated_at=${now},deleted_at=${now} WHERE ${where} AND revision=? AND deleted_at IS NULL`,[...key,expected],expected+1);
}
async function restoreRecord(db,owner,collection,id,expected,sourceRevision){
  const key=identity(owner,collection,id);revision(expected,1);revision(sourceRevision,1);
  if(sourceRevision>=expected)throw Error("Restore requires a historical revision");
  // Copy a historical encrypted envelope into a NEW revision atomically.
  // Future encryption design must support restoration without binding the ciphertext to the mutable revision.
  const historic=`SELECT payload FROM account_record_history WHERE ${where} AND revision=? AND deleted_at IS NULL`;
  const source=[...key,sourceRevision];
  return mutation(db,`UPDATE account_records SET payload=(${historic}),revision=revision+1,updated_at=${now},deleted_at=NULL WHERE ${where} AND revision=? AND EXISTS (${historic})`,[...source,...key,expected,...source],expected+1);
}
async function readRecord(db,owner,collection,id){
  return db.prepare(`SELECT record_id,revision,payload,updated_at,deleted_at FROM account_records WHERE ${where}`).bind(...identity(owner,collection,id)).first();
}
async function readHistory(db,owner,collection,id,beforeRevision=Number.MAX_SAFE_INTEGER){
  if(!Number.isSafeInteger(beforeRevision)||beforeRevision<1)throw Error("Invalid history cursor");
  const result=await db.prepare(`SELECT revision,payload,updated_at,deleted_at FROM account_record_history WHERE ${where} AND revision<? ORDER BY revision DESC LIMIT 50`).bind(...identity(owner,collection,id),beforeRevision).all();
  if(result.success!==true||!Array.isArray(result.results))throw Error("History unavailable");
  return result.results;
}

// Read-only collection listing for history and trash navigation. Encrypted payloads
// remain opaque until decrypted on the client. Cursors are scoped by caller context.
async function listRecords(db,owner,collection,{view="active",after=null,limit=25}={}){
 const [user,kind]=identity(owner,collection,"list");
 if(!["active","trash"].includes(view)||!Number.isSafeInteger(limit)||limit<1||limit>50||
   after!==null&&(typeof after!=="string"||!after.trim()||after.length>200))throw Error("Invalid record listing");
 const condition=view==="trash"?"deleted_at IS NOT NULL":"deleted_at IS NULL";
 const cursor=after===null?"":" AND record_id>?";
 const args=after===null?[user,kind,limit+1]:[user,kind,after,limit+1];
 const result=await db.prepare("SELECT record_id,revision,payload,updated_at,deleted_at FROM account_records WHERE user_id=? AND collection=? AND "+condition+cursor+" ORDER BY record_id COLLATE BINARY LIMIT ?").bind(...args).all();
 if(result.success!==true||!Array.isArray(result.results)||result.results.length>limit+1)throw Error("Record listing unavailable");
 const records=result.results.slice(0,limit);
 return {records,nextCursor:result.results.length>limit?records[records.length-1].record_id:null};
}

// Ordered, owner-scoped feed of exact historical revisions. Never advance a
// cursor if a journal entry cannot be resolved, or if the page is incomplete.
async function readChanges(db,owner,{after=0,limit=25}={}){
 const [user]=identity(owner,"settings","journal");
 if(!Number.isSafeInteger(after)||after<0||!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error("Invalid change cursor");
 const result=await db.prepare(`SELECT j.sequence,j.collection,j.record_id,j.revision,
 CASE WHEN r.revision=j.revision THEN r.payload ELSE h.payload END AS payload,
 CASE WHEN r.revision=j.revision THEN r.updated_at ELSE h.updated_at END AS updated_at,
 CASE WHEN r.revision=j.revision THEN r.deleted_at ELSE h.deleted_at END AS deleted_at
 FROM account_change_journal j
 JOIN account_records r ON r.user_id=j.user_id AND r.collection=j.collection AND r.record_id=j.record_id
 LEFT JOIN account_record_history h ON h.user_id=j.user_id AND h.collection=j.collection AND h.record_id=j.record_id AND h.revision=j.revision
 WHERE j.user_id=? AND j.sequence>? ORDER BY j.sequence LIMIT ?`).bind(user,after,limit+1).all();
 if(result.success!==true||!Array.isArray(result.results)||result.results.length>limit+1)throw Error("Change feed unavailable");
 let cursor=after;
 for(const row of result.results){
  if(!Number.isSafeInteger(row.sequence)||row.sequence<=cursor||typeof row.payload!=="string"||typeof row.updated_at!=="string")throw Error("Incomplete change feed");
  cursor=row.sequence;
 }
 const changes=result.results.slice(0,limit);
 return {changes,cursor:changes.at(-1)?.sequence??after,hasMore:result.results.length>limit};
}

return {listRecords,readRecord,readHistory,restoreRecord,saveRecord,deleteRecord,readChanges};
})();
const handleAccountKey=(()=>{
// Authenticated staging-only wrapped-key endpoint. No raw keys or recovery secrets.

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
async function handleAccountKey(request,env,fetcher=fetch){
 if(env.ACCOUNT_ENV!=="destination"||env.ACCOUNT_AUTH_ENABLED!=="true"||env.ACCOUNT_KEY_ENROLLMENT_ENABLED!=="true"||!env.ACCOUNT_DB)return json({error:"Disabled"},503);
 const origin=request.headers.get("Origin"),allowed=env.ACCOUNT_UI_ORIGIN,url=new URL(request.url);
 if(allowed!==ui||![ui,customUi].includes(origin))return json({error:"Forbidden"},403);
 if(url.pathname!=="/api/keys"||url.search)return json({error:"Not found"},404,origin);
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
 const db=env.ACCOUNT_DB,owner=auth.userId;
 try{
  const enrolled=await db.prepare("SELECT user_id FROM account_users WHERE user_id=?").bind(owner).first();
  if(!enrolled&&b.action==="read")return json({wrappedKey:null},200,origin);
  if(!enrolled){
   const created=await db.prepare("INSERT INTO account_users(user_id) VALUES(?) ON CONFLICT(user_id) DO NOTHING").bind(owner).run();
   if(created.success!==true)throw Error("Enrollment unavailable");
  }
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

return handleAccountKey;
})();
const handleAccountRecord=(()=>{
const {listRecords,readRecord,readHistory,restoreRecord,saveRecord,deleteRecord,readChanges}=store;
// Isolated fixture API for encrypted record history and recovery. No production deployment.


const path="/api/records";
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
async function handleAccountRecord(request,env,fetcher=fetch){
 if(env.ACCOUNT_ENV!=="destination"||env.ACCOUNT_AUTH_ENABLED!=="true"||env.ACCOUNT_RECORDS_ENABLED!=="true"||!env.ACCOUNT_DB)return json({error:"Disabled"},503);
 const origin=request.headers.get("Origin"),allowed=env.ACCOUNT_UI_ORIGIN;
 if(allowed!==ui||![ui,customUi].includes(origin))return json({error:"Forbidden"},403);
 const url=new URL(request.url);
 if(url.pathname!==path||url.search)return json({error:"Not found"},404,origin);
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type","Cache-Control":"no-store","Vary":"Origin"}});
 if(request.method!=="POST")return json({error:"Method not allowed"},405,origin);
 const auth=await verifyAccount(request,env,fetcher);
 if(auth.status!==200)return json({error:"Access denied"},auth.status,origin);
 let b;try{b=await bodyOf(request);}catch{return json({error:"Invalid request"},400,origin);}
 const bad=()=>json({error:"Invalid request"},400,origin);
 if(!b||!(b.action==="changes"||collections.has(b.collection)))return bad();
 const db=env.ACCOUNT_DB,owner=auth.userId;
 if(b.accountId!==owner)return json({error:"Access denied"},403,origin);
 try{
  const key=await db.prepare("SELECT user_id FROM account_key_envelopes WHERE user_id=?").bind(owner).first();
  if(!key)return json({error:"Account key required"},403,origin);
  // Only a separately enabled, reserved encrypted draft can acquire revisions.
  // All original imports and order metadata remain create-only.
  if(b.action==="saveDraft"){
   if(env.ACCOUNT_EDITS_ENABLED!=="true"||b.collection!=="settings"||b.recordId!=="account:workspace-draft:v1")return json({error:"Write disabled"},403,origin);
   b={...b,action:"save"};
  }else if(!["changes","list","history","save"].includes(b.action)||b.action==="save"&&(env.ACCOUNT_IMPORT_ENABLED!=="true"||b.expectedRevision!==0||b.recordId==="account:workspace-draft:v1"))return json({error:"Write disabled"},403,origin);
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

return handleAccountRecord;
})();
const ui="https://vonpeco.github.io",customUi="https://yojohan.net",worker="https://yojohan-account.madcapsoru.workers.dev",instance="d7b493dc-29c9-4c89-a973-5c17f68f73aa";
function json(data,status,origin){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin",...(origin?{"Access-Control-Allow-Origin":origin}:{})}});}
export async function handleDestination(request,env,fetcher=fetch){
 const url=new URL(request.url);
 if(env.ACCOUNT_ENV!=="destination"||env.ACCOUNT_DESTINATION_ENABLED!=="true"||env.ACCOUNT_AUTH_ENABLED!=="true"||env.ACCOUNT_UI_ORIGIN!==ui||env.ACCOUNT_WORKER_ORIGIN!==worker||env.ACCOUNT_DESTINATION_INSTANCE_ID!==instance||!env.ACCOUNT_DB||env.AWC_DB||env.ACCOUNT_RECORD_FIXTURE_DB||url.origin!==worker)return json({error:"Disabled"},503);
 const origin=request.headers.get("Origin");
 if(![ui,customUi].includes(origin))return json({error:"Forbidden"},403);
 if(url.search||!["/api/session","/api/keys","/api/records"].includes(url.pathname))return json({error:"Not found"},404,origin);
 try{
  const marker=await env.ACCOUNT_DB.prepare("SELECT instance_id,purpose FROM account_destination_identity WHERE singleton=1").first();
  if(marker?.instance_id!==instance||marker?.purpose!=="owner-account-destination-v1")return json({error:"Wrong destination"},503,origin);
 }catch{return json({error:"Wrong destination"},503,origin);}
 if(url.pathname==="/api/keys")return handleAccountKey(request,env,fetcher);
 if(url.pathname==="/api/records")return handleAccountRecord(request,env,fetcher);
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Authorization","Cache-Control":"no-store","Vary":"Origin"}});
 if(request.method!=="GET")return json({error:"Method not allowed"},405,origin);
 const auth=await verifyAccount(request,env,fetcher);
 if(auth.status!==200)return json({error:"Access denied"},auth.status,origin);
 return json({userId:auth.userId,destination:instance,draftEditsEnabled:env.ACCOUNT_EDITS_ENABLED==="true"},200,origin);
}
// Dashboard configuration: only the dedicated D1 binding and the two
// authentication values are required. Only key enrollment and create-only import are enabled; normal editing remains blocked.
export function dashboardEnvironment(env){
 return {...env,SUPABASE_URL:"https://lqkgpctqfhlsdkcpftci.supabase.co",ACCOUNT_ENV:"destination",ACCOUNT_DESTINATION_ENABLED:"true",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_UI_ORIGIN:ui,ACCOUNT_WORKER_ORIGIN:worker,ACCOUNT_DESTINATION_INSTANCE_ID:instance,ACCOUNT_KEY_ENROLLMENT_ENABLED:"true",ACCOUNT_RECORDS_ENABLED:"true",ACCOUNT_IMPORT_ENABLED:"true"};
}
export default {fetch(request,env){return handleDestination(request,dashboardEnvironment(env));}};
