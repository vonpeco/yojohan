import test from "node:test";
import assert from "node:assert/strict";
import {createSyncCode,parseSyncCode,decryptWorkspace} from "../src/cloudSync.js";
import {stacksCredentials,mergeStacks,syncStacks} from "../src/stacksSync.js";
test("Stacks never uses the main workspace id or key",async()=>{
 const code=createSyncCode(),main=parseSyncCode(code),a=await stacksCredentials(code);
 assert.notEqual(a.id,main.id);assert.notEqual(a.secret,main.secret);assert.deepEqual(a,await stacksCredentials(code));
});
test("merge disjoint changes and deletions, reject concurrent edits",()=>{
 assert.deepEqual(mergeStacks({a:"planning"},{b:"considering"},{a:"planning",c:"skipping"}),{selections:{b:"considering",c:"skipping"},conflicts:[]});
 assert.deepEqual(mergeStacks({a:"planning"},{a:"considering"},{a:"skipping"}).conflicts,["a"]);
 assert.deepEqual(mergeStacks({a:"planning"},{a:"considering",b:"planning"},{a:"skipping",c:"planning"},"remote").selections,{a:"skipping",b:"planning",c:"planning"});
});
test("two devices read encrypted Stacks without touching MAL or main workspace",async()=>{
 const code=createSyncCode(),credentials=await stacksCredentials(code);
 let record=null;const requests=[];
 const request=async(url,opts)=>{requests.push(url);assert.equal(new URL(url).searchParams.get("id"),credentials.id);
 if(opts.method==="GET")return Response.json({version:record?.version??0,record});
 const body=JSON.parse(opts.body);assert.equal(body.baseVersion,record?.version??0);assert.ok(body.auth||body.authKey);assert.equal("selections" in body,false);
 record={version:body.baseVersion+1,iv:body.iv,ciphertext:body.ciphertext,updatedAt:body.updatedAt};
 return Response.json({version:record.version});};
 const args={api:"https://sync.example",code,decode:x=>x,request};
 const one=await syncStacks({...args,local:{selections:{a:"considering"},baseline:{},version:0}});
 assert.equal(one.version,1);assert.deepEqual((await decryptWorkspace(record,credentials.secret)).selections,{a:"considering"});
 const two=await syncStacks({...args,local:{selections:{b:"planning"},baseline:{},version:0}});
 assert.deepEqual(two.selections,{a:"considering",b:"planning"});assert.equal(two.version,2);
 const three=await syncStacks({...args,local:{selections:{},baseline:{a:"considering"},version:1}});
 assert.deepEqual(three.selections,{b:"planning"});assert.ok(requests.every(url=>url.includes("/api/workspace")));
});
test("missing remote or version conflict never overwrites local",async()=>{
 const code=createSyncCode();await assert.rejects(()=>syncStacks({api:"https://sync.example",code,decode:x=>x,local:{selections:{a:1},baseline:{a:1},version:1},request:async()=>Response.json({version:0,record:null})}),/older/);
});

import {plannerCredentials} from "../src/plannerSync.js";
test("Stacks and Seasonal Planner use different workspace IDs and keys",async()=>{const code=createSyncCode(),a=await stacksCredentials(code),b=await plannerCredentials(code);assert.notEqual(a.id,b.id);assert.notEqual(a.secret,b.secret)});
