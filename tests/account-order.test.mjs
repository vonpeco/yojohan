import test from "node:test";
import assert from "node:assert/strict";
import {ORDER_ID,readAccountWithOrder,saveVerifiedOrder} from "../account-sync/destination/account-order.mjs";
const collections=["categories","missions","challenges","criteriaPacks","feedPosts","externalEntries","ruleTemplates","activityLog","profiles","commands","stacks"];
function fixture(){
 const imported=[{collection:"challenges",id:"a",payload:{id:"a",name:"A"}},{collection:"challenges",id:"b",payload:{id:"b",name:"B"}}];
 const preview={resolvedOrderComplete:true,groups:collections.map(collection=>{const rows=imported.filter(r=>r.collection===collection).reverse();return {collection,count:rows.length,complete:true,rows};})};
 const rows=imported.map((r,i)=>({...structuredClone(r),sequence:i+1,revision:1,deletedAt:null}));
 let writes=0;
 const client={async changes({after,limit}){const changes=rows.filter(r=>r.sequence>after).slice(0,limit);const cursor=changes.at(-1)?.sequence??after;return {changes,cursor,hasMore:rows.some(r=>r.sequence>cursor)};},async save(collection,id,expected,payload){assert.equal(collection,"settings");assert.equal(id,ORDER_ID);assert.equal(expected,0);writes++;if(rows.some(r=>r.collection===collection&&r.id===id))return {ok:false,conflict:true};rows.push({collection,id,payload:structuredClone(payload),sequence:rows.length+1,revision:1,deletedAt:null});return {ok:true,revision:1};}};
 return {client,imported,preview,rows,writes:()=>writes};
}
test("creates one order record, verifies readback and reads independently of legacy",async()=>{const f=fixture();assert.equal((await readAccountWithOrder(f.client)).projection,null);const saved=await saveVerifiedOrder(f);assert.equal(saved.recordCount,2);assert.equal(f.writes(),1);const read=await readAccountWithOrder(f.client);assert.deepEqual(read.imported,f.imported);assert.deepEqual(read.projection.workspace.challenges.map(x=>x.id),["b","a"]);assert.equal((await saveVerifiedOrder(f)).reused,true);assert.equal(f.writes(),1);});
test("does not overwrite a different saved order",async()=>{const f=fixture();await saveVerifiedOrder(f);f.preview.groups.find(g=>g.collection==="challenges").rows.reverse();await assert.rejects(saveVerifiedOrder(f),/no overwrite/);assert.equal(f.writes(),1);});
test("blocks changed account payloads and incomplete order",async()=>{const f=fixture();f.rows[0].payload.name="different";await assert.rejects(saveVerifiedOrder(f),/changed/);assert.equal(f.writes(),0);const g=fixture();g.preview.resolvedOrderComplete=false;await assert.rejects(saveVerifiedOrder(g));assert.equal(g.writes(),0);});
test("fails closed when saved snapshot no longer matches",async()=>{const f=fixture();await saveVerifiedOrder(f);f.rows[0].payload.name="changed";await assert.rejects(readAccountWithOrder(f.client),/snapshot mismatch/);});

import {projectDraft,saveChallengeNameDraft} from "../account-sync/destination/account-draft.mjs";
test("draft edits preserve the original account, detect stale clients and keep history",async()=>{
 const f=fixture();
 await saveVerifiedOrder(f);
 const original=structuredClone(f.imported);
 let revision=0;
 f.client.saveDraft=async(expected,payload)=>{
  if(expected!==revision)return {ok:false,conflict:true};
  f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});
  return {ok:true,revision};
 };
 assert.equal(projectDraft(await readAccountWithOrder(f.client)).revision,0);
 const saved=await saveChallengeNameDraft({client:f.client,id:"a",name:"Nuevo",expectedRevision:0});
 assert.equal(saved.ok,true);assert.equal(saved.revision,1);assert.equal(saved.projection.workspace.challenges.find(c=>c.id==="a").name,"Nuevo");
 const stale=await saveChallengeNameDraft({client:f.client,id:"b",name:"Stale",expectedRevision:0});assert.equal(stale.conflict,true);
 const updated=await saveChallengeNameDraft({client:f.client,id:"b",name:"Otro",expectedRevision:1});assert.equal(updated.revision,2);
 const latest=await readAccountWithOrder(f.client);assert.deepEqual(latest.imported,original);assert.equal(latest.projection.workspace.challenges.find(c=>c.id==="a").name,"A");
 assert.equal(projectDraft(latest).projection.workspace.challenges.find(c=>c.id==="b").name,"Otro");
 const restored=await saveChallengeNameDraft({client:f.client,id:"a",name:"A",expectedRevision:2});assert.equal(restored.revision,3);assert.equal(restored.payload.challengeNames.length,1);
 assert.equal(f.rows.filter(r=>r.id==="account:workspace-draft:v1").length,3);
});
test("draft rejects invalid edits and mismatched base digest without writing",async()=>{
 const f=fixture();await saveVerifiedOrder(f);f.client.saveDraft=()=>{throw Error("Unexpected write");};
 await assert.rejects(saveChallengeNameDraft({client:f.client,id:"unknown",name:"X",expectedRevision:0}),/Unknown/);
 await assert.rejects(saveChallengeNameDraft({client:f.client,id:"a",name:" ",expectedRevision:0}),/Invalid/);
 const state=await readAccountWithOrder(f.client);
 assert.throws(()=>projectDraft({...state,draft:{revision:1,payload:{format:"yojohan-account-draft",version:1,baseSha256:"wrong",challengeNames:[]}}}),/baseline/);
});

