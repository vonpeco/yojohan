import test from "node:test";
import assert from "node:assert/strict";
import { validateBackup, validateStoredWorkspace, previewBackup, addFromBackup } from "../src/backup.js";

const checks = {
  isCategory: x => !!x && typeof x.id === "string" && typeof x.name === "string",
  isMission: x => !!x && typeof x.id === "string" && typeof x.categoryId === "string" &&
    Array.isArray(x.requirements) && x.requirements.every(r => r && typeof r.id === "string"),
  isEntry: x => !!x && !!x.node && Number.isInteger(x.node.id) && typeof x.node.title === "string",
  isRuleTemplate: x => !!x && typeof x.id === "string",
  isActivityEntry: x => !!x && typeof x.id === "string",
  isDateOverride: x => !!x && typeof x === "object",
  isCommandProfile: x => !!x && typeof x.id === "string" && typeof x.name === "string",
  isQuickCommand: x => !!x && typeof x.id === "string" && typeof x.name === "string" &&
    ["navigate", "sync", "cloud-sync", "new-mission", "new-category", "backup", "copy-text"].includes(x.action) &&
    ["global", "profile"].includes(x.scope) && typeof x.favorite === "boolean",
  sections: [{name:"Dashboard"}, {name:"Challenges"}]
};
const valid = () => ({
  format:"awc2027-backup", version:1, categories:[{id:"c1",name:"Category"}],
  missions:[{id:"m1",categoryId:"c1",requirements:[{id:"r1"}]}], externalEntries:[],
  cachedEntries:[], ruleTemplates:[], activityLog:[], dateOverrides:{},
  profiles:[{id:"general",name:"General"}], activeProfileId:"general",
  commands:[{id:"cmd1",name:"Home",action:"navigate",target:"Dashboard",scope:"global",favorite:true}]
});

test("accepts a structurally valid complete backup", () => {
  assert.deepEqual(validateBackup(valid(), checks), {ok:true,error:""});
});
test("rejects a backup with an unknown category reference", () => {
  const data=valid(); data.missions[0].categoryId="missing";
  assert.equal(validateBackup(data,checks).ok,false);
});
test("rejects duplicate mission and requirement IDs", () => {
  const data=valid(); data.missions.push({...data.missions[0]});
  assert.equal(validateBackup(data,checks).ok,false);
  const other=valid(); other.missions[0].requirements.push({id:"r1"});
  assert.equal(validateBackup(other,checks).ok,false);
});
test("rejects rules linked to missing templates", () => {
  const data=valid(); data.missions[0].requirements[0].templateId="missing";
  assert.match(validateBackup(data,checks).error,/plantillas/);
});
test("rejects invalid date keys and malformed cached anime", () => {
  const data=valid(); data.dateOverrides={"abc":{}};
  assert.equal(validateBackup(data,checks).ok,false);
  const other=valid(); other.cachedEntries=[{node:{id:"bad",title:"X"}}];
  assert.equal(validateBackup(other,checks).ok,false);
});
test("rejects command references to missing profiles or invalid destinations", () => {
  const data=valid(); data.commands[0].target="Missing";
  assert.equal(validateBackup(data,checks).ok,false);
  const other=valid(); other.commands[0].scope="profile"; other.commands[0].profileId="missing";
  assert.equal(validateBackup(other,checks).ok,false);
});
test("does not mutate the supplied backup while validating", () => {
  const data=valid(); const before=JSON.stringify(data);
  validateBackup(data,checks);
  assert.equal(JSON.stringify(data),before);
});

const stored = () => {
  const data=valid(); const {format,version,exportedAt,username,...workspace}=data;
  return workspace;
};
test("accepts a valid locally stored workspace", () => {
  assert.equal(validateStoredWorkspace(stored(),checks).ok,true);
});
test("rejects corrupted local data without mutating it", () => {
  const data=stored(); data.missions[0].categoryId="missing";
  const before=JSON.stringify(data);
  assert.equal(validateStoredWorkspace(data,checks).ok,false);
  assert.equal(JSON.stringify(data),before);
});
test("rejects malformed stored collections and invalid sync metadata", () => {
  const data=stored(); data.cachedEntries="not-an-array";
  assert.equal(validateStoredWorkspace(data,checks).ok,false);
  const other=stored(); other.cloudVersion=-1;
  assert.equal(validateStoredWorkspace(other,checks).ok,false);
});

