import test from "node:test";
import assert from "node:assert/strict";
import {requiredSources,describeArtifact,buildManifest} from "../account-sync/staging/backup-manifest.mjs";
import {rehearseMigration} from "../account-sync/staging/migration-rehearsal.mjs";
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
 ...overrides
 };
 const artifacts=new Map(requiredSources.map(s=>[s,enc.encode(JSON.stringify(data[s]??[]))]));
 const manifest=await buildManifest(await Promise.all(requiredSources.map(s=>describeArtifact(s,artifacts.get(s),0))));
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
 assert.ok(plan.archiveOnly.includes("feedComments"));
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
