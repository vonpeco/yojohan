import test from "node:test";
import assert from "node:assert/strict";
import {handleVisitors,purgeExpired} from "../analytics/visitors/worker.mjs";
const subject="11111111-1111-4111-8111-111111111111",destination="d7b493dc-29c9-4c89-a973-5c17f68f73aa",now=new Date("2026-12-16T03:00:00Z");
const calls=[];
const db={prepare(sql){return {bind(...args){calls.push({sql,args});return this;},async run(){return {success:true};},async all(){return {results:[]};},async first(){return sql.includes("COUNT(*)")?{occupied:1}:{requests:3};}};},async batch(){} };
const session=async request=>{
 assert.equal(request.url,"https://yojohan-account.madcapsoru.workers.dev/api/session");
 assert.equal(request.method,"GET");
 assert.equal(request.headers.get("Origin"),"https://yojohan.net");
 assert.equal(request.headers.get("Authorization"),"Bearer a.b.c");
 return Response.json({userId:subject,destination});
};
const env={VISITORS_ENABLED:"false",VISITORS_READ_ENABLED:"true",VISITORS_DB:db,VISITORS_OWNER_ID:subject,VISITORS_ACCOUNT_SERVICE:{fetch:session}};
const dashboard=(token="a.b.c",query="",origin="https://yojohan.net")=>new Request("https://example.workers.dev/api/visitors"+query,{headers:{Origin:origin,Authorization:"Bearer "+token}});
test("disabled or unauthorized reads fail closed before touching storage",async()=>{
 const start=calls.length;
 assert.equal((await handleVisitors(dashboard(),{}, {now})).status,503);
 assert.equal((await handleVisitors(dashboard(),{...env,VISITORS_READ_ENABLED:"false"},{now})).status,503);
 assert.equal((await handleVisitors(dashboard(),{...env,VISITORS_ACCOUNT_SERVICE:undefined},{now})).status,503);
 assert.equal((await handleVisitors(dashboard("bad"),env,{now})).status,403);
 for(const data of [{userId:"22222222-2222-4222-8222-222222222222",destination},{userId:subject,destination:"wrong"},{userId:subject}]){
  assert.equal((await handleVisitors(dashboard(),{...env,VISITORS_ACCOUNT_SERVICE:{fetch:async()=>Response.json(data)}},{now})).status,403);
 }
 assert.equal((await handleVisitors(dashboard(),{...env,VISITORS_ACCOUNT_SERVICE:{fetch:async()=>{throw Error("unavailable");}}},{now})).status,403);
 assert.equal((await handleVisitors(dashboard("a.b.c","","https://evil.invalid"),env,{now})).status,403);
 assert.equal(calls.length,start);
});
test("verified owner reads aggregates while ingestion is off, no address or slot identifiers",async()=>{
 const result=await handleVisitors(dashboard(),env,{now});
 assert.equal(result.status,200);
 assert.match(result.headers.get("Cache-Control"),/no-store/);
 assert.equal(result.headers.get("Access-Control-Allow-Origin"),"https://yojohan.net");
 const data=await result.json();assert.equal(data.mode,"aggregate");assert.equal(data.uniqueConnections,1);assert.equal(data.repeatRequests,2);assert.deepEqual(data.recent,[]);
 const revealed=await handleVisitors(dashboard("a.b.c","?reveal=1"),env,{now});assert.deepEqual(await revealed.json(),data);
});
test("ingestion remains off independently of dashboard access; unsigned requests fail closed; purge still works",async()=>{
 const req=()=>new Request("https://example.workers.dev/internal/aggregate-local",{method:"POST",headers:{Authorization:"Bearer invalid","Content-Type":"application/json"},body:JSON.stringify({page:"feed",ip:"192.0.2.15",country:"AR",source:null,device:"desktop"})});
 assert.equal((await handleVisitors(req(),env,{now})).status,503);
 assert.equal((await handleVisitors(req(),{...env,VISITORS_ENABLED:"true",VISITORS_READ_ENABLED:"false"},{now})).status,503);
 assert.equal((await handleVisitors(req(),{...env,VISITORS_ENABLED:"true"},{now})).status,403);
 assert.equal((await handleVisitors(new Request("https://example.workers.dev/internal/connection-check"),{}, {now})).status,403);
 assert.equal((await handleVisitors(new Request("https://example.workers.dev/internal/visit",{method:"POST"}),{...env,VISITORS_ENABLED:"true"},{now})).status,410);
 await purgeExpired(env,now);
 assert.match(calls.at(-1).sql,/DELETE FROM visitor_requests WHERE expires_at <=/);
});
