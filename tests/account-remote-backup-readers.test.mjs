import test from "node:test";
import assert from "node:assert/strict";
import {remoteSourceReaders,readRemoteImage} from "../account-sync/staging/remote-backup-readers.mjs";
import {encryptWorkspace,parseSyncCode,deriveWorkspaceAuthKey,signWorkspaceUpdate} from "../src/cloudSync.js";
import {stacksCredentials} from "../src/stacksSync.js";
import {plannerCredentials} from "../src/plannerSync.js";
const syncCode="a".repeat(32)+"."+"b".repeat(64),api="https://fixture.invalid",slug="vonpeco-challenges";
test("remote adapters read and decrypt separate workspaces without mutation",async()=>{
 const main=parseSyncCode(syncCode),stacks=await stacksCredentials(syncCode),planner=await plannerCredentials(syncCode);
 const rows=new Map();
 for(const [credentials,payload] of [[main,{categories:[],missions:[],challenges:[{id:"c"}]}],[stacks,{format:"yojohan-interest-stacks",version:1,selections:{x:{id:"x"}}}],[planner,{format:"yojohan-seasonal-planner",version:1,selections:{}}]]){
  rows.set(credentials.id,{version:1,record:{version:1,...await encryptWorkspace(payload,credentials.secret)}});
 }
 const readers=remoteSourceReaders({api,syncCode,slug,request:async(u,opts)=>{
  assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");
  if(u.pathname==="/api/publication")return Response.json({publication:{challenges:[]},updatedAt:"2026-12-07"});
  return Response.json(rows.get(u.searchParams.get("id"))??{version:0,record:null});
 }});
 for(const [source,count] of [["workspaceCloud",1],["stacksCloud",1],["plannerCloud",0],["publications",2]])assert.equal((await readers.get(source)()).recordCount,count);
 assert.equal(readers.has("feedLikes"),false);assert.equal(readers.has("askQuestions"),false);
});
test("missing remote snapshots are not treated as empty exports",async()=>{
 const r=remoteSourceReaders({api,syncCode,slug,request:async()=>Response.json({version:0,record:null})});
 await assert.rejects(r.get("workspaceCloud")(),/Missing/);
 await assert.rejects(r.get("stacksCloud")(),/Missing/);
});
test("authenticated media read signs only the read action and rejects foreign references",async()=>{
 const owner=parseSyncCode(syncCode);
 const reference={kind:"cloudinary",format:"png",mediaId:"feed/"+owner.id+"/00000000-0000-4000-8000-000000000001"};
 const result=await readRemoteImage({api,syncCode,reference,request:async(u,opts)=>{
  assert.equal(u.pathname,"/api/media");assert.equal(opts.method,"POST");
  const {auth,updatedAt,...payload}=JSON.parse(opts.body);assert.equal(payload.action,"read");
  assert.equal(auth,await signWorkspaceUpdate(await deriveWorkspaceAuthKey(owner.secret),0,{updatedAt,iv:"media:"+owner.id,ciphertext:JSON.stringify(payload)}));
  return new Response(new Uint8Array([137,80,78,71]),{headers:{"Content-Type":"image/png"}});
 }});
 assert.deepEqual(result,new Uint8Array([137,80,78,71]));
 await assert.rejects(readRemoteImage({api,syncCode,reference:{...reference,mediaId:reference.mediaId.replace(owner.id,"c".repeat(32))},request:async()=>{throw Error("must not call");}}),/Invalid media/);
});

test("planner diagnostic distinguishes verified version zero from unknown errors",async()=>{
 const states=[];
 const absent=remoteSourceReaders({api,syncCode,slug,onPlannerState:s=>states.push(s),request:async()=>Response.json({version:0,record:null})});
 await assert.rejects(absent.get("plannerCloud")(),/Missing/);assert.deepEqual(states,["not-created"]);
 const unavailable=remoteSourceReaders({api,syncCode,slug,onPlannerState:s=>states.push(s),request:async()=>new Response(null,{status:503})});
 await assert.rejects(unavailable.get("plannerCloud")(),/unavailable/);assert.deepEqual(states,["not-created"]);
});
