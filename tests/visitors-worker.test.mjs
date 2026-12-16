import test from "node:test";
import assert from "node:assert/strict";
import {handleVisitors,purgeExpired} from "../analytics/visitors/worker.mjs";
const subject="11111111-1111-4111-8111-111111111111",secret="a".repeat(40),now=new Date("2026-12-16T03:00:00Z");
const calls=[];
const db={prepare(sql){return {bind(...args){calls.push({sql,args});return this;},async run(){return {success:true};},async all(){return {results:sql.includes("SELECT id")?[{id:5,ip:"192.0.2.15"}]:[]};},async first(){return {addresses:1};}};}};
const env={VISITORS_ENABLED:"true",VISITORS_DB:db,VISITORS_OWNER_ID:subject,VISITORS_INGEST_SECRET:secret};
const owner=async()=>Response.json({userId:subject});
const dashboard=(token="a.b.c",query="")=>new Request("https://example.workers.dev/api/visitors"+query,{headers:{Origin:"https://yojohan.net",Authorization:"Bearer "+token}});
test("disabled and unauthorized reads fail closed",async()=>{
 assert.equal((await handleVisitors(dashboard(),{}, {fetcher:owner,now})).status,503);
 assert.equal((await handleVisitors(dashboard("bad"),env,{fetcher:owner,now})).status,403);
 assert.equal((await handleVisitors(dashboard(),env,{fetcher:async()=>Response.json({userId:"different"}),now})).status,403);
 assert.equal((await handleVisitors(new Request("https://example.workers.dev/api/visitors"),env,{fetcher:owner,now})).status,403);
});
test("owner reads masked IP by default, reveal is explicit and response is private",async()=>{
 const result=await handleVisitors(dashboard(),env,{fetcher:owner,now});
 assert.equal(result.status,200);
 assert.match(result.headers.get("Cache-Control"),/no-store/);
 assert.equal((await result.json()).recent[0].ip,"192.0.2.x");
 const revealed=await handleVisitors(dashboard("a.b.c","?reveal=1"),env,{fetcher:owner,now});
 assert.equal((await revealed.json()).recent[0].ip,"192.0.2.15");
});
test("ingest requires server secret and computes expiry on receipt",async()=>{
 const req=(key)=>new Request("https://example.workers.dev/internal/visit",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({page:"feed",ip:"192.0.2.15",country:"AR",source:null,device:"desktop",expiresAt:"2099-01-01"})});
 assert.equal((await handleVisitors(req("bad"),env,{now})).status,403);
 assert.equal((await handleVisitors(req(secret),env,{now})).status,204);
 assert.equal(calls.at(-1).args[1],"2027-01-15T03:00:00.000Z");
 await purgeExpired(env,now);
 assert.match(calls.at(-1).sql,/DELETE FROM visitor_requests WHERE expires_at <=/);
});
