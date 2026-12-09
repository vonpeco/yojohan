// Local runtime test entry ONLY. Never deploy this Worker.
// Synthetic bearer verification is intentional; actual OAuth is tested separately.
import {handleKeyFixture} from "./key-worker.mjs";
import {handleRecordFixture} from "./record-worker.mjs";
const owner="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
export default {async fetch(request,env){
 if(new URL(request.url).hostname!=="127.0.0.1"||env.LOCAL_D1_TEST_ONLY!=="true")return new Response("Disabled",{status:503});
 const fixtureEnv={...env,ACCOUNT_ENV:"staging",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_RECORD_FIXTURES_ENABLED:"true",ACCOUNT_KEY_FIXTURES_ENABLED:"true",ACCOUNT_STAGING_ORIGIN:"https://yojohan-auth-staging.vercel.app",SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_ALLOWED_SUBJECTS:owner+","+other};
 const handler=new URL(request.url).pathname==="/api/keys/fixture"?handleKeyFixture:handleRecordFixture;
 return handler(request,fixtureEnv,async(_url,options)=>{
  const token=options.headers.Authorization;
  if(token!=="Bearer a.b.c"&&token!=="Bearer b.b.c")return new Response(null,{status:401});
  return Response.json({id:token==="Bearer a.b.c"?owner:other,role:"authenticated",is_anonymous:false});
 });
}};
