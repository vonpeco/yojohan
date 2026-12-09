import test from "node:test";
import assert from "node:assert/strict";
import {captureSources} from "../account-sync/staging/backup-archive.mjs";
import {requiredSources} from "../account-sync/staging/backup-manifest.mjs";
import {sealScopedBackup} from "../account-sync/staging/scoped-backup.mjs";
import {rehearseScopedMigration} from "../account-sync/staging/migration-rehearsal.mjs";
import {createAccountKey,encryptRecord,decryptRecord} from "../account-sync/staging/record-crypto.mjs";
import {prepareDestinationImport,runDestinationImport} from "../account-sync/destination/scoped-import.mjs";
const owner="00000000-0000-4000-8000-000000000001",enc=new TextEncoder();
async function fixture({conflict=false}={}){
 const empty={categories:[],missions:[],challenges:[]};
 const dates=Object.fromEntries(Array.from({length:1010},(_,i)=>[String(i+1),"2026-12-08"]));
 const planner=Object.fromEntries(Array.from({length:24},(_,i)=>["2027-winter-"+(i+1),{choice:"watch"}]));
 const data={workspaceLocal:{...empty,dateOverrides:dates,challenges:[{id:"challenge",title:"fixture"}]},workspaceCloud:{version:3,payload:{...empty,dateOverrides:dates,challenges:[{id:"challenge",title:conflict?"changed":"fixture"}]}},stacksLocal:{snapshots:[{scope:"workspace",value:[{id:"one"}]}]},stacksCloud:{version:1,payload:{selections:{one:{id:"one"},two:{id:"two"}}}},plannerLocal:{snapshots:[{scope:"workspace",value:{selections:planner,baseline:{},version:0}}]},plannerCloud:{version:0,record:null,state:"confirmed-absent"},browserPreferences:{difficulty:null,layout:null}};
 const captured=await captureSources(new Map(requiredSources.filter(s=>s!=="mediaArchive").map(s=>[s,async()=>({complete:true,recordCount:0,bytes:enc.encode(JSON.stringify(data[s]??[]))})])));
 const plan=await rehearseScopedMigration(captured),sealed=await sealScopedBackup(captured);
 const {key}=await createAccountKey(owner);
 return {...sealed,reviewedPlanSha256:plan.planSha256,owner,key,confirmed:true,expectedCount:plan.records.length,total:plan.records.length};
}
function destination(key,{failAt=Infinity}={}){
 const rows=new Map();let calls=0,active=0,maxActive=0;
 const client={async save(collection,id,revision,payload){
  const call=++calls;active++;maxActive=Math.max(maxActive,active);
  try{
   assert.equal(revision,0);if(call===failAt)throw Error("Interrupted");
   const k=JSON.stringify([collection,id]);if(rows.has(k))return {ok:false,conflict:true};
   const envelope=await encryptRecord(key,owner,collection,id,payload);
   rows.set(k,{collection,id,revision:1,sequence:rows.size+1,deletedAt:null,envelope});
   return {ok:true,revision:1};
  }finally{active--;}
 },async changes({after,limit}){
  const page=[...rows.values()].filter(r=>r.sequence>after).slice(0,limit);
  return {changes:await Promise.all(page.map(async({envelope,...r})=>({...r,payload:await decryptRecord(key,owner,r.collection,r.id,envelope)}))),cursor:page.at(-1)?.sequence??after,hasMore:rows.size>(page.at(-1)?.sequence??after)};
 }};
 return {client,rows,calls:()=>calls,maxActive:()=>maxActive};
}
test("large scoped import creates records in bounded groups, verifies encrypted readback, and retries idempotently",async()=>{
 const input=await fixture(),dest=destination(input.key),progress=[];
 const r=await runDestinationImport({...input,client:dest.client,onProgress:p=>progress.push(p.created)});
 assert.equal(r.verifiedRecords,input.total);assert.ok(input.total>=1037);assert.equal(r.created,input.total);assert.equal(dest.maxActive(),8);
 assert.equal(progress.at(-1),input.total);assert.equal(r.readyForCutover,false);
 assert.ok([...dest.rows.values()].every(r=>!Object.hasOwn(r,"payload")));
 const again=await runDestinationImport({...input,client:dest.client});
 assert.equal(again.created,0);assert.equal(again.reused,input.total);assert.equal(dest.calls(),input.total);
});
test("interrupted import resumes only matching untouched records and refuses unexpected records",async()=>{
 const input=await fixture(),dest=destination(input.key,{failAt:4});
 await assert.rejects(runDestinationImport({...input,client:dest.client}),/Import interrupted/);
 assert.equal(dest.rows.size,7);
 const result=await runDestinationImport({...input,client:dest.client});
 assert.equal(result.reused,7);assert.equal(result.verifiedRecords,input.total);
 const row=dest.rows.values().next().value;row.revision=2;
 await assert.rejects(runDestinationImport({...input,client:dest.client}),/Invalid destination revision/);
});
test("unreviewed, conflicting, wrong key, and unconfirmed imports never write",async()=>{
 const input=await fixture(),dest=destination(input.key);
 await assert.rejects(runDestinationImport({...input,client:dest.client,confirmed:false}),/Explicit/);
 await assert.rejects(runDestinationImport({...input,client:dest.client,reviewedPlanSha256:"0".repeat(64)}),/Review/);
 await assert.rejects(runDestinationImport({...input,client:dest.client,recoveryCode:"0".repeat(64)}));
 assert.equal(dest.calls(),0);
 await assert.rejects(prepareDestinationImport(await fixture({conflict:true})),/Unresolved/);
});

test("a changed reviewed record count blocks all writes",async()=>{const input=await fixture(),dest=destination(input.key);await assert.rejects(runDestinationImport({...input,client:dest.client,expectedCount:input.total-1}),/count changed/);assert.equal(dest.calls(),0);});
