import test from "node:test";
import assert from "node:assert/strict";
import {compareCutoverRecords} from "../account-sync/destination/cutover-comparison.mjs";
const d=(id,payload,collection="challenges")=>({id,payload,collection});
const l=(recordId,payloads,collection="challenges")=>({recordId,collection,variants:payloads.map(payload=>({payload}))});
test("compares 1076 records without promoting cutover",()=>{const rows=Array.from({length:1076},(_,i)=>d(String(i),{value:i},"dateOverrides"));const plan={conflicts:0,records:rows.map(r=>l(r.id,[r.payload],r.collection))};const result=compareCutoverRecords(rows,plan);assert.equal(result.totals.same,1076);assert.equal(result.recordsMatch,true);assert.equal(result.readyForCutover,false);});
test("distinguishes changed, missing, additional and conflicting data",()=>{const rows=[d("same",{a:1,b:2}),d("changed",{a:[1,2]}),d("dest",{a:1}),d("conflict",{a:1})];const plan={conflicts:1,records:[l("same",[{b:2,a:1}]),l("changed",[{a:[2,1]}]),l("old",[{a:1}]),l("conflict",[{a:1},{a:2}])]};const result=compareCutoverRecords(rows,plan);assert.deepEqual(result.totals,{same:1,changed:1,legacyOnly:1,destinationOnly:1,conflicts:1});assert.equal(result.recordsMatch,false);});
test("rejects duplicate identities and inconsistent conflict count",()=>{assert.throws(()=>compareCutoverRecords([d("a",{}),d("a",{})],{records:[],conflicts:0}));assert.throws(()=>compareCutoverRecords([],{records:[l("a",[{},{}])],conflicts:0}));assert.throws(()=>compareCutoverRecords([],{records:[l("a",[{}]),l("a",[{}])],conflicts:0}));});