import {saveStackMetadataDraft} from "../account-sync/destination/account-draft.mjs";
test("Stack metadata edits preserve item order, notes, publication flag and prior challenge changes",async()=>{
 const f=fixture(),stack={collection:"stacks",id:"s",payload:{value:{id:"s",title:"Gundam",description:"Original",published:true,items:[{id:2,title:"Zeta",note:"First",completed:true},{id:1,title:"0079",note:"Second"}]}}};
 f.imported.push(stack);f.rows.push({...structuredClone(stack),sequence:3,revision:1,deletedAt:null});
 const group=f.preview.groups.find(g=>g.collection==="stacks");group.rows=[stack];group.count=1;
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 await saveChallengeNameDraft({client:f.client,id:"a",name:"Changed A",expectedRevision:0});
 const result=await saveStackMetadataDraft({client:f.client,id:"s",title:"New Gundam",description:"Updated",expectedRevision:1});
 assert.equal(result.ok,true);assert.equal(result.revision,2);assert.deepEqual(result.projection.workspace.stacks[0],{...stack.payload.value,title:"New Gundam",description:"Updated"});assert.equal(result.projection.workspace.challenges.find(c=>c.id==="a").name,"Changed A");
 const stale=await saveStackMetadataDraft({client:f.client,id:"s",title:"Stale",description:"",expectedRevision:1});assert.equal(stale.conflict,true);
 await saveChallengeNameDraft({client:f.client,id:"b",name:"Changed B",expectedRevision:2});
 const state=await readAccountWithOrder(f.client);assert.deepEqual(state.imported,f.imported);assert.equal(projectDraft(state).projection.workspace.stacks[0].title,"New Gundam");
 const restored=await saveStackMetadataDraft({client:f.client,id:"s",title:"Gundam",description:"Original",expectedRevision:3});assert.equal(restored.revision,4);assert.deepEqual(restored.projection.workspace.stacks[0],stack.payload.value);assert.equal(restored.payload.stackMetadata.length,0);
 await assert.rejects(saveStackMetadataDraft({client:f.client,id:"s",title:"",description:"",expectedRevision:4}),/Invalid/);
 assert.equal(revision,4);
});

import {saveFeedTextDraft} from "../account-sync/destination/account-draft.mjs";
test("feed text edits are reversible and preserve the original post and other sections",async()=>{
 const f=fixture(),post={collection:"feedPosts",id:"p",payload:{id:"p",text:"Original",url:"https://example.org/post",media:[{url:"https://example.org/image"}],published:true,pinned:true}};
 f.imported.push(post);f.rows.push({...structuredClone(post),sequence:3,revision:1,deletedAt:null});
 const group=f.preview.groups.find(g=>g.collection==="feedPosts");group.rows=[post];group.count=1;
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 await saveChallengeNameDraft({client:f.client,id:"a",name:"Changed A",expectedRevision:0});
 const result=await saveFeedTextDraft({client:f.client,id:"p",text:"Edited",expectedRevision:1});
 assert.equal(result.revision,2);assert.deepEqual(result.projection.workspace.feedPosts[0],{...post.payload,text:"Edited"});assert.equal(result.projection.workspace.challenges.find(c=>c.id==="a").name,"Changed A");
 assert.equal((await saveFeedTextDraft({client:f.client,id:"p",text:"Stale",expectedRevision:1})).conflict,true);
 await assert.rejects(saveFeedTextDraft({client:f.client,id:"p",text:" ",expectedRevision:2}),/Invalid/);
 await assert.rejects(saveFeedTextDraft({client:f.client,id:"unknown",text:"New",expectedRevision:2}),/Unknown/);
 assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
 const restored=await saveFeedTextDraft({client:f.client,id:"p",text:"Original",expectedRevision:2});
 assert.equal(restored.revision,3);assert.deepEqual(restored.projection.workspace.feedPosts[0],post.payload);assert.deepEqual(restored.payload.feedText,[]);
});

import {saveSeasonalChoiceDraft} from "../account-sync/destination/account-draft.mjs";
test("planner choice changes preserve season, anime metadata and other drafts",async()=>{
 const f=fixture(),id="2027-winter-3",entry={choice:"planning",year:2027,season:"winter",anime:{id:3,title:"Title",cover:"https://example.org/cover",episodes:12}};
 const selection={collection:"seasonalPlanner",id,payload:{value:entry}};
 f.imported.push(selection);f.rows.push({...structuredClone(selection),sequence:3,revision:1,deletedAt:null});
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 await saveChallengeNameDraft({client:f.client,id:"a",name:"Changed A",expectedRevision:0});
 const saved=await saveSeasonalChoiceDraft({client:f.client,id,choice:"considering",expectedRevision:1});
 assert.equal(saved.revision,2);assert.deepEqual(saved.projection.workspace.seasonalPlanner[id],{...entry,choice:"considering"});assert.equal(saved.projection.workspace.challenges.find(c=>c.id==="a").name,"Changed A");
 assert.equal((await saveSeasonalChoiceDraft({client:f.client,id,choice:"skipping",expectedRevision:1})).conflict,true);
 await assert.rejects(saveSeasonalChoiceDraft({client:f.client,id,choice:"",expectedRevision:2}),/Invalid/);
 await assert.rejects(saveSeasonalChoiceDraft({client:f.client,id:"unknown",choice:"planning",expectedRevision:2}),/Unknown/);
 assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
 const restored=await saveSeasonalChoiceDraft({client:f.client,id,choice:"planning",expectedRevision:2});
 assert.equal(restored.revision,3);assert.deepEqual(restored.projection.workspace.seasonalPlanner[id],entry);assert.deepEqual(restored.payload.seasonalChoices,[]);
});

