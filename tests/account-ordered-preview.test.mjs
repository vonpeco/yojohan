import test from "node:test";
import assert from "node:assert/strict";
import {buildOrderedPreview} from "../account-sync/destination/ordered-preview.mjs";
function fixture(localIds=["b","a"],cloudIds=["b","a"]){
 const imported=[{collection:"challenges",id:"a",payload:{id:"a",title:"A"}},{collection:"challenges",id:"b",payload:{id:"b",title:"B"}},{collection:"stacks",id:"s",payload:{value:{id:"s",title:"Stack",items:[3,1]}}},{collection:"dateOverrides",id:"123",payload:{value:"2026-12-09"}}];
 const plan={conflicts:0,records:imported.map(r=>({collection:r.collection,recordId:r.id,variants:[{payload:r.payload}]}))};
 const lookup=id=>imported.find(r=>r.collection==="challenges"&&r.id===id).payload;
 const enc=new TextEncoder(),artifacts=new Map(Object.entries({workspaceLocal:{challenges:localIds.map(lookup)},workspaceCloud:{payload:{challenges:cloudIds.map(lookup)}},stacksLocal:{snapshots:[{scope:"workspace",value:[{id:"s"}]}]},stacksCloud:{payload:{selections:{s:{id:"s"}}}}}).map(([k,v])=>[k,enc.encode(JSON.stringify(v))]));
 return {imported,plan,artifacts};
}
test("preserves legacy order instead of destination sort order",()=>{const result=buildOrderedPreview(fixture());assert.deepEqual(result.workspace.challenges.map(x=>x.id),["b","a"]);assert.deepEqual(result.stacks[0].items,[3,1]);assert.equal(result.workspace.dateOverrides["123"],"2026-12-09");assert.equal(result.localOrderComplete,true);assert.equal(result.cloudOrderMatches,true);assert.equal(result.readyForCutover,false);});
test("reports different local and cloud order explicitly",()=>{const result=buildOrderedPreview(fixture(["b","a"],["a","b"]));assert.equal(result.localOrderComplete,true);assert.equal(result.cloudOrderMatches,false);});
test("does not invent an order for records missing locally",()=>{const result=buildOrderedPreview(fixture(["a"]));assert.equal(result.localOrderComplete,false);assert.deepEqual(result.workspace.challenges,[]);});
test("blocks preview if payload comparison differs",()=>{const input=fixture();input.imported[0]={...input.imported[0],payload:{id:"a",title:"Changed"}};assert.throws(()=>buildOrderedPreview(input),/differ/);});

test("reconciles missing local activity and stacks without dropping verified records",()=>{
 const input=fixture(["b","a"],["a","b"]);
 const extra=[
  {collection:"activityLog",id:"older",payload:{id:"older",at:"2026-12-01T00:00:00Z"}},
  {collection:"activityLog",id:"newer",payload:{id:"newer",at:"2026-12-08T00:00:00Z"}},
  {collection:"stacks",id:"t",payload:{value:{id:"t",title:"Cloud",items:[5,2]}}},
  {collection:"stacks",id:"u",payload:{value:{id:"u",title:"Unscoped",items:[7,4]}}}
 ];
 input.imported.push(...extra);
 input.plan.records.push(...extra.map(r=>({collection:r.collection,recordId:r.id,variants:[{payload:r.payload}]})));
 const enc=new TextEncoder(),dec=new TextDecoder();
 function edit(key,fn){const obj=JSON.parse(dec.decode(input.artifacts.get(key)));fn(obj);input.artifacts.set(key,enc.encode(JSON.stringify(obj)));}
 edit("workspaceLocal",x=>{x.activityLog=[extra[0].payload];});
 edit("workspaceCloud",x=>{x.payload.activityLog=[extra[1].payload];});
 edit("stacksLocal",x=>{x.snapshots.push({scope:"unscoped",value:[extra[3].payload.value]});});
 edit("stacksCloud",x=>{x.payload.selections.t=extra[2].payload.value;});
 const result=buildOrderedPreview(input);
 assert.equal(result.localOrderComplete,false);
 assert.equal(result.resolvedOrderComplete,true);
 assert.equal(result.cloudOrderMatches,false);
 assert.deepEqual(result.workspace.challenges.map(x=>x.id),["b","a"]);
 assert.deepEqual(result.workspace.activityLog.map(x=>x.id),["newer","older"]);
 assert.deepEqual(result.stacks.map(x=>x.id),["s","t","u"]);
 assert.deepEqual(result.stacks[1].items,[5,2]);
 assert.equal(result.readyForCutover,false);
});
test("keeps unresolved records blocked when no verified source provides their order",()=>{
 const input=fixture();
 const row={collection:"stacks",id:"missing",payload:{value:{id:"missing",items:[]}}};
 input.imported.push(row);
 input.plan.records.push({collection:row.collection,recordId:row.id,variants:[{payload:row.payload}]});
 const result=buildOrderedPreview(input);
 assert.equal(result.resolvedOrderComplete,false);
 assert.deepEqual(result.stacks,[]);
});
