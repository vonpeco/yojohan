import test from "node:test";
import assert from "node:assert/strict";
import {inspectLegacySources} from "../account-sync/staging/legacy-preflight.mjs";
import {requiredSources} from "../account-sync/staging/backup-manifest.mjs";
const enc=new TextEncoder();
test("preflight reports stable, missing and changing sources without exposing data",async()=>{
 let pass=0;
 const report=await inspectLegacySources(()=>{
  pass++;
  return new Map(requiredSources.filter(s=>s!=="mediaArchive").map(source=>[source,async()=>({complete:true,recordCount:1,bytes:enc.encode(JSON.stringify({text:source==="workspaceCloud"?"revision "+pass:"private fixture"}))})]));
 });
 assert.equal(pass,2);
 assert.equal(report.stableSources,14);
 assert.deepEqual(report.unavailableSources,["mediaArchive"]);
 assert.deepEqual(report.changedSources,["workspaceCloud"]);
 assert.equal(report.readyForCutover,false);
 assert.equal(report.atomicSnapshotVerified,false);
 assert.ok(!JSON.stringify(report).includes("private fixture"));
});
test("even sixteen stable sources are not a completed migration",async()=>{
 const report=await inspectLegacySources(()=>new Map(requiredSources.map(s=>[s,async()=>({complete:true,recordCount:0,bytes:enc.encode("[]")})])));
 assert.equal(report.stableSources,16);
 assert.equal(report.readyForCutover,false);
});