import {saveAskReplyDraft} from "../account-sync/destination/account-draft.mjs";
test("Ask Peco reply drafts stay private and do not change imported question status or answer",async()=>{
 const f=fixture(),q={collection:"askPeco",id:"q",payload:{id:"q",question:"Question",status:"pending",answer:null}},a={collection:"askPeco",id:"done",payload:{id:"done",question:"Answered?",status:"answered",answer:"Yes"}};
 f.imported.push(q,a);f.rows.push(...[q,a].map((r,i)=>({...structuredClone(r),sequence:i+3,revision:1,deletedAt:null})));
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 await saveChallengeNameDraft({client:f.client,id:"a",name:"Changed A",expectedRevision:0});
 const saved=await saveAskReplyDraft({client:f.client,id:"q",text:"Private reply",expectedRevision:1});
 assert.equal(saved.revision,2);assert.equal(saved.projection.privateAskReplies.q,"Private reply");assert.deepEqual(saved.projection.sections.askPeco.find(r=>r.id==="q").payload,q.payload);assert.equal(saved.projection.workspace.challenges.find(c=>c.id==="a").name,"Changed A");
 assert.equal((await saveAskReplyDraft({client:f.client,id:"q",text:"Stale",expectedRevision:1})).conflict,true);
 await assert.rejects(saveAskReplyDraft({client:f.client,id:"done",text:"Change",expectedRevision:2}),/non-pending/);
 await assert.rejects(saveAskReplyDraft({client:f.client,id:"q",text:"x".repeat(4001),expectedRevision:2}),/Invalid/);
 const restored=await saveAskReplyDraft({client:f.client,id:"q",text:"",expectedRevision:2});
 assert.equal(restored.revision,3);assert.deepEqual(restored.payload.askReplies,[]);assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});

import {saveChallengeOrderDraft} from "../account-sync/destination/account-draft.mjs";
test("challenge reorder preserves identities, edits, and original snapshot",async()=>{
 const f=fixture();await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 await saveChallengeNameDraft({client:f.client,id:"a",name:"Renamed A",expectedRevision:0});
 const saved=await saveChallengeOrderDraft({client:f.client,ids:["a","b"],expectedRevision:1});
 assert.equal(saved.revision,2);assert.deepEqual(saved.projection.workspace.challenges,[{id:"a",name:"Renamed A"},{id:"b",name:"B"}]);
 assert.equal((await saveChallengeOrderDraft({client:f.client,ids:["b","a"],expectedRevision:1})).conflict,true);
 for(const ids of [["a"],["a","a"],["a","unknown"]])await assert.rejects(saveChallengeOrderDraft({client:f.client,ids,expectedRevision:2}),/Invalid challenge order/);
 const restored=await saveChallengeOrderDraft({client:f.client,ids:["b","a"],expectedRevision:2});
 assert.equal(restored.revision,3);assert.equal(Object.hasOwn(restored.payload,"challengeOrder"),false);
 assert.deepEqual(restored.projection.workspace.challenges,[{id:"b",name:"B"},{id:"a",name:"Renamed A"}]);assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});

import {saveCriterionNotesDraft} from "../account-sync/destination/account-draft.mjs";
test("criterion notes are pack-scoped and preserve assignments, validation and original data",async()=>{
 const f=fixture(),criterion={id:"c",title:"Rule",notes:"Original",assignedAnimeIds:[33],candidateAnimeIds:[43],status:"completed",sourceText:"Original rule",validationResult:{status:"passed"}};
 const pack={collection:"criteriaPacks",id:"p",payload:{id:"p",challengeId:"a",criteria:[criterion]}},other={collection:"criteriaPacks",id:"other",payload:{id:"other",challengeId:"b",criteria:[{...criterion,notes:"Other"}]}};
 f.imported.push(pack,other);f.rows.push(...[pack,other].map((r,i)=>({...structuredClone(r),sequence:i+3,revision:1,deletedAt:null})));
 const group=f.preview.groups.find(g=>g.collection==="criteriaPacks");group.rows=[pack,other];group.count=2;
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 await saveChallengeNameDraft({client:f.client,id:"a",name:"Renamed",expectedRevision:0});
 const saved=await saveCriterionNotesDraft({client:f.client,packId:"p",id:"c",notes:"Updated",expectedRevision:1});
 assert.equal(saved.revision,2);assert.deepEqual(saved.projection.workspace.criteriaPacks[0].criteria[0],{...criterion,notes:"Updated"});assert.equal(saved.projection.workspace.criteriaPacks[1].criteria[0].notes,"Other");assert.equal(saved.projection.workspace.challenges.find(c=>c.id==="a").name,"Renamed");
 assert.equal((await saveCriterionNotesDraft({client:f.client,packId:"p",id:"c",notes:"Stale",expectedRevision:1})).conflict,true);
 await assert.rejects(saveCriterionNotesDraft({client:f.client,packId:"unknown",id:"c",notes:"X",expectedRevision:2}),/Unknown/);
 await assert.rejects(saveCriterionNotesDraft({client:f.client,packId:"p",id:"c",notes:"x".repeat(5001),expectedRevision:2}),/Invalid/);
 const restored=await saveCriterionNotesDraft({client:f.client,packId:"p",id:"c",notes:"Original",expectedRevision:2});
 assert.deepEqual(restored.payload.criterionNotes,[]);assert.deepEqual(restored.projection.workspace.criteriaPacks[0].criteria[0],criterion);assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});

