import test from "node:test";
import assert from "node:assert/strict";
import {requiredSources,describeArtifact,buildManifest} from "../account-sync/staging/backup-manifest.mjs";
import {rehearseMigration,rehearseScopedMigration} from "../account-sync/staging/migration-rehearsal.mjs";
import {sealScopedBackup} from "../account-sync/staging/scoped-backup.mjs";
import {previewOwnerMigration} from "../account-sync/staging/legacy-browser-inventory.mjs";
const enc=new TextEncoder();
async function fixture(overrides={}){
 const empty={categories:[],missions:[],challenges:[]};
 const data={
 workspaceLocal:{...empty,challenges:[{id:"2025",title:"AWC",missions:["a","b"]},{id:"local-only",title:"Keep me"}],feedPosts:[{id:"p",text:"local draft"}],cachedEntries:[{id:"mal-cache"}]},
 workspaceCloud:{version:3,payload:{...empty,challenges:[{missions:["a","b"],title:"AWC",id:"2025"},{id:"cloud-only",title:"Remote"}],feedPosts:[{id:"p",text:"remote edit"}]}},
 stacksLocal:{snapshots:[{scope:"workspace",value:[{id:"s",entries:[1,2]}]}]},
 stacksCloud:{version:1,payload:{selections:{s:{id:"s",entries:[2,1]}}}},
 plannerLocal:{snapshots:[{scope:"workspace",value:{selections:{a:{watch:true}},baseline:{},version:1}}]},
 plannerCloud:{version:1,payload:{selections:{a:{watch:true}}}},
 browserPreferences:{difficulty:null,layout:null},
 ...overrides
 };
 const artifacts=new Map(requiredSources.map(s=>[s,enc.encode(JSON.stringify(data[s]??[]))]));
 const manifest=await buildManifest(await Promise.all(requiredSources.map(s=>describeArtifact(s,artifacts.get(s),Array.isArray(data[s])?data[s].length:s==="browserPreferences"?Object.values(data[s]).filter(v=>v!==null).length:0))));
 return {artifacts,manifest};
}
test("migration rehearsal keeps distinct versions and records missing on either device",async()=>{
 const input=await fixture(),plan=await rehearseMigration(input);
 assert.equal(plan.readyForCutover,false);
 assert.equal(plan.conflicts,2);
 const same=plan.records.find(r=>r.recordId==="2025");
 assert.equal(same.variants.length,1);
 assert.equal(same.variants[0].sources.length,2);
 assert.deepEqual(same.variants[0].payload.missions,["a","b"]);
 assert.ok(plan.records.some(r=>r.recordId==="local-only"));
 assert.ok(plan.records.some(r=>r.recordId==="cloud-only"));
 const feed=plan.records.find(r=>r.recordId==="p");
 assert.deepEqual(feed.variants.map(v=>v.payload.text),["local draft","remote edit"]);
 const stacks=plan.records.find(r=>r.recordId==="s");
 assert.deepEqual(stacks.variants.map(v=>v.payload.value.entries),[[1,2],[2,1]]);
 assert.ok(plan.archiveOnly.includes("mediaArchive"));
 assert.ok(!plan.archiveOnly.includes("feedComments"));
 assert.ok(plan.sources.find(s=>s.source==="workspaceLocal").cachePreservedInBackup);
 assert.equal(plan.planSha256,(await rehearseMigration(input)).planSha256);
});
test("migration refuses damaged backup and ambiguous duplicate identities",async()=>{
 const damaged=await fixture();
 damaged.artifacts.set("workspaceCloud",enc.encode("{}"));
 await assert.rejects(rehearseMigration(damaged),/verified backup/);
 const duplicate=await fixture({workspaceLocal:{categories:[],missions:[],challenges:[{id:"x"},{id:"x"}]}});
 await assert.rejects(rehearseMigration(duplicate),/Duplicate/);
 const invalid=await fixture({workspaceLocal:{categories:[],missions:[],challenges:[{title:"missing identity"}]}});
 await assert.rejects(rehearseMigration(invalid),/identity/);
});

