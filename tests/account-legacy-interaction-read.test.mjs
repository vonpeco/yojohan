import test from "node:test";
import assert from "node:assert/strict";
import {handleLegacyInteractionRead} from "../account-sync/staging/legacy-interaction-read.mjs";
import {deriveWorkspaceAuthKey,signWorkspaceUpdate} from "../src/cloudSync.js";
const id="a".repeat(32),slug="fixture-profile",secret="b".repeat(64),origin="https://vonpeco.github.io",url="https://vonpeco-challenges-sync.madcapsoru.workers.dev/api/backup/interactions",now=Date.parse("2026-12-08T12:00:00Z");
async function fixture(){
 const authKey=await deriveWorkspaceAuthKey(secret);
 let reads=0,batches=0;
 const db={prepare(sql){assert.match(sql,/^SELECT /);return {bind(...args){return {sql,args,async first(){reads++;return args[0]===id&&args[1]===slug?{auth_key:authKey}:null;}};}};},async batch(statements){batches++;assert.equal(statements.length,11);assert.ok(statements.every(s=>s.args[0]===id));return statements.map((s,i)=>({success:true,results:i===0?[{slug}]:i%2===1?[{count:0}]:[]}));}};
 const updatedAt=new Date(now).toISOString();
 const auth=await signWorkspaceUpdate(authKey,0,{updatedAt,iv:"backup:interactions:"+id,ciphertext:JSON.stringify({slug,action:"read"})});
 const body={workspaceId:id,slug,updatedAt,auth};
 const env={LEGACY_BACKUP_READ_ENABLED:"true",AWC_DB:db};
 const call=(b=body,{site=origin,config=env,endpoint=url,method="POST",clock=now}={})=>handleLegacyInteractionRead(new Request(endpoint,{method,headers:{Origin:site,"Content-Type":"application/json"},...(method==="POST"?{body:JSON.stringify(b)}:{})}),config,{now:clock});
 return {body,env,call,counts:()=>({reads,batches})};
}
test("owner proof permits only read-only private interaction export",async()=>{
 const {call,counts}=await fixture();
 const result=await call();assert.equal(result.status,200);assert.equal(result.headers.get("Cache-Control"),"no-store");assert.equal(result.headers.get("Access-Control-Allow-Origin"),origin);
 const body=await result.json();assert.equal(body.format,"yojohan-private-interactions");assert.equal(Object.keys(body.snapshot).length,5);assert.ok(Object.values(body.snapshot).every(s=>s.complete===true&&s.recordCount===0));assert.deepEqual(counts(),{reads:1,batches:1});
});
test("disabled, foreign, tampered, stale and wrong-route requests cannot export",async()=>{
 const {call,body,env,counts}=await fixture();
 assert.equal((await call(body,{config:{...env,LEGACY_BACKUP_READ_ENABLED:"false"}})).status,503);
 assert.equal((await call(body,{site:"https://evil.invalid"})).status,403);
 assert.equal((await call(body,{endpoint:url+"?x=1"})).status,403);
 assert.equal((await call(body,{method:"GET"})).status,405);
 assert.equal((await call(body,{clock:now+31000})).status,400);
 assert.equal((await call({...body,slug:"another-profile"})).status,403);
 assert.equal((await call({...body,auth:"0".repeat(64)})).status,403);
 assert.equal(counts().batches,0);
});