import {saveCriterionAssignmentsDraft} from "../account-sync/destination/account-draft.mjs";
test("criterion assignment edits reject reuse, preserve historical results and restore original candidates",async()=>{
 const f=fixture(),c={id:"c",notes:"Original",status:"not_started",assignedAnimeIds:[],candidateAnimeIds:[33,43],validationResult:null},done={id:"done",notes:"Historical",status:"completed",assignedAnimeIds:[99],validationResult:{status:"passed"}};
 const pack={collection:"criteriaPacks",id:"p",payload:{id:"p",challengeId:"a",criteria:[c]}},other={collection:"criteriaPacks",id:"other",payload:{id:"other",challengeId:"a",criteria:[done]}};
 f.imported.push(pack,other);f.rows.push(...[pack,other].map((r,i)=>({...structuredClone(r),sequence:i+3,revision:1,deletedAt:null})));
 const group=f.preview.groups.find(g=>g.collection==="criteriaPacks");group.rows=[pack,other];group.count=2;
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 await saveCriterionNotesDraft({client:f.client,packId:"p",id:"c",notes:"Edited",expectedRevision:0});
 assert.deepEqual(await saveCriterionAssignmentsDraft({client:f.client,packId:"p",id:"c",ids:[99],expectedRevision:1}),{ok:false,invalid:true});
 assert.equal(revision,1);
 await assert.rejects(saveCriterionAssignmentsDraft({client:f.client,packId:"other",id:"done",ids:[],expectedRevision:1}),/protected/);
 await assert.rejects(saveCriterionAssignmentsDraft({client:f.client,packId:"p",id:"c",ids:[33,33],expectedRevision:1}),/Invalid/);
 const saved=await saveCriterionAssignmentsDraft({client:f.client,packId:"p",id:"c",ids:[33],expectedRevision:1});
 assert.equal(saved.revision,2);assert.deepEqual(saved.projection.workspace.criteriaPacks[0].criteria[0],{...c,notes:"Edited",assignedAnimeIds:[33],candidateAnimeIds:[43],status:"in_progress"});
 assert.deepEqual(saved.projection.workspace.criteriaPacks[1].criteria[0],done);
 assert.equal((await saveCriterionAssignmentsDraft({client:f.client,packId:"p",id:"c",ids:[],expectedRevision:1})).conflict,true);
 const restored=await saveCriterionAssignmentsDraft({client:f.client,packId:"p",id:"c",ids:[],expectedRevision:2});
 assert.equal(restored.revision,3);assert.deepEqual(restored.projection.workspace.criteriaPacks[0].criteria[0],{...c,notes:"Edited"});assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});

import {saveCriterionManualValidationDraft} from "../account-sync/destination/account-draft.mjs";
test("manual confirmation protects historical and automatic results and locks assignments until reopened",async()=>{
 const f=fixture();f.imported[0].payload.status="active";f.rows[0].payload.status="active";
 const c={id:"c",notes:"Original",status:"not_started",assignedAnimeIds:[],candidateAnimeIds:[33,43],validationMode:"manual",validationResult:null};
 const done={id:"done",notes:"Historical",status:"completed",assignedAnimeIds:[99],validationMode:"manual",validationResult:{status:"passed",manualConfirmed:true}};
 const automatic={id:"auto",notes:"Automatic",status:"in_progress",assignedAnimeIds:[77],validationMode:"automatic",validationResult:null};
 const pack={collection:"criteriaPacks",id:"p",payload:{id:"p",challengeId:"a",criteria:[c,done,automatic]}};
 f.imported.push(pack);f.rows.push({...structuredClone(pack),sequence:3,revision:1,deletedAt:null});
 const group=f.preview.groups.find(g=>g.collection==="criteriaPacks");group.rows=[pack];group.count=1;
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 for(const id of ["c","done","auto"])await assert.rejects(saveCriterionManualValidationDraft({client:f.client,packId:"p",id,confirmed:true,expectedRevision:0}),/protected/);
 await saveCriterionAssignmentsDraft({client:f.client,packId:"p",id:"c",ids:[33],expectedRevision:0});
 const confirmed=await saveCriterionManualValidationDraft({client:f.client,packId:"p",id:"c",confirmed:true,expectedRevision:1});
 const items=confirmed.projection.workspace.criteriaPacks[0].criteria;
 assert.equal(confirmed.revision,2);assert.equal(items[0].status,"completed");assert.equal(items[0].validationResult.manualConfirmed,true);assert.deepEqual(items[0].assignedAnimeIds,[33]);assert.deepEqual(items[1],done);assert.deepEqual(items[2],automatic);
 assert.equal((await saveCriterionManualValidationDraft({client:f.client,packId:"p",id:"c",confirmed:false,expectedRevision:1})).conflict,true);
 await assert.rejects(saveCriterionAssignmentsDraft({client:f.client,packId:"p",id:"c",ids:[43],expectedRevision:2}),/protected/);
 const reopened=await saveCriterionManualValidationDraft({client:f.client,packId:"p",id:"c",confirmed:false,expectedRevision:2});
 assert.equal(reopened.revision,3);assert.equal(reopened.projection.workspace.criteriaPacks[0].criteria[0].status,"in_progress");assert.equal(reopened.projection.workspace.criteriaPacks[0].criteria[0].validationResult,null);assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});

import {saveCriterionRuleValidationDraft} from "../account-sync/destination/account-draft.mjs";
test("snapshot rule validation is reversible, distinguishes missing data and requires mixed confirmation",async()=>{
 const f=fixture();f.imported[0].payload.status="active";f.rows[0].payload.status="active";
 const rule={id:"rule",combinator:"AND",conditions:[{id:"year",field:"animeYear",operator:"equals",value:1998}]};
 const c={id:"c",title:"1998",notes:"",status:"in_progress",assignedAnimeIds:[33],validationMode:"mixed",automaticRule:rule,validationResult:null};
 const missing={...c,id:"missing",assignedAnimeIds:[43],validationMode:"automatic"};
 const done={...c,id:"done",assignedAnimeIds:[99],status:"completed",validationResult:{status:"passed"}};
 const pack={collection:"criteriaPacks",id:"p",payload:{id:"p",challengeId:"a",criteria:[c,missing,done]}},anime={collection:"externalEntries",id:"33",payload:{node:{id:33,title:"Example",start_date:"1998-01-01"}}};
 f.imported.push(pack,anime);f.rows.push(...[pack,anime].map((r,i)=>({...structuredClone(r),sequence:i+3,revision:1,deletedAt:null})));
 for(const r of [pack,anime]){const group=f.preview.groups.find(g=>g.collection===r.collection);group.rows=[r];group.count=1;}
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 const save=(id,evaluate,manualConfirmed,expectedRevision)=>saveCriterionRuleValidationDraft({client:f.client,packId:"p",id,evaluate,manualConfirmed,expectedRevision});
 await assert.rejects(save("done",true,true,0),/protected/);
 const pending=await save("c",true,false,0);assert.equal(pending.projection.workspace.criteriaPacks[0].criteria[0].validationResult.status,"pending");
 const passed=await save("c",true,true,1);assert.equal(passed.projection.workspace.criteriaPacks[0].criteria[0].status,"completed");
 assert.equal((await save("c",false,false,1)).conflict,true);
 const unknown=await save("missing",true,false,2);assert.equal(unknown.projection.workspace.criteriaPacks[0].criteria[1].validationResult.status,"pending");
 const reopened=await save("c",false,false,3);assert.deepEqual(reopened.projection.workspace.criteriaPacks[0].criteria[0],c);assert.deepEqual(reopened.projection.workspace.criteriaPacks[0].criteria[2],done);assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});

