import test from "node:test";
import assert from "node:assert/strict";
import {verifyAccount,handleRequest} from "../account-sync/staging/auth-worker.mjs";
const alice="12345678-1234-4321-8765-123456789abc";
const bob="98765432-1234-4321-8765-123456789abc";
const env={ACCOUNT_ENV:"staging",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_STAGING_ORIGIN:"https://yojohan-auth-test.pages.dev",SUPABASE_URL:"https://exampleproject.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_ALLOWED_SUBJECTS:alice};
const req=(options={})=>new Request("https://auth-staging.example/api/session",{headers:{Authorization:"Bearer aaa.bbb.ccc",Origin:env.ACCOUNT_STAGING_ORIGIN},...options});
const user=(id=alice,extra={})=>new Response(JSON.stringify({id,role:"authenticated",...extra}),{status:200});
test("verified allowlisted session uses the configured auth server",async()=>{
  const response=await handleRequest(req(),env,async(url,options)=>{
    assert.equal(url,env.SUPABASE_URL+"/auth/v1/user");
    assert.equal(options.headers.Authorization,"Bearer aaa.bbb.ccc");
    assert.equal(options.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);
    assert.equal(options.redirect,"manual");
    return user();
  });
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{userId:alice});
  assert.equal(response.headers.get("cache-control"),"no-store");
});
test("missing or malformed bearer and incomplete configuration fail closed",async()=>{
  const never=async()=>assert.fail("unexpected auth fetch");
  for(const value of ["","Bearer fake","Basic aaa.bbb.ccc"]){
    assert.equal((await verifyAccount(req({headers:{Authorization:value}}),env,never)).status,401);
  }
  assert.equal((await verifyAccount(req(),{...env,ACCOUNT_ALLOWED_SUBJECTS:""},never)).status,503);
  assert.equal((await verifyAccount(req(),{...env,SUPABASE_URL:"https://evil.example"},never)).status,503);
});
test("expired, unapproved and anonymous sessions are rejected",async()=>{
  assert.equal((await verifyAccount(req(),env,async()=>new Response(null,{status:401}))).status,401);
  assert.equal((await verifyAccount(req(),env,async()=>user(bob))).status,403);
  assert.equal((await verifyAccount(req(),env,async()=>user(alice,{is_anonymous:true}))).status,401);
  assert.equal((await verifyAccount(req(),env,async()=>user(alice,{role:"anon"}))).status,401);
});
test("auth outage and invalid responses fail closed",async()=>{
  assert.equal((await verifyAccount(req(),env,async()=>{throw Error("offline");})).status,503);
  assert.equal((await verifyAccount(req(),env,async()=>new Response("bad json"))).status,503);
  assert.equal((await verifyAccount(req(),env,async()=>new Response(null,{status:429}))).status,503);
});
test("staging gate rejects production, other origins and writes",async()=>{
  const never=async()=>assert.fail("unexpected auth fetch");
  assert.equal((await handleRequest(req(),{...env,ACCOUNT_ENV:"production"},never)).status,503);
  assert.equal((await handleRequest(req(),{...env,ACCOUNT_AUTH_ENABLED:"false"},never)).status,503);
  assert.equal((await handleRequest(req({headers:{Origin:"https://yojohan.net"}}),env,never)).status,403);
  assert.equal((await handleRequest(req({method:"POST"}),env,never)).status,405);
  const preflight=await handleRequest(req({method:"OPTIONS"}),env,never);
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get("access-control-allow-origin"),env.ACCOUNT_STAGING_ORIGIN);
});

test("Vercel staging origin works but other Vercel and production origins fail",async()=>{
  const origin="https://yojohan-auth-staging.vercel.app";
  const cfg={...env,ACCOUNT_STAGING_ORIGIN:origin};
  const r=req({headers:{Authorization:"Bearer aaa.bbb.ccc",Origin:origin}});
  assert.equal((await handleRequest(r,cfg,async()=>user())).status,200);
  for(const other of ["https://other.vercel.app","https://vonpeco.github.io","https://yojohan.net"]){
    assert.equal((await handleRequest(r,{...cfg,ACCOUNT_STAGING_ORIGIN:other},async()=>assert.fail("unexpected auth fetch"))).status,403);
  }
});
test("staging adapter exports a GET handler",async()=>{
  const adapter=await import("../account-sync/staging/login/api/session.js");
  assert.equal(typeof adapter.GET,"function");
});

test("auth never follows upstream redirects, even with older Worker runtime",async()=>{
 for(const status of [301,302,303,307,308]){
  let calls=0;
  const result=await verifyAccount(req(),env,async(_url,options)=>{
   calls++;assert.equal(options.redirect,"manual");
   return new Response(null,{status,headers:{Location:"https://other.example"}});
  });
  assert.equal(result.status,503);assert.equal(calls,1);
 }
});
