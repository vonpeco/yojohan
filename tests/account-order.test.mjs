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