import {createFeedTextDraft} from "../account-sync/destination/account-draft.mjs";
test("new private Feed drafts preserve imported data and enforce revision and visibility",async()=>{
 const f=fixture();await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 const result=await createFeedTextDraft({client:f.client,text:"New private post",expectedRevision:0});
 assert.equal(result.revision,1);assert.equal(result.projection.recordCount,2);
 const post=result.projection.sections.feedPosts[0];assert.equal(post.payload.visibility,"private");assert.equal(post.payload.draft,true);assert.equal(post.payload.text,"New private post");
 assert.equal((await createFeedTextDraft({client:f.client,text:"Stale",expectedRevision:0})).conflict,true);
 await assert.rejects(createFeedTextDraft({client:f.client,text:" ",expectedRevision:1}),/Invalid/);
 const updated=await saveFeedTextDraft({client:f.client,id:post.id,text:"Edited",expectedRevision:1});
 assert.equal(updated.projection.sections.feedPosts[0].payload.text,"Edited");assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
 const state=await readAccountWithOrder(f.client);state.draft.payload.newFeedDrafts[0].visibility="public";
 assert.throws(()=>projectDraft(state),/Invalid private feed draft/);
});

import {createWorkspaceSession} from "../account-sync/destination/account-session.mjs";
test("one account unlock serves multiple sections with one revision and no original record changes",async()=>{
 const f=fixture();await saveVerifiedOrder(f);const original=structuredClone(f.imported);
 let revision=0,unlocks=0,keyLocks=0,recordLocks=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 f.client.lock=()=>{recordLocks++};
 const session=createWorkspaceSession({keys:{async unlock(code){assert.equal(code,"test-code");unlocks++;return {};},lock(){keyLocks++;}},openRecords:()=>f.client,draftEditsEnabled:true});
 await assert.rejects(session.refresh(),/not unlocked/);
 assert.equal((await session.unlock("test-code")).revision,0);
 assert.equal((await session.edit("challengeName",{id:"a",name:"New A",expectedRevision:0})).revision,1);
 const result=await session.edit("createFeed",{text:"New draft",expectedRevision:1});
 assert.equal(result.revision,2);assert.equal(result.projection.workspace.challenges.find(c=>c.id==="a").name,"New A");
 assert.equal(result.projection.workspace.feedPosts[0].text,"New draft");assert.equal(unlocks,1);
 assert.equal((await session.edit("challengeName",{id:"b",name:"Stale",expectedRevision:1})).conflict,true);
 await assert.rejects(session.edit("challengeName",{id:"b",name:"Blocked",expectedRevision:2}),/unavailable/);
 assert.equal((await session.refresh()).revision,2);
 assert.equal((await session.edit("challengeName",{id:"b",name:"New B",expectedRevision:2})).revision,3);
 assert.deepEqual((await readAccountWithOrder(f.client)).imported,original);
 session.lock();assert.equal(keyLocks,1);assert.equal(recordLocks,1);
 await assert.rejects(session.refresh(),/locked/);await assert.rejects(session.edit("createFeed",{text:"No",expectedRevision:3}),/locked/);
});
test("account session refuses mutation without capability and discards late unlock after lock",async()=>{
 const f=fixture();await saveVerifiedOrder(f);f.client.lock=()=>{};
 const keys={unlock:async()=>({}),lock(){}};
 const view=createWorkspaceSession({keys,openRecords:()=>f.client,draftEditsEnabled:false});
 await view.unlock("code");await assert.rejects(view.edit("challengeName",{id:"a",name:"No",expectedRevision:0}),/unavailable/);view.lock();
 let release,opened=0;const waiting=createWorkspaceSession({keys:{unlock:()=>new Promise(resolve=>{release=resolve}),lock(){}},openRecords:()=>{opened++;return f.client},draftEditsEnabled:true});
 const unlock=waiting.unlock("code");waiting.lock();release({});await assert.rejects(unlock,/locked/);assert.equal(opened,0);
});

import {saveSeasonalOverrideDraft} from "../account-sync/destination/account-draft.mjs";
test("full planner edits add, change and remove selections without changing the imported snapshot",async()=>{
 const f=fixture(),id="2027-winter-42";
 const entry={anime:{id:42,title:"Anime",cover:"",type:"TV",episodes:12,studios:"",source:"",synopsis:"",date:"",genres:""},choice:"planning",year:2027,season:"winter"};
 const original={collection:"seasonalPlanner",id,payload:{value:entry}};
 f.imported.push(original);f.rows.push({...structuredClone(original),sequence:3,revision:1,deletedAt:null});
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 await saveSeasonalChoiceDraft({client:f.client,id,choice:"considering",expectedRevision:0});
 let result=await saveSeasonalOverrideDraft({client:f.client,id,value:null,expectedRevision:1});
 assert.equal(result.revision,2);assert.equal(result.projection.workspace.seasonalPlanner[id],undefined);
 const added={...entry,anime:{...entry.anime,id:43}},other="2027-winter-43";
 result=await saveSeasonalOverrideDraft({client:f.client,id:other,value:added,expectedRevision:2});
 assert.deepEqual(result.projection.workspace.seasonalPlanner[other],added);
 result=await saveSeasonalChoiceDraft({client:f.client,id:other,choice:"skipping",expectedRevision:3});
 assert.equal(result.projection.workspace.seasonalPlanner[other].choice,"skipping");
 assert.equal((await saveSeasonalOverrideDraft({client:f.client,id,value:entry,expectedRevision:3})).conflict,true);
 await assert.rejects(saveSeasonalOverrideDraft({client:f.client,id:other,value:{...added,anime:{...added.anime,cover:"https://example.org/private"}},expectedRevision:4}),/Invalid/);
 result=await saveSeasonalOverrideDraft({client:f.client,id,value:{...entry,choice:"considering"},expectedRevision:4});
 assert.deepEqual(result.projection.workspace.seasonalPlanner[id],{...entry,choice:"considering"});
 assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});

