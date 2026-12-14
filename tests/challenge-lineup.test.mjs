import test from "node:test";
import assert from "node:assert/strict";
import {remainingCatalogue,orderedPublicIds,matchesCriterionFilter} from "../src/challengeLineup.mjs";
test("pending includes every unfinished status but excludes completed",()=>{
 for(const status of ["not_started","in_progress","pending_validation"])assert.equal(matchesCriterionFilter(status,"pending_validation"),true);
 assert.equal(matchesCriterionFilter("completed","pending_validation"),false);
});
test("remaining catalogue excludes selected IDs and matching titles without altering progress",()=>{
 const catalogue=Array.from({length:51},(_,i)=>({id:i+1,title:"Criterion "+(i+1)}));
 const selected=catalogue.slice(0,15).map(k=>({id:"90s-"+k.id,title:k.title,status:"completed"}));
 assert.equal(remainingCatalogue(catalogue,selected).length,36);
 assert.equal(selected.length,15);
 assert.deepEqual(remainingCatalogue(catalogue,[{id:"legacy",title:"criterion 1"}]).map(k=>k.id),catalogue.slice(1).map(k=>k.id));
});
test("public order follows edit order without publishing private items or dropping public-only items",()=>{
 assert.deepEqual(orderedPublicIds(["c","private","b","a"],["a","b","c","public-only"]),["c","b","a","public-only"]);
});
