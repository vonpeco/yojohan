import test from "node:test";
import assert from "node:assert/strict";
import {requiredSources,describeArtifact,unavailableSource,buildManifest,verifyArtifacts} from "../account-sync/staging/backup-manifest.mjs";
const fixture=source=>new TextEncoder().encode("opaque synthetic fixture:"+source);
test("all required sources are explicitly captured and every artifact is verified",async()=>{
 const artifacts=new Map(requiredSources.map(s=>[s,fixture(s)]));
 const entries=await Promise.all([...artifacts].map(([s,b])=>describeArtifact(s,b,0)));
 const a=await buildManifest(entries),b=await buildManifest([...entries].reverse());
 assert.equal(a.sha256,b.sha256);
 assert.deepEqual(await verifyArtifacts(a,artifacts),{artifactsVerified:true,missing:[],invalid:[],unexpected:[]});
 artifacts.set("feedComments",fixture("different"));
 const result=await verifyArtifacts(a,artifacts);
 assert.equal(result.artifactsVerified,false);assert.deepEqual(result.invalid,["feedComments"]);
});
test("omission is never interpreted as an empty successful export",async()=>{
 const item=await describeArtifact("workspaceLocal",fixture("workspaceLocal"),0);
 const m=await buildManifest([item,unavailableSource("mediaArchive")]);
 assert.equal(m.missing.length,requiredSources.length-1);
 const result=await verifyArtifacts(m,new Map([["workspaceLocal",fixture("workspaceLocal")]]));
 assert.equal(result.artifactsVerified,false);
 assert.ok(result.missing.includes("mediaArchive"));
 await assert.rejects(buildManifest([item,item]),/Duplicate/);
 await assert.rejects(describeArtifact("syncCode",fixture("secret"),1),/Unknown/);
 await assert.rejects(describeArtifact("workspaceCloud",new Uint8Array(),0),/Invalid/);
});
test("manifest edits, missing artifacts and undeclared artifacts are detected",async()=>{
 const entry=await describeArtifact("workspaceCloud",fixture("workspaceCloud"),1);
 const m=await buildManifest([entry]);
 await assert.rejects(verifyArtifacts({...m,sources:m.sources.map(x=>x.source==="workspaceCloud"?{...x,recordCount:2}:x)},new Map()),/integrity/);
 await assert.rejects(verifyArtifacts({...m,missing:[]},new Map()),/integrity/);
 const result=await verifyArtifacts(m,new Map([["extra",fixture("extra")]]));
 assert.deepEqual(result.invalid,["workspaceCloud"]);assert.deepEqual(result.unexpected,["extra"]);
});