import {saveStackOverrideDraft} from "../account-sync/destination/account-draft.mjs";
test("account Stack CRUD preserves baseline, order, completion and other draft edits",async()=>{
 const f=fixture(),id="11111111-1111-4111-8111-111111111111",newId="22222222-2222-4222-8222-222222222222";
 const a={id:1,title:"One",image:"",note:"Original",completed:true},b={id:2,title:"Two",image:"",note:"",completed:false};
 const entry={id,title:"Original",description:"Notes",items:[a,b],cover:1,published:true};
 const row={collection:"stacks",id,payload:{value:entry}};
 f.imported.push(row);f.rows.push({...structuredClone(row),sequence:3,revision:1,deletedAt:null});
 const group=f.preview.groups.find(g=>g.collection==="stacks");group.rows=[row];group.count=1;
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 await saveChallengeNameDraft({client:f.client,id:"a",name:"Changed A",expectedRevision:0});
 await saveStackMetadataDraft({client:f.client,id,title:"Renamed",description:"Notes",expectedRevision:1});
 const revised={...entry,title:"Renamed",items:[b,{...a,note:"Updated"}]};
 let result=await saveStackOverrideDraft({client:f.client,id,value:revised,expectedRevision:2});
 assert.deepEqual(result.projection.workspace.stacks,[revised]);assert.equal(result.projection.workspace.challenges.find(x=>x.id==="a").name,"Changed A");
 const added={id:newId,title:"New Stack",description:"",items:[]};
 result=await saveStackOverrideDraft({client:f.client,id:newId,value:added,expectedRevision:3});
 assert.deepEqual(result.projection.workspace.stacks,[revised,added]);
 result=await saveStackMetadataDraft({client:f.client,id:newId,title:"New title",description:"",expectedRevision:4});
 assert.equal(result.projection.workspace.stacks[1].title,"New title");
 assert.equal((await saveStackOverrideDraft({client:f.client,id,value:null,expectedRevision:4})).conflict,true);
 await assert.rejects(saveStackOverrideDraft({client:f.client,id,value:{...revised,items:[a,a]},expectedRevision:5}),/Invalid/);
 await assert.rejects(saveStackOverrideDraft({client:f.client,id,value:{...revised,items:[{...a,image:"https://example.org/private"}],cover:1},expectedRevision:5}),/Invalid/);
 result=await saveStackOverrideDraft({client:f.client,id,value:null,expectedRevision:5});
 assert.equal(result.projection.workspace.stacks.length,1);
 assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
 result=await saveStackOverrideDraft({client:f.client,id,value:revised,expectedRevision:6});
 assert.deepEqual(result.projection.workspace.stacks,[revised,{...added,title:"New title"}]);
});

import {saveAccountFeedDraft} from "../account-sync/destination/account-draft.mjs";
import {projectComposerDrafts} from "../account-sync/destination/original-feed.mjs";
test("original composer creates, edits and deletes full private drafts while protecting public posts",async()=>{
 const f=fixture();await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 const id="private-feed:11111111-1111-4111-8111-111111111111";
 const value={id,text:"New draft",createdAt:"2027-01-01T00:00:00.000Z",visibility:"private",draft:true,spoiler:false,tags:["anime"],animeId:42,animeTitle:"Anime",episode:1,media:{kind:"video",url:"https://www.youtube.com/watch?v=abcdefghijk"}};
 let result=await saveAccountFeedDraft({client:f.client,id,value,expectedRevision:0});
 assert.deepEqual(projectComposerDrafts(result).posts,[value]);
 await assert.rejects(saveAccountFeedDraft({client:f.client,id,value:{...value,visibility:"public"},expectedRevision:1}),/Invalid/);
 await assert.rejects(saveAccountFeedDraft({client:f.client,id,value:{...value,media:{kind:"image",url:"javascript:alert(1)"}},expectedRevision:1}),/Invalid/);
 assert.equal((await saveAccountFeedDraft({client:f.client,id,value:null,expectedRevision:0})).conflict,true);
 result=await saveFeedTextDraft({client:f.client,id,text:"Updated draft",expectedRevision:1});
 assert.deepEqual(projectComposerDrafts(result).posts,[{...value,text:"Updated draft"}]);
 result=await saveAccountFeedDraft({client:f.client,id,value:null,expectedRevision:2});
 assert.deepEqual(projectComposerDrafts(result).posts,[]);
 assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});
test("composer projection does not expose public posts or erase unsupported imported drafts",()=>{
 const snapshot={projection:{readOnly:true,sections:{feedPosts:[{id:"public",payload:{id:"public",text:"Public",visibility:"public",draft:false}},{id:"cloud",payload:{id:"cloud",draft:true,visibility:"private",media:{kind:"cloudinary",publicId:"legacy"}}}]}}};
 assert.deepEqual(projectComposerDrafts(snapshot),{posts:[],protectedCount:1});
});