test("private interactions and publication snapshots retain moderation and composite identities",async()=>{
 const slug="vonpeco-demo",data={
  publications:[{slug,publication:{challenges:[],feedPosts:[{id:"p",text:"public"}]},updatedAt:"2026-12-08"}],
  askQuestions:[{id:"q1",slug,question:"Private question",answer:null,status:"pending",created_at:"2026-12-08",answered_at:null}],
  askSettings:[{slug,accepting:0}],
  feedLikes:[{slug,post_id:"p",visitor:"v1"},{slug,post_id:"p",visitor:"v2"}],
  feedComments:[{id:"c1",slug,post_id:"p",name:"Demo",body:"Archived comment",created_at:"2026-12-08",status:"archived"}],
  feedCommentSettings:[{slug,post_id:"p",accepting:0}],
  browserPreferences:{difficulty:"hard",layout:"grid"}
 };
 const plan=await rehearseMigration(await fixture(data));
 assert.equal(plan.records.filter(r=>r.collection==="feedLikes").length,2);
 assert.equal(plan.records.find(r=>r.collection==="askPeco").variants[0].payload.status,"pending");
 assert.equal(plan.records.find(r=>r.collection==="feedComments").variants[0].payload.status,"archived");
 assert.equal(plan.records.find(r=>r.collection==="askSettings").variants[0].payload.accepting,0);
 assert.equal(plan.records.find(r=>r.collection==="publications").variants[0].payload.publication.feedPosts[0].text,"public");
 assert.equal(plan.records.find(r=>r.recordId==="browser:layout").variants[0].payload.value,"grid");
 assert.equal(plan.readyForCutover,false);
 assert.deepEqual(plan.archiveOnly,["mediaReferences","mediaArchive","localRecovery"]);
 await assert.rejects(rehearseMigration(await fixture({...data,feedLikes:[{slug:"foreign",post_id:"p",visitor:"v1"}]})),/Invalid interaction identity/);
});

test("legacy MAL node IDs merge across devices and never collapse duplicate records",async()=>{
 const entry={node:{id:633,title:"Legend of Basara"},list_status:{status:"completed"}};
 const empty={categories:[],missions:[],challenges:[]};
 const plan=await rehearseMigration(await fixture({workspaceLocal:{...empty,externalEntries:[entry]},workspaceCloud:{version:3,payload:{...empty,externalEntries:[entry]}}}));
 const rows=plan.records.filter(r=>r.collection==="externalEntries");
 assert.equal(rows.length,1);assert.equal(rows[0].recordId,"633");assert.equal(rows[0].variants[0].sources.length,2);
 await assert.rejects(rehearseMigration(await fixture({workspaceLocal:{...empty,externalEntries:[entry,entry]}})),/Duplicate/);
 await assert.rejects(rehearseMigration(await fixture({workspaceLocal:{...empty,externalEntries:[{node:{id:0}}]}})),/Invalid external anime/);
});

test("confirmed remote Planner absence preserves every local selection without implied deletion",async()=>{
 const absence={version:0,record:null,state:"confirmed-absent"};
 const plan=await rehearseMigration(await fixture({plannerCloud:absence,plannerLocal:{snapshots:[{scope:"workspace",value:{selections:{first:{watch:true},second:{watch:false}},baseline:{},version:0}}]}}));
 assert.equal(plan.records.filter(r=>r.collection==="seasonalPlanner").length,2);
 assert.equal(plan.sources.find(s=>s.source==="plannerCloud").state,"confirmedAbsent");
 assert.equal(plan.readyForCutover,false);
 await assert.rejects(rehearseMigration(await fixture({plannerCloud:{version:0,record:null}})),/Unsupported local\/cloud selections/);
});

test("scoped verified rehearsal preserves local and cloud variants, excludes only originals, and exposes no payloads",async()=>{
 const input=await fixture({plannerCloud:{version:0,record:null,state:"confirmed-absent"}});
 input.artifacts.delete("mediaArchive");
 input.manifest=await buildManifest(input.manifest.sources.filter(s=>s.source!=="mediaArchive"));
 await assert.rejects(rehearseMigration(input),/Complete verified backup required/);
 const plan=await rehearseScopedMigration(input);
 assert.equal(plan.conflicts,2);
 assert.deepEqual(plan.excluded,["mediaArchive"]);
 assert.deepEqual(plan.archiveOnly,["mediaReferences","localRecovery"]);
 assert.equal(plan.sources.find(s=>s.source==="plannerCloud").state,"confirmedAbsent");
 assert.equal(plan.sources.find(s=>s.source==="mediaArchive").state,"excluded");
 assert.ok(plan.records.some(r=>r.recordId==="local-only"));
 assert.ok(plan.records.some(r=>r.recordId==="cloud-only"));
 const {archive,recoveryCode}=await sealScopedBackup(input);
 const preview=await previewOwnerMigration(recoveryCode,archive);
 assert.equal(preview.conflicts,2);
 assert.equal(preview.readyForCutover,false);
 assert.equal(preview.records,plan.records.length);
 assert.ok(!JSON.stringify(preview).includes("local draft"));
 assert.ok(!JSON.stringify(preview).includes("remote edit"));
 assert.equal(preview.differences.length,2);
 await assert.rejects(previewOwnerMigration("0".repeat(64),archive));
 input.artifacts.delete("stacksLocal");
 await assert.rejects(rehearseScopedMigration(input),/Verified backup required/);
});
