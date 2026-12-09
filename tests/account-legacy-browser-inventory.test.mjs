import test from "node:test";
import assert from "node:assert/strict";
import {inspectOwnerBrowser,readExistingCheckpoints} from "../account-sync/staging/legacy-browser-inventory.mjs";
import {encryptWorkspace,parseSyncCode} from "../src/cloudSync.js";
const id="a".repeat(32),secret="b".repeat(64),syncCode=id+"."+secret;
const workspace={categories:[],missions:[],challenges:[{id:"fixture"}]};
test("owner browser preflight only reads approved endpoints and reports incomplete backup",async()=>{
 const record={version:1,...await encryptWorkspace(workspace,secret)};
 let calls=0;
 const report=await inspectOwnerBrowser({location:{origin:"https://vonpeco.github.io",pathname:"/yojohan/"},storage:{getItem:k=>k==="awc2027-vonpeco-workspace-v1"?JSON.stringify({...workspace,syncCode}):null},indexedDB:{databases:async()=>[]},slug:"vonpeco-challenges",request:async(u,opts)=>{
  calls++;assert.equal(u.origin,"https://vonpeco-challenges-sync.madcapsoru.workers.dev");assert.equal(opts.method,"GET");assert.equal(opts.credentials,"omit");assert.equal(opts.body,undefined);
  if(u.pathname==="/api/workspace"&&u.searchParams.get("id")===id)return Response.json({version:1,record});
  return new Response(null,{status:404});
 }});
 assert.equal(calls,8);
 assert.equal(report.sources.find(r=>r.source==="workspaceLocal").state,"stable");
 assert.equal(report.sources.find(r=>r.source==="workspaceCloud").state,"stable");
 assert.ok(report.unavailableSources.includes("localRecovery"));
 assert.ok(report.unavailableSources.includes("mediaArchive"));
 assert.equal(report.readyForCutover,false);
 assert.ok(!JSON.stringify(report).includes(secret));
});
test("wrong origin and absent checkpoint database never cause reads or creation",async()=>{
 await assert.rejects(inspectOwnerBrowser({location:{origin:"https://other.invalid",pathname:"/yojohan/"}}),/Wrong owner site/);
 await assert.rejects(readExistingCheckpoints({databases:async()=>[],open:()=>assert.fail("must not create database")}),/No verified/);
});

test("media reference preflight reuses captured workspace, publication and checkpoint snapshots",async()=>{
 const post={id:"fixture-post",media:{kind:"image",url:"https://example.invalid/image.png"}};
 const payload={...workspace,feedPosts:[post]};
 const record={version:1,...await encryptWorkspace(payload,secret)};
 let calls=0;
 const indexedDB={databases:async()=>[{name:"vonpeco-backup-history",version:1}],open(){
  const result={close(){},transaction(name,mode){
   assert.equal(name,"checkpoints");assert.equal(mode,"readonly");
   const tx={objectStore(){return {getAll(){const request={result:[]};queueMicrotask(()=>tx.oncomplete());return request;}};}};
   return tx;
  }};
  const request={result};queueMicrotask(()=>request.onsuccess());return request;
 }};
 const report=await inspectOwnerBrowser({location:{origin:"https://vonpeco.github.io",pathname:"/yojohan/"},storage:{getItem:k=>k==="awc2027-vonpeco-workspace-v1"?JSON.stringify({...payload,syncCode}):null},indexedDB,slug:"vonpeco-challenges",request:async(u,opts)=>{
  calls++;assert.equal(opts.method,"GET");
  if(u.pathname==="/api/publication")return Response.json({publication:{challenges:[],...(u.searchParams.get("slug").startsWith("stacks-")?{}:{feedPosts:[post]})},updatedAt:"2026-12-08"});
  if(u.searchParams.get("id")===id)return Response.json({version:1,record});
  return new Response(null,{status:404});
 }});
 assert.equal(calls,10);
 assert.equal(report.sources.find(r=>r.source==="mediaReferences").state,"stable");
 assert.equal(report.sources.find(r=>r.source==="mediaReferences").recordCount,1);
 assert.ok(report.unavailableSources.includes("mediaArchive"));
 assert.ok(!JSON.stringify(report).includes(post.media.url));
});