test("accepts numeric anime IDs in edited date overrides", () => {
  const data=valid(); data.dateOverrides={"5114":{startDateOriginal:"2020-01-01",finishDateOriginal:null,startDateEdited:"2025-03-01"}};
  assert.equal(validateBackup(data,checks).ok,true);
  assert.equal(validateStoredWorkspace(storedWithDates(),checks).ok,true);
});
function storedWithDates() { const data=stored(); data.dateOverrides={"5114":{startDateEdited:"2025-03-01"}}; return data; }

test("backup export and restore preserve every workspace collection and nested field", async () => {
  const {createBackupPayload,restoreBackupPayload}=await import("../src/backup.js");
  const workspace={
    challenges:[{id:"awc-2027",name:"Anime Challenge 2027",kind:"annual",year:2027,status:"active",createdAt:"2026-12-01T00:00:00.000Z",updatedAt:"2026-12-01T00:00:00.000Z"},{id:"90s-decade",name:"90's Decade",kind:"permanent",status:"active",createdAt:"2026-12-01T00:00:00.000Z",updatedAt:"2026-12-01T00:00:00.000Z"}],
    activeChallengeId:"awc-2027",
    criteriaPacks:[],
    favorites:{"1998":{candidateIds:[1,5114],winnerId:1}},
    feedPosts:[{id:"feed-1",text:"Private note",createdAt:"2026-12-01T00:00:00.000Z",visibility:"private",spoiler:true,animeId:5114,animeTitle:"Example",episode:2}],
    categories:[{id:"c1",challengeId:"awc-2027",name:"Official",kind:"official",order:2,description:"desc"}],
    missions:[{id:"m1",challengeId:"awc-2027",categoryId:"c1",title:"Mission",description:"Details",requirements:[{id:"r1",name:"Rule",mode:"mixed",logic:{id:"g1",combinator:"AND",conditions:[{id:"cond1",field:"title",operator:"contains",value:"alpha"}]}}],assignedAnimeIds:[5114],status:"in_progress",validationResults:[{ruleId:"r1",status:"pending",manualConfirmed:false,comment:"note"}],assignmentHistory:[{animeId:5114,action:"assigned",at:"2026-01-01T00:00:00.000Z"}],officialSnapshot:{categoryId:"c1",title:"Original",description:"",requirements:[]}}],
    externalEntries:[{node:{id:5114,title:"External"}}],
    cachedEntries:[{node:{id:1,title:"Cached"},list_status:{status:"completed",score:9}}],
    ruleTemplates:[{id:"t1",name:"Template",rule:{id:"tr1",name:"Rule",mode:"manual"},createdAt:"2026-01-01T00:00:00.000Z"}],
    activityLog:[{id:"a1",challengeId:"awc-2027",type:"assignment",title:"Assigned",detail:"Alpha",at:"2026-01-01T00:00:00.000Z",missionId:"m1",animeId:5114}],
    dateOverrides:{"5114":{startDateOriginal:"2020-01-01",finishDateOriginal:null,startDateEdited:"2025-03-01",finishDateEdited:"2025-03-02"}},
    profiles:[{id:"general",name:"General"},{id:"sakuga",name:"Sakuga",description:"Profile"}],
    activeProfileId:"sakuga",
    commands:[{id:"cmd1",name:"Home",action:"navigate",target:"Dashboard",scope:"profile",profileId:"sakuga",favorite:true,payload:""}]
  };
  const backup=createBackupPayload(workspace,{exportedAt:"2026-12-02T00:00:00.000Z",username:"VonPeco"});
  assert.equal(validateBackup(backup,checks).ok,true);
  assert.deepEqual(restoreBackupPayload(JSON.parse(JSON.stringify(backup))),workspace);
  assert.deepEqual(workspace.categories[0],{id:"c1",challengeId:"awc-2027",name:"Official",kind:"official",order:2,description:"desc"});
});

test("backup builder does not share mutable references with live workspace", async () => {
  const {createBackupPayload}=await import("../src/backup.js");
  const workspace=stored(); const before=JSON.stringify(workspace);
  const backup=createBackupPayload({...workspace,cachedEntries:[]});
  backup.categories[0].name="Changed in backup";
  assert.equal(JSON.stringify(workspace),before);
});

test("restores older valid backups with omitted optional collections", async () => {
  const {restoreBackupPayload}=await import("../src/backup.js");
  const legacy={format:"awc2027-backup",version:1,categories:[{id:"c1",name:"Category"}],missions:[{id:"m1",categoryId:"c1",requirements:[{id:"r1"}]}],externalEntries:[]};
  assert.equal(validateBackup(legacy,checks).ok,true);
  const restored=restoreBackupPayload(legacy);
  assert.deepEqual(restored.feedPosts,[]);
  assert.deepEqual(restored.favorites,{});
  assert.deepEqual(restored.cachedEntries,[]);
  assert.deepEqual(restored.ruleTemplates,[]);
  assert.deepEqual(restored.activityLog,[]);
  assert.deepEqual(restored.dateOverrides,{});
  assert.equal(restored.profiles,undefined);
  assert.equal(restored.commands,undefined);
});

