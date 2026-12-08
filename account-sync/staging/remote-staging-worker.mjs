// Remote staging entry; deliberately separate from the synthetic-auth local test Worker.
// No legacy bindings, export endpoints, fallback databases or production routes.
import {handleRequest} from "./login/auth-worker.mjs";
import {handleKeyFixture} from "./key-worker.mjs";
import {handleRecordFixture} from "./record-worker.mjs";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ui="https://yojohan-auth-staging.vercel.app";
function denied(status){return new Response(JSON.stringify({error:status===404?"Not found":"Disabled"}),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});}
export async function handleRemoteStaging(request,env,fetcher=fetch){
 const url=new URL(request.url);
 if(env.ACCOUNT_ENV!=="staging"||env.ACCOUNT_REMOTE_FIXTURE_ENABLED!=="true"||env.ACCOUNT_AUTH_ENABLED!=="true"||env.ACCOUNT_STAGING_ORIGIN!==ui||!uuid.test(env.ACCOUNT_FIXTURE_INSTANCE_ID??"")||!/^https:\/\/yojohan-account-staging\.[a-z0-9-]+\.workers\.dev$/.test(env.ACCOUNT_WORKER_ORIGIN??"")||url.origin!==env.ACCOUNT_WORKER_ORIGIN||env.LOCAL_D1_TEST_ONLY||!env.ACCOUNT_RECORD_FIXTURE_DB)return denied(503);
 if(url.search||!["/api/session","/api/keys/fixture","/api/records/fixture"].includes(url.pathname))return denied(404);
 // No query against real records before validating the dedicated database marker.
 try{
  const marker=await env.ACCOUNT_RECORD_FIXTURE_DB.prepare("SELECT instance_id,purpose FROM account_staging_identity WHERE singleton=1").first();
  if(marker?.instance_id!==env.ACCOUNT_FIXTURE_INSTANCE_ID||marker?.purpose!=="disposable-account-fixture")return denied(503);
 }catch{return denied(503);}
 const safeEnv={ACCOUNT_ENV:"staging",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_STAGING_ORIGIN:ui,ACCOUNT_RECORD_FIXTURE_DB:env.ACCOUNT_RECORD_FIXTURE_DB,ACCOUNT_RECORD_FIXTURES_ENABLED:env.ACCOUNT_RECORD_FIXTURES_ENABLED,ACCOUNT_KEY_FIXTURES_ENABLED:env.ACCOUNT_KEY_FIXTURES_ENABLED,SUPABASE_URL:env.SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY:env.SUPABASE_PUBLISHABLE_KEY,ACCOUNT_ALLOWED_SUBJECTS:env.ACCOUNT_ALLOWED_SUBJECTS};
 if(url.pathname==="/api/session")return handleRequest(request,safeEnv,fetcher);
 if(url.pathname==="/api/keys/fixture")return handleKeyFixture(request,safeEnv,fetcher);
 return handleRecordFixture(request,safeEnv,fetcher);
}
export default {fetch(request,env){return handleRemoteStaging(request,env);}};
