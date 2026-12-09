import test from "node:test";
import assert from "node:assert/strict";
import {requiredSources,describeArtifact,buildManifest} from "../account-sync/staging/backup-manifest.mjs";
import {inventoryFeedMedia,archiveHostedMedia} from "../account-sync/staging/media-backup.mjs";
import {auditArchivedSources} from "../account-sync/staging/migration-archive-audit.mjs";
const enc=new TextEncoder(),workspaceId="a".repeat(32);
const ref={kind:"cloudinary",mediaId:"feed/"+workspaceId+"/00000000-0000-4000-8000-000000000001",format:"png"};
const extra={...ref,mediaId:"feed/"+workspaceId+"/00000000-0000-4000-8000-000000000002"};
const image=Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=","base64"));
async function fixture(change){
 const workspace={categories:[],missions:[],challenges:[],feedPosts:[{id:"p",media:ref,gallery:["https://example.test/image.png"]}]};
 const data={workspaceLocal:workspace,workspaceCloud:{version:1,payload:workspace},publications:[],localRecovery:{checkpoints:[{id:1,savedAt:"2026-12-08",reason:"manual",backup:workspace}],recovery:null}};
 data.mediaReferences=inventoryFeedMedia({workspaceId,local:data.workspaceLocal,remote:data.workspaceCloud,publications:data.publications,recovery:data.localRecovery});
 const archived=await archiveHostedMedia({workspaceId,inventory:data.mediaReferences,providerInventory:{complete:true,assets:[ref,extra]},readImage:async()=>image});
 data.mediaArchive=JSON.parse(new TextDecoder().decode(archived.bytes));
 if(change)change(data);
 const artifacts=new Map(requiredSources.map(s=>[s,enc.encode(JSON.stringify(data[s]??[]))]));
 const counts={localRecovery:1,mediaReferences:2,mediaArchive:2};
 const manifest=await buildManifest(await Promise.all(requiredSources.map(s=>describeArtifact(s,artifacts.get(s),counts[s]??0))));
 return {manifest,artifacts,workspaceId};
}
test("archived media and recovery audit preserves referenced and unreferenced images",async()=>{
 const report=await auditArchivedSources(await fixture());
 assert.equal(report.hostedReferences,1);assert.equal(report.externalLinks,1);
 assert.equal(report.archivedImages,2);assert.equal(report.unreferencedImages,1);
 assert.equal(report.historicalCheckpoints,1);assert.equal(report.imageBytes,image.length*2);
 assert.equal(report.readyForCutover,false);assert.equal(report.providerCompletenessIndependentlyVerified,false);
});
test("audit rejects internally inconsistent artifacts even with rebuilt outer manifest",async()=>{
 await assert.rejects(auditArchivedSources(await fixture(d=>{d.mediaReferences.hosted[0].references.pop();})),/inventory mismatch/);
 await assert.rejects(auditArchivedSources(await fixture(d=>{d.mediaArchive.images[0].sha256="0".repeat(64);})),/integrity/);
 await assert.rejects(auditArchivedSources(await fixture(d=>{d.mediaArchive.images[0].mediaId="feed/"+"b".repeat(32)+"/00000000-0000-4000-8000-000000000001";})),/Invalid archived image/);
 await assert.rejects(auditArchivedSources(await fixture(d=>{d.localRecovery.checkpoints=[];})),/checkpoint count/);
});