test("validates challenge references and backup challenge round-trips",async()=>{
  const {createBackupPayload,restoreBackupPayload}=await import("../src/backup.js");
  const data=valid();
  data.challenges=[{id:"c2027",name:"AWC 2027",kind:"annual",year:2027,status:"active"}];
  data.activeChallengeId="c2027";
  data.categories[0].challengeId="c2027";
  data.missions[0].challengeId="c2027";
  assert.equal(validateBackup(data,checks).ok,true);
  const invalid=valid();
  invalid.challenges=[{id:"c2027",name:"AWC 2027",kind:"annual",year:2027,status:"active"}];
  invalid.categories[0].challengeId="missing";
  assert.equal(validateBackup(invalid,checks).ok,false);
  const payload=createBackupPayload({categories:data.categories,missions:data.missions,challenges:data.challenges,activeChallengeId:"c2027",externalEntries:[]});
  const restored=restoreBackupPayload(payload);
  assert.equal(restored.challenges[0].id,"c2027");
  assert.equal(restored.activeChallengeId,"c2027");
  assert.equal(restored.missions[0].challengeId,"c2027");
});

test("rejects missions with duplicate or invalid anime assignments",()=>{
  const duplicate=stored();duplicate.missions[0].assignedAnimeIds=[5114,5114];
  assert.equal(validateStoredWorkspace(duplicate,checks).ok,false);
  const invalid=stored();invalid.missions[0].assignedAnimeIds=[-1];
  assert.equal(validateStoredWorkspace(invalid,checks).ok,false);
});
test("rejects validation results that point to missing or duplicate rules",()=>{
  const missing=stored();missing.missions[0].validationResults=[{ruleId:"missing",status:"passed"}];
  assert.equal(validateStoredWorkspace(missing,checks).ok,false);
  const duplicate=stored();duplicate.missions[0].validationResults=[{ruleId:"r1",status:"passed"},{ruleId:"r1",status:"pending"}];
  assert.equal(validateStoredWorkspace(duplicate,checks).ok,false);
});
test("rejects a mission when its category collection is missing",()=>{
  const data=stored();data.categories=[];
  assert.equal(validateStoredWorkspace(data,checks).ok,false);
});
test("rejects duplicate MAL entries and invalid calendar dates",()=>{
  const duplicate=stored();duplicate.cachedEntries=[{node:{id:5114,title:"A"}},{node:{id:5114,title:"B"}}];
  assert.equal(validateStoredWorkspace(duplicate,checks).ok,false);
  const invalid=stored();invalid.dateOverrides={"5114":{startDateEdited:"2025-02-30"}};
  assert.equal(validateStoredWorkspace(invalid,checks).ok,false);
});
test("rejects an active command profile that is not present",()=>{
  const data=stored();data.activeProfileId="missing";
  assert.equal(validateStoredWorkspace(data,checks).ok,false);
});

test("accepts distinct MAL entries in the same cache collection",()=>{
  const data=stored();data.cachedEntries=[{node:{id:5114,title:"A"}},{node:{id:1,title:"B"}}];
  assert.equal(validateStoredWorkspace(data,checks).ok,true);
});

test("validates real ISO calendar dates, including leap days",async()=>{
  const {isValidDateOnly}=await import("../src/backup.js");
  for(const value of ["2024-02-29","2025-12-31"])assert.equal(isValidDateOnly(value),true);
  for(const value of ["2025-02-29","2025-02-30","2025-13-01","01-02-2025","not-a-date"])assert.equal(isValidDateOnly(value),false);
  assert.equal(isValidDateOnly(null),true);
  assert.equal(isValidDateOnly(undefined),true);
});

test("validates persisted challenge reuse policies",()=>{
  const validPolicy=valid();
  validPolicy.challenges=[{id:"c2027",name:"AWC 2027",kind:"annual",year:2027,status:"active",reusePolicy:{mode:"same_category_only"}}];
  validPolicy.activeChallengeId="c2027";
  validPolicy.categories[0].challengeId="c2027";
  validPolicy.missions[0].challengeId="c2027";
  assert.equal(validateBackup(validPolicy,checks).ok,true);
  const invalidPolicy=valid();
  invalidPolicy.challenges=[{id:"c2027",name:"AWC 2027",kind:"annual",year:2027,status:"active",reusePolicy:{mode:"unknown"}}];
  invalidPolicy.activeChallengeId="c2027";
  assert.equal(validateBackup(invalidPolicy,checks).ok,false);
});


