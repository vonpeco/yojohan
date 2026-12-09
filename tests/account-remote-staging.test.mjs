import test from "node:test";
import assert from "node:assert/strict";
import {handleRemoteStaging} from "../account-sync/staging/remote-staging-worker.mjs";
const origin="https://yojohan-account-staging.example.workers.dev",ui="https://yojohan-auth-staging.vercel.app";
const instance="00000000-0000-4000-8000-000000000099",owner="00000000-0000-4000-8000-000000000001";
function fixture(){
 const calls=[];
 const env={ACCOUNT_ENV:"staging",ACCOUNT_REMOTE_FIXTURE_ENABLED:"true",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_STAGING_ORIGIN:ui,ACCOUNT_FIXTURE_INSTANCE_ID:instance,ACCOUNT_WORKER_ORIGIN:origin,ACCOUNT_RECORD_FIXTURES_ENABLED:"true",ACCOUNT_KEY_FIXTURES_ENABLED:"true",SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_ALLOWED_SUBJECTS:owner,ACCOUNT_RECORD_FIXTURE_DB:{prepare(sql){calls.push(sql);assert.match(sql,/FROM account_staging_identity/);return {first:async()=>({instance_id:instance,purpose:"disposable-account-fixture"})};}}};
 const fetcher=async()=>Response.json({id:owner,role:"authenticated",is_anonymous:false});
 const call=(path,config=env,opts={})=>handleRemoteStaging(new Request(origin+path,{headers:{Origin:ui,Authorization:"Bearer a.b.c"},...opts}),config,fetcher);
 return {env,calls,call};
}
test("remote staging refuses wrong environment, origin, marker and local synthetic configuration",async()=>{
 const f=fixture();
 for(const overrides of [{ACCOUNT_ENV:"production"},{ACCOUNT_REMOTE_FIXTURE_ENABLED:"false"},{ACCOUNT_WORKER_ORIGIN:"https://yojohan.net"},{LOCAL_D1_TEST_ONLY:"true"},{ACCOUNT_STAGING_ORIGIN:"https://vonpeco.github.io"}]){
  assert.equal((await f.call("/api/session",{...f.env,...overrides})).status,503);
 }
 assert.equal(f.calls.length,0);
 const wrong={prepare(){return {first:async()=>({instance_id:"wrong",purpose:"disposable-account-fixture"})};}};
 assert.equal((await f.call("/api/session",{...f.env,ACCOUNT_RECORD_FIXTURE_DB:wrong})).status,503);
 const missing={prepare(){throw Error("No staging table");}};
 assert.equal((await f.call("/api/session",{...f.env,ACCOUNT_RECORD_FIXTURE_DB:missing})).status,503);
 assert.equal((await f.call("/api/workspace")).status,404);
 assert.equal((await f.call("/api/export/interactions")).status,404);
 assert.equal(f.calls.length,0);
});
test("remote staging routes authenticated session only after marker match",async()=>{
 const f=fixture();
 const response=await f.call("/api/session");
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{userId:owner});
 assert.equal(f.calls.length,1);
 assert.equal((await f.call("/api/session",f.env,{headers:{Origin:"https://yojohan.net",Authorization:"Bearer a.b.c"}})).status,403);
 assert.equal((await f.call("/api/keys/fixture",{...f.env,ACCOUNT_KEY_FIXTURES_ENABLED:"false"})).status,503);
});
