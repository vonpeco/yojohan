import test from "node:test";
import assert from "node:assert/strict";
import {handleExportRequest} from "../account-sync/staging/export-worker.mjs";
import {signExportChallenge} from "../account-sync/staging/legacy-proof.mjs";
import {deriveWorkspaceAuthKey} from "../src/cloudSync.js";
const alice="00000000-0000-4000-8000-000000000001",bob="00000000-0000-4000-8000-000000000002",id="a".repeat(32),code=id+"."+"b".repeat(64);
const origin="https://yojohan-auth-staging.vercel.app";
async function fixture(){
 const challenges=new Map();let exports=0;
 const stage={prepare(sql){return {bind(...args){return {
  async run(){
   if(sql.startsWith("INSERT")){const [nonce,owner,workspace,expiry]=args;challenges.set(nonce,{owner,workspace,expiry,consumed:false});return {success:true,meta:{changes:1}};}
   const [now,nonce,owner,workspace,expiry]=args,row=challenges.get(nonce);
   if(!row||row.owner!==owner||row.workspace!==workspace||row.expiry!==expiry||row.expiry<now||row.consumed)return {success:true,meta:{changes:0}};
   row.consumed=true;return {success:true,meta:{changes:1}};
  },
  async first(){const [nonce,owner,workspace,expiry,now]=args,row=challenges.get(nonce);return row&&row.owner===owner&&row.workspace===workspace&&row.expiry===expiry&&expiry>=now&&!row.consumed?{nonce}:null;}
 };}};}};
 const authKey=await deriveWorkspaceAuthKey("b".repeat(64));
 const legacy={prepare(sql){assert.match(sql,/^SELECT /);return {bind(...args){return {sql,args,async first(){return args[0]===id?{auth_key:authKey}:null;}};}};},async batch(statements){
  exports++;
  assert.equal(statements.length,11);assert.ok(statements.every(s=>s.args[0]===id));
  return statements.map((s,i)=>({success:true,results:i===0?[{slug:"fixture"}]:i%2===1?[{count:1}]:[{slug:"fixture",id:"synthetic"}]}));
 }};
 const env={ACCOUNT_ENV:"staging",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_EXPORT_FIXTURES_ENABLED:"true",ACCOUNT_STAGING_ORIGIN:origin,ACCOUNT_PROOF_FIXTURE_DB:stage,LEGACY_EXPORT_FIXTURE_DB:legacy,SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_ALLOWED_SUBJECTS:alice+","+bob};
 const fetcher=async(_url,opts)=>Response.json({id:opts.headers.Authorization==="Bearer bob.b.c"?bob:alice,role:"authenticated",is_anonymous:false});
 function call(path,body,options={}){
  const {token="alice.b.c",site=origin,config=env,method="POST"}=options;
  return handleExportRequest(new Request(origin+path,{method,headers:{Origin:site,"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},...(method==="POST"?{body:JSON.stringify(body)}:{})}),config,fetcher);
 }
 return {env,call,exportCount:()=>exports};
}
test("verified identity and a valid single-use legacy proof are both required for private export",async()=>{
 const {call,exportCount}=await fixture();
 const response=await call("/api/export/challenge",{workspaceId:id});assert.equal(response.status,200);
 const challenge=await response.json(),proof=await signExportChallenge(code,alice,challenge);
 assert.equal((await call("/api/export/interactions",{challenge,proof},{token:"bob.b.c"})).status,403);
 assert.equal((await call("/api/export/interactions",{challenge,proof:"0".repeat(64)})).status,403);
 assert.equal(exportCount(),0);
 const result=await call("/api/export/interactions",{challenge,proof});
 assert.equal(result.status,200);assert.equal(result.headers.get("Cache-Control"),"no-store");
 const body=await result.json();assert.equal(body.format,"yojohan-private-interactions");assert.equal(body.snapshot.feedComments.recordCount,1);
 assert.equal((await call("/api/export/interactions",{challenge,proof})).status,403);assert.equal(exportCount(),1);
});
test("fixture export is disabled by default and rejects wrong origin, missing token and extra identity fields",async()=>{
 const {call,env,exportCount}=await fixture(),path="/api/export/challenge";
 assert.equal((await call(path,{workspaceId:id},{config:{...env,ACCOUNT_EXPORT_FIXTURES_ENABLED:"false"}})).status,503);
 assert.equal((await call(path,{workspaceId:id},{config:{...env,ACCOUNT_ENV:"production"}})).status,503);
 assert.equal((await call(path,{workspaceId:id},{site:"https://yojohan.net"})).status,403);
 assert.equal((await call(path,{workspaceId:id},{token:null})).status,401);
 assert.equal((await call(path,{workspaceId:id,userId:alice})).status,400);
 assert.equal((await call(path,{workspaceId:id},{method:"GET"})).status,405);
 assert.equal(exportCount(),0);
});