test("criteria packs are preserved in backup export and restore", async () => {
  const { createBackupPayload, restoreBackupPayload } = await import("../src/backup.js");
  const data = valid();
  data.challenges = [{ id: "90s-decade", name: "90's Decade", kind: "permanent", status: "active" }];
  data.categories = [{ id: "c90", challengeId: "90s-decade", name: "Criteria", kind: "custom", order: 0 }];
  data.missions = [];
  data.activeChallengeId = "90s-decade";
  data.criteriaPacks = [{
    id: "pack-90s", challengeId: "90s-decade", title: "Official source", source: "user_import",
    originalText: "Watch an OVA", createdAt: "2026-12-04T00:00:00.000Z", updatedAt: "2026-12-04T00:00:00.000Z",
    criteria: [{ id: "criterion-1", order: 0, sourceText: "Watch an OVA", title: "Watch an OVA", group: "Format",
      difficulty: ["easy", "medium"], validationMode: "manual", automaticRule: null, manualInstructions: "",
      status: "in_progress", assignedAnimeIds: [5114], notes: "pending evidence", evidenceIds: ["ev1"] }]
  }];
  assert.equal(validateBackup(data, checks).ok, true);
  const restored = restoreBackupPayload(createBackupPayload(data));
  assert.deepEqual(restored.criteriaPacks, data.criteriaPacks);
});

test("rejects criteria packs that point to missing challenges or malformed criterion data", () => {
  const missing = valid();
  missing.challenges = [{ id: "c1", name: "Challenge", kind: "annual", year: 2027, status: "active" }];
  missing.activeChallengeId = "c1";
  missing.criteriaPacks = [{ id: "p1", challengeId: "missing", title: "Pack", originalText: "", createdAt: "now", updatedAt: "now", criteria: [] }];
  assert.equal(validateBackup(missing, checks).ok, false);
  const malformed = valid();
  malformed.challenges = [{ id: "c1", name: "Challenge", kind: "annual", year: 2027, status: "active" }];
  malformed.activeChallengeId = "c1";
  malformed.criteriaPacks = [{ id: "p1", challengeId: "c1", title: "Pack", originalText: "", createdAt: "now", updatedAt: "now", criteria: [{ id: "x", title: "X", sourceText: "X", validationMode: "automatic", difficulty: [], assignedAnimeIds: [-1], evidenceIds: [], status: "not_started" }] }];
  assert.equal(validateBackup(malformed, checks).ok, false);
});

 test("feed projection excludes private posts and rejects invalid or duplicate posts",async()=>{const {publicFeed}=await import("../src/animeFeed.js");const a={id:"a",text:"secret",createdAt:"2026-12-01T00:00:00.000Z",visibility:"private",spoiler:false};const b={...a,id:"b",text:"public",visibility:"public"};assert.deepEqual(publicFeed([a,b]).map(p=>p.id),["b"]);const data=valid();data.feedPosts=[a,b];assert.equal(validateBackup(data,checks).ok,true);assert.equal(validateStoredWorkspace({...stored(),feedPosts:[a,a]},checks).ok,false);assert.equal(validateBackup({...data,feedPosts:[{...b,episode:-1}]},checks).ok,false);});

test("adding an older backup preserves an edited criterion and a post absent from the import",()=>{
  const pack={id:"medium",challengeId:"90s-decade",criteria:[{id:"tv",notes:"actual"}]};
  const post={id:"published",text:"Actual"};
  const current={criteriaPacks:[pack],feedPosts:[post]};
  const incoming={criteriaPacks:[{...pack,criteria:[{id:"tv",notes:"anterior"},{id:"ova",notes:""}]}]};
  const preview=previewBackup(current,incoming);
  assert.deepEqual(preview.find(row=>row.label==="Consignas"),{label:"Consignas",added:1,changed:1,removed:0});
  assert.deepEqual(preview.find(row=>row.label==="Publicaciones y borradores"),
    {label:"Publicaciones y borradores",added:0,changed:0,removed:1});
  const merged=addFromBackup(current,incoming);
  assert.deepEqual(merged.criteriaPacks[0].criteria,[pack.criteria[0],incoming.criteriaPacks[0].criteria[1]]);
  assert.deepEqual(merged.feedPosts,[post]);
  assert.equal(pack.criteria.length,1);
});
