import test from "node:test";
import assert from "node:assert/strict";
import {localSourceReaders} from "../account-sync/staging/local-backup-readers.mjs";
import {captureSources} from "../account-sync/staging/backup-archive.mjs";
const id="a".repeat(32),secret="b".repeat(64),key="awc2027-vonpeco-workspace-v1";
const base={categories:[],missions:[],challenges:[{id:"challenge"}],feedPosts:[{id:"post"}],syncCode:id+"."+secret,cloudVersion:2,lastSyncedSnapshot:"old"};
const parse=x=>JSON.parse(new TextDecoder().decode(x.bytes));
test("local readers preserve known namespaces and strip sync credentials without writing",async()=>{
 const data=new Map([[key,JSON.stringify(base)],["yojohan:stacks:local:v1:"+id,JSON.stringify({selections:{one:{id:"one"}},baseline:{},version:1})],["yojohan:stacks:local:v1:"+("c".repeat(32)),JSON.stringify([{id:"unrelated"}])],["yojohan:seasonal-planner:v1:private:"+id,JSON.stringify({selections:{},baseline:{},version:0})]]);
 const readers=localSourceReaders({storage:{getItem:k=>data.get(k)??null},workspaceId:id,readCheckpoints:async()=>[{id:1,savedAt:"2026-12-07",reason:"test",backup:base}]});
 const w=await readers.get("workspaceLocal")();assert.equal(w.recordCount,2);assert.equal(parse(w).syncCode,undefined);assert.ok(!JSON.stringify(parse(w)).includes(secret));
 const s=parse(await readers.get("stacksLocal")());assert.equal(s.snapshots.length,1);assert.equal(s.snapshots[0].scope,"workspace");
 const r=parse(await readers.get("localRecovery")());assert.equal(r.checkpoints[0].backup.syncCode,undefined);
 const captured=await captureSources(readers);assert.equal(captured.artifacts.size,5);assert.ok(captured.manifest.missing.includes("workspaceCloud"));
});
test("missing, mismatched, malformed and unfamiliar sources fail closed",async()=>{
 let raw=JSON.stringify({...base,syncCode:"c".repeat(32)+"."+secret});
 const r=localSourceReaders({storage:{getItem:k=>k===key?raw:null},workspaceId:id});
 await assert.rejects(r.get("workspaceLocal")(),/ownership/);
 raw=JSON.stringify({...base,newCollection:[]});await assert.rejects(r.get("workspaceLocal")(),/Unrecognized/);
 raw=JSON.stringify({...base,feedPosts:[{accessToken:"bad"}]});await assert.rejects(r.get("workspaceLocal")(),/credential/);
 await assert.rejects(r.get("stacksLocal")(),/No local snapshot/);
 await assert.rejects(r.get("localRecovery")(),/unavailable/);
});
