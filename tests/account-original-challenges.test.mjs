import test from "node:test";
import assert from "node:assert/strict";
import {projectOriginalChallenges} from "../account-sync/destination/original-challenges.mjs";
const criterion={id:"criterion-1",title:"Watch an anime",order:1,notes:"Note",group:"Main",difficulty:["easy"],assignedAnimeIds:[1],status:"in_progress",validationMode:"manual",validationResult:null};
const historic={id:"2025",name:"AWC 2025",year:2025,categories:[{id:"history",name:"Main",criteria:[{id:"old",title:"Completed",order:1,status:"completed",startDate:"2025-01-01",finishDate:"2025-02-01",anime:[]}]}]};
function fixture(){return {revision:2,projection:{readOnly:true,workspace:{challenges:[{id:"2027",name:"AWC 2027",status:"active",year:2027},{id:"2025",name:"Archived",status:"completed",year:2025}],criteriaPacks:[{id:"pack",challengeId:"2027",source:"custom",criteria:[structuredClone(criterion)]}],externalEntries:[{node:{id:1,title:"Anime",main_picture:{medium:"https://cdn.myanimelist.net/images/anime/1/1.jpg"}}}]}}};}
test("active challenge uses existing categories and verified editing permissions, history remains published",()=>{
 const snapshot=fixture(),before=structuredClone(snapshot);
 const {challenges}=projectOriginalChallenges(snapshot,[historic]);
 assert.equal(challenges[0].editable,true);assert.equal(challenges[0].categories[0].name,"Easy");
 const item=challenges[0].categories[0].criteria[0];assert.equal(item.edit.packId,"pack");assert.equal(item.edit.manual,true);assert.equal(item.anime[0].title,"Anime");
 assert.equal(challenges[1].name,historic.name);assert.equal(challenges[1].editable,undefined);
 assert.equal(challenges[1].categories[0].criteria[0].finishDate,"2025-02-01");
 assert.deepEqual(snapshot,before);
});
test("published criteria not represented in account are not replaced and cannot enable editing",()=>{
 const snapshot=fixture(),published={id:"2027",name:"Current public version",editable:true,categories:[{id:"x",name:"Easy",criteria:[{id:"newer",order:2,title:"Newer",status:"completed",anime:[],edit:{packId:"pack"}}]}]};
 const result=projectOriginalChallenges(snapshot,[published,historic]);
 assert.equal(result.challenges[0].name,published.name);assert.equal(result.challenges[0].editable,undefined);assert.equal(result.challenges[0].categories[0].criteria[0].edit,undefined);
 assert.throws(()=>projectOriginalChallenges({},[]),/Verified/);
});
test("previously validated criteria remain protected while new manual confirmations can reopen",()=>{
 const snapshot=fixture();const item=snapshot.projection.workspace.criteriaPacks[0].criteria[0];item.status="completed";item.validationResult={status:"passed"};snapshot.projection.privateManualConfirmations=[{packId:"pack",id:item.id}];
 const edit=projectOriginalChallenges(snapshot,[]).challenges[0].categories[0].criteria[0].edit;
 assert.equal(edit.assignable,false);assert.equal(edit.manual,false);assert.equal(edit.reopenManual,true);
});
