import test from "node:test";
import assert from "node:assert/strict";
import original from "../cloudflare/worker-production.js";
import candidate from "../cloudflare/worker-production-backup-candidate.js";
import {deriveWorkspaceAuthKey,signWorkspaceUpdate} from "../src/cloudSync.js";
const base="https://vonpeco-challenges-sync.madcapsoru.workers.dev",origin="https://vonpeco.github.io",id="a".repeat(32),slug="fixture-profile";
test("candidate preserves existing route dispatch and defaults to disabled",async()=>{
 for(const path of ["/api/workspace?id="+id,"/api/publication?slug="+slug,"/api/unknown"]){
  for(const method of ["GET","OPTIONS"]){
   const req=()=>new Request(base+path,{method,headers:{Origin:origin}});
   const a=await original.fetch(req(),{}),b=await candidate.fetch(req(),{});
   assert.equal(a.status,b.status);assert.equal(await a.text(),await b.text());assert.deepEqual([...a.headers],[...b.headers]);
  }
 }
 const req=new Request(base+"/api/backup/interactions",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:"{}"});
 assert.equal((await candidate.fetch(req,{AWC_DB:{prepare(){assert.fail("Disabled route touched database");}}})).status,503);
});
test("standalone candidate exports five sources only after valid ownership proof",async()=>{
 const authKey=await deriveWorkspaceAuthKey("b".repeat(64));
 const updatedAt=new Date().toISOString(),auth=await signWorkspaceUpdate(authKey,0,{updatedAt,iv:"backup:interactions:"+id,ciphertext:JSON.stringify({slug,action:"read"})});
 let batches=0;
 const db={prepare(sql){assert.match(sql,/^SELECT /);return {bind(...args){return {sql,args,async first(){return args[0]===id&&args[1]===slug?{auth_key:authKey}:null;}};}};},async batch(stmts){batches++;assert.equal(stmts.length,11);return stmts.map((s,i)=>({success:true,results:i===0?[{slug}]:i%2===1?[{count:0}]:[]}));}};
 const env={AWC_DB:db,LEGACY_BACKUP_READ_ENABLED:"true"};
 const call=(body,site=origin)=>candidate.fetch(new Request(base+"/api/backup/interactions",{method:"POST",headers:{Origin:site,"Content-Type":"application/json"},body:JSON.stringify(body)}),env);
 const body={workspaceId:id,slug,updatedAt,auth};
 assert.equal((await call({...body,auth:"0".repeat(64)})).status,403);
 assert.equal((await call(body,"https://other.invalid")).status,403);
 assert.equal(batches,0);
 const r=await call(body);assert.equal(r.status,200);assert.equal(r.headers.get("Cache-Control"),"no-store");assert.equal(Object.keys((await r.json()).snapshot).length,5);assert.equal(batches,1);
});