import {createAccountChallengeDraft as createNewChallenge} from "../account-sync/destination/account-draft.mjs";
import * as draftOps from "../account-sync/destination/account-draft.mjs";
test("new challenge keeps original digest and order, supports edits and rejects stale or malformed creation",async()=>{
 const f=fixture();await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 const id="custom-11111111-1111-4111-8111-111111111111",input={client:f.client,id,name:"New challenge",kind:"annual",year:2027,description:"Description",criteria:[{title:"Watch a film",difficulty:"easy"},{title:"Watch an OVA",difficulty:"hard"}]};
 await draftOps.saveChallengeOrderDraft({client:f.client,ids:["a","b"],expectedRevision:0});
 const created=await createNewChallenge({...input,expectedRevision:1});
 assert.equal(created.ok,true);assert.deepEqual(created.projection.workspace.challenges.map(c=>c.id),["a","b",id]);assert.equal(created.projection.workspace.criteriaPacks[0].criteria.length,2);
 assert.equal((await createNewChallenge({...input,expectedRevision:1})).conflict,true);
 await assert.rejects(createNewChallenge({...input,expectedRevision:2}),/already exists/);
 await assert.rejects(createNewChallenge({...input,id:"bad",expectedRevision:2}),/Invalid/);
 await draftOps.saveChallengeNameDraft({client:f.client,id,name:"Renamed",expectedRevision:2});
 await draftOps.saveCriterionNotesDraft({client:f.client,packId:id+"-pack",id:id+"-c-1",notes:"Private note",expectedRevision:3});
 await draftOps.saveCriterionAssignmentsDraft({client:f.client,packId:id+"-pack",id:id+"-c-1",ids:[1],expectedRevision:4});
 const confirmed=await draftOps.saveCriterionManualValidationDraft({client:f.client,packId:id+"-pack",id:id+"-c-1",confirmed:true,expectedRevision:5});
 assert.equal(confirmed.projection.workspace.criteriaPacks[0].criteria[0].status,"completed");
 assert.equal(confirmed.projection.workspace.criteriaPacks[0].criteria[0].notes,"Private note");
 assert.equal(confirmed.projection.workspace.challenges.find(c=>c.id===id).name,"Renamed");
 assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});


import {saveChallengeManagementDraft} from "../account-sync/destination/account-draft.mjs";
test("challenge management preserves originals, supports rename, private removal and restore with revision checks",async()=>{
 const f=fixture();await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 const updated=await saveChallengeManagementDraft({client:f.client,id:"a",name:"Edited A",description:"New description",expectedRevision:0});
 assert.equal(updated.ok,true);assert.equal(updated.projection.workspace.challenges.find(c=>c.id==="a").description,"New description");
 assert.equal(updated.projection.workspace.challenges.find(c=>c.id==="a").name,"Edited A");
 const removed=await saveChallengeManagementDraft({client:f.client,id:"a",archived:true,expectedRevision:1});
 assert.equal(removed.projection.workspace.challenges.find(c=>c.id==="a").accountArchived,true);
 assert.equal((await saveChallengeManagementDraft({client:f.client,id:"a",archived:false,expectedRevision:1})).conflict,true);
 const restored=await saveChallengeManagementDraft({client:f.client,id:"a",archived:false,expectedRevision:2});
 assert.equal(restored.projection.workspace.challenges.find(c=>c.id==="a").accountArchived,undefined);
 assert.equal(restored.projection.workspace.challenges.find(c=>c.id==="a").name,"Edited A");
 assert.equal(restored.projection.workspace.challenges.find(c=>c.id==="b").name,"B");
 assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});


import {saveFavoriteYearDraft} from "../account-sync/destination/account-draft.mjs";
test("favorite years are saved independently without modifying imported records",async()=>{
 const f=fixture();await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 const value={candidateIds:[1,2],winnerId:2};
 const first=await saveFavoriteYearDraft({client:f.client,year:2025,value,expectedRevision:0});
 assert.deepEqual(first.projection.workspace.favorites["2025"],value);
 assert.equal((await saveFavoriteYearDraft({client:f.client,year:2026,value,expectedRevision:0})).conflict,true);
 await assert.rejects(saveFavoriteYearDraft({client:f.client,year:2026,value:{candidateIds:[1],winnerId:2},expectedRevision:1}),/Invalid/);
 const second=await saveFavoriteYearDraft({client:f.client,year:2026,value:{candidateIds:[3],winnerId:null},expectedRevision:1});
 assert.deepEqual(second.projection.workspace.favorites,{"2025":value,"2026":{candidateIds:[3],winnerId:null}});
 assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});


import {saveFavoriteYearsDraft} from "../account-sync/destination/account-draft.mjs";
test("favorite batch saves several years with one encrypted write and retains prior choices",async()=>{
 const f=fixture();await saveVerifiedOrder(f);let revision=0,writes=0,scans=0;
 const changes=f.client.changes;
 f.client.changes=async input=>{assert.equal(input.limit,50);scans++;return changes(input);};
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};writes++;f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 const edits=[{year:2025,value:{candidateIds:[1,2],winnerId:2}},{year:2026,value:{candidateIds:[2,3],winnerId:2}}];
 const saved=await saveFavoriteYearsDraft({client:f.client,edits,expectedRevision:0});
 assert.equal(saved.revision,1);assert.equal(writes,1);assert.equal(scans,2);
 assert.deepEqual(saved.projection.workspace.favorites,{"2025":edits[0].value,"2026":edits[1].value});
 assert.equal((await saveFavoriteYearsDraft({client:f.client,edits,expectedRevision:0})).conflict,true);
 await assert.rejects(saveFavoriteYearsDraft({client:f.client,edits:[edits[0],edits[0]],expectedRevision:1}),/Invalid/);
 const next=await saveFavoriteYearsDraft({client:f.client,edits:[{year:2025,value:{candidateIds:[],winnerId:null}}],expectedRevision:1});
 assert.deepEqual(next.projection.workspace.favorites,{"2025":{candidateIds:[],winnerId:null},"2026":edits[1].value});
 assert.equal(writes,2);
 assert.deepEqual((await readAccountWithOrder(f.client,{pageSize:50})).imported,f.imported);
});

