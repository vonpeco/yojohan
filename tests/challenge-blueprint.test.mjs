import test from "node:test";
import assert from "node:assert/strict";
import {parseBlueprint,validateBlueprint} from "../account-sync/destination/challenge-blueprint.mjs";
import {projectDraft} from "../account-sync/destination/account-draft.mjs";
import {projectOriginalChallenges} from "../account-sync/destination/original-challenges.mjs";
const criterion={title:"Watch a film",sourceText:"Watch a film from the 1990s",validationMode:"manual",automaticRule:null,manualInstructions:"Check the decade"};
const blueprint={version:1,name:"Custom",kind:"permanent",description:"",rules:"No repeats",warnings:["Review exceptions"],groups:[{name:"Mini-game: Cinema",target:1,criteria:[criterion,{...criterion,title:"Watch another film"}]},{name:"Bonus round",target:1,criteria:[criterion]}]};
test("arbitrary category names, optional goals and source text survive projection without changing the original account",()=>{
 const id="custom-11111111-1111-4111-8111-111111111111";
 assert.deepEqual(parseBlueprint(JSON.stringify(blueprint)),blueprint);
 const base={metadata:{sha256:"digest"},projection:{readOnly:true,sections:{challenges:[],criteriaPacks:[],stacks:[],feedPosts:[],askPeco:[]},workspace:{seasonalPlanner:{},externalEntries:[]}}};
 const before=structuredClone(base);
 const result=projectDraft({...base,draft:{revision:1,payload:{format:"yojohan-account-draft",version:1,baseSha256:"digest",challengeNames:[],newChallenges:[{id,createdAt:"2027-01-01T00:00:00.000Z",blueprint}]}}});
 const card=projectOriginalChallenges(result,[]).challenges[0];
 assert.deepEqual(card.categories.map(c=>[c.name,c.target,c.criteria.length]),[["Mini-game: Cinema",1,2],["Bonus round",1,1]]);
 assert.equal(card.categories[0].criteria[0].edit.manualInstructions,criterion.manualInstructions);
 assert.equal(card.rules,blueprint.rules);
 assert.deepEqual(base,before);
});
test("rejects missing rules, impossible goals, duplicate categories, injected properties and invalid rule fields",()=>{
 for(const bad of [{...blueprint,rules:undefined},{...blueprint,groups:[{...blueprint.groups[0],target:3}]},{...blueprint,groups:[blueprint.groups[0],blueprint.groups[0]]},{...blueprint,privateKey:"secret"},{...blueprint,groups:[{name:"A",target:1,criteria:[{...criterion,validationMode:"automatic",automaticRule:{combinator:"AND",conditions:[{field:"unknown",operator:"equals",value:1}]}}]}]}])assert.throws(()=>validateBlueprint(bad));
});


test("removed challenges stay hidden even with a public copy; restore preserves the original criteria",()=>{
 const id="custom-11111111-1111-4111-8111-111111111111";
 const base={metadata:{sha256:"digest"},projection:{readOnly:true,sections:{challenges:[],criteriaPacks:[],stacks:[],feedPosts:[],askPeco:[]},workspace:{seasonalPlanner:{},externalEntries:[]}}};
 const payload={format:"yojohan-account-draft",version:1,baseSha256:"digest",challengeNames:[],newChallenges:[{id,createdAt:"2027-01-01T00:00:00.000Z",blueprint}]};
 const original=projectDraft({...base,draft:{revision:1,payload}});
 const published=projectOriginalChallenges(original,[]).challenges;
 const removed=projectDraft({...base,draft:{revision:2,payload:{...payload,challengeManagement:[{id,archived:true}]}}});
 assert.deepEqual(projectOriginalChallenges(removed,published).challenges,[]);
 assert.deepEqual(removed.projection.workspace.criteriaPacks,original.projection.workspace.criteriaPacks);
 const restored=projectDraft({...base,draft:{revision:3,payload:{...payload,challengeManagement:[{id,archived:false,description:"Edited",rules:"Edited rules"}]}}});
 const card=projectOriginalChallenges(restored,published).challenges[0];
 assert.equal(card.description,"Edited");assert.equal(card.rules,"Edited rules");
 assert.deepEqual(card.categories,published[0].categories);
});