import {selectNinetiesCriterionDraft} from "../account-sync/destination/account-draft.mjs";
import {NINETIES_CRITERIA} from "../src/ninetyCatalogue.mjs";
test("official optional criteria are selected and assigned atomically without changing completed originals",async()=>{
 const f=fixture();
 const challenge={collection:"challenges",id:"90s-decade",payload:{id:"90s-decade",name:"90s",status:"active"}};
 const criteria=NINETIES_CRITERIA.slice(0,14).map(k=>({id:"90s-"+k.id,title:k.title,order:k.id-1,notes:"",difficulty:["easy"],assignedAnimeIds:[1000+k.id],status:"completed",validationResult:{status:"passed"}}));
 const pack={collection:"criteriaPacks",id:"90s-easy",payload:{id:"90s-easy",challengeId:"90s-decade",title:"90's Decade — Easy",source:"official_90s_catalog",criteria}};
 for(const record of [challenge,pack]){f.imported.push(record);f.rows.push({...structuredClone(record),sequence:f.rows.length+1,revision:1,deletedAt:null});const group=f.preview.groups.find(g=>g.collection===record.collection);group.rows.push(record);group.count++;}
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 const select=(criterionId,ids,expectedRevision=0,level="easy")=>selectNinetiesCriterionDraft({client:f.client,level,criterionId,ids,expectedRevision});
 await assert.rejects(select(999,[43]),/Unknown official/);
 await assert.rejects(select(15,[1001]),/Duplicate anime/);
 assert.equal(revision,0);
 const saved=await select(15,[43]);assert.equal(saved.ok,true);
 const selected=saved.projection.workspace.criteriaPacks.find(p=>p.id==="90s-easy").criteria;
 assert.deepEqual(selected.slice(0,14),criteria);assert.equal(selected.length,15);
 assert.deepEqual(selected.at(-1).assignedAnimeIds,[43]);assert.equal(selected.at(-1).status,"in_progress");
 await assert.rejects(select(16,[44],1),/Difficulty full/);
 assert.equal((await select(16,[44],0)).conflict,true);
 const medium=await select(8,[44],1,"medium");assert.equal(medium.ok,true);
 assert.deepEqual(medium.projection.workspace.criteriaPacks.find(p=>p.id==="90s-medium").criteria[0].assignedAnimeIds,[44]);
 assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});

import {importSeasonalChoicesDraft} from "../account-sync/destination/account-draft.mjs";
test("seasonal recovery imports missing browser choices atomically and preserves existing account selections",async()=>{
 const f=fixture(),entry=(id,choice)=>({choice,year:2027,season:"winter",anime:{id,title:"Anime "+id,cover:"",type:"TV",episodes:12,studios:"",source:"",synopsis:"",date:"",genres:""}});
 const original={collection:"seasonalPlanner",id:"2027-winter-3",payload:{value:entry(3,"planning")}};
 f.imported.push(original);f.rows.push({...structuredClone(original),sequence:3,revision:1,deletedAt:null});
 await saveVerifiedOrder(f);let revision=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 await saveChallengeNameDraft({client:f.client,id:"a",name:"Changed A",expectedRevision:0});
 const selections={"2027-winter-3":entry(3,"skipping"),"2027-winter-4":entry(4,"considering"),"2027-winter-5":entry(5,"planning")};
 assert.equal((await importSeasonalChoicesDraft({client:f.client,selections,expectedRevision:0})).conflict,true);
 await assert.rejects(importSeasonalChoicesDraft({client:f.client,selections:{bad:entry(4,"planning")},expectedRevision:1}),/Invalid/);
 const result=await importSeasonalChoicesDraft({client:f.client,selections,expectedRevision:1});
 assert.equal(result.revision,2);
 assert.deepEqual(result.projection.workspace.seasonalPlanner,{"2027-winter-3":entry(3,"planning"),"2027-winter-4":entry(4,"considering"),"2027-winter-5":entry(5,"planning")});
 assert.equal(result.projection.workspace.challenges.find(c=>c.id==="a").name,"Changed A");
 assert.equal((await importSeasonalChoicesDraft({client:f.client,selections,expectedRevision:2})).unchanged,true);
 assert.equal(revision,2);assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});

import {saveSeasonalBatchDraft} from "../account-sync/destination/account-draft.mjs";
test("batching planner changes preserves other selections, supports removal and detects stale revisions",async()=>{
 const f=fixture(),entry=(id,choice)=>({anime:{id,title:"Anime "+id,cover:"",type:"TV",episodes:12,studios:"",source:"",synopsis:"",date:"",genres:""},choice,year:2027,season:"winter"});
 const first="2027-winter-42",second="2027-winter-43",third="2027-winter-44";
 const original={collection:"seasonalPlanner",id:first,payload:{value:entry(42,"planning")}};
 f.imported.push(original);f.rows.push({...structuredClone(original),sequence:3,revision:1,deletedAt:null});
 await saveVerifiedOrder(f);let revision=0,writes=0;
 f.client.saveDraft=async(expected,payload)=>{if(expected!==revision)return {ok:false,conflict:true};writes++;f.rows.push({collection:"settings",id:"account:workspace-draft:v1",payload:structuredClone(payload),sequence:f.rows.length+1,revision:++revision,deletedAt:null});return {ok:true,revision};};
 let result=await saveSeasonalBatchDraft({client:f.client,changes:{[first]:null,[second]:entry(43,"skipping"),[third]:entry(44,"considering")},expectedRevision:0});
 assert.equal(writes,1);assert.equal(result.revision,1);
 assert.deepEqual(result.projection.workspace.seasonalPlanner,{[second]:entry(43,"skipping"),[third]:entry(44,"considering")});
 assert.equal((await saveSeasonalBatchDraft({client:f.client,changes:{[second]:null},expectedRevision:0})).conflict,true);
 await assert.rejects(saveSeasonalBatchDraft({client:f.client,changes:{bad:null,[third]:null},expectedRevision:1}),/Invalid/);
 assert.equal(writes,1);
 result=await saveSeasonalBatchDraft({client:f.client,changes:{[first]:entry(42,"planning"),[second]:null},expectedRevision:1});
 assert.equal(writes,2);assert.deepEqual(result.projection.workspace.seasonalPlanner,{[first]:entry(42,"planning"),[third]:entry(44,"considering")});
 assert.ok((await saveSeasonalBatchDraft({client:f.client,changes:{[first]:entry(42,"planning")},expectedRevision:2})).unchanged);
 assert.deepEqual((await readAccountWithOrder(f.client)).imported,f.imported);
});
