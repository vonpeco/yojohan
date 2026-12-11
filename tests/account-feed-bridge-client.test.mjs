import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {validAccountFeedDraft} from "../account-sync/destination/account-draft.mjs";
const code=ts.transpileModule(readFileSync(new URL("../src/accountFeedBridge.ts",import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {createAccountFeedBridge,publicFeedPost}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const id="private-feed:11111111-1111-4111-8111-111111111111";
const draft={id,text:"Test",createdAt:"2026-12-11T00:00:00.000Z",visibility:"private",draft:true,spoiler:false,media:{kind:"cloudinary",mediaId:"feed/"+"a".repeat(32)+"/11111111-1111-4111-8111-111111111111",format:"jpg"}};
test("cloud references persist privately and public retry uses the same ID and canonical data",()=>{
 assert.equal(validAccountFeedDraft(id,draft),true);
 assert.equal(validAccountFeedDraft(id,{...draft,media:{...draft.media,mediaId:"not-a-reference"}}),false);
 const p=publicFeedPost(draft);
 assert.equal(p.id,id.slice(13));assert.equal(p.visibility,"public");assert.equal(p.draft,false);
 assert.equal(JSON.stringify(p),JSON.stringify(publicFeedPost(Object.fromEntries(Object.entries(draft).reverse()))));
 assert.equal(draft.visibility,"private");
});
test("authenticated bridge refuses absent capability and mismatched public confirmation",async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 const bridge=createAccountFeedBridge(async()=>"test-token");
 let response=Response.json({ok:true,feed:false,media:true});
 globalThis.fetch=async(url,options)=>{
  assert.equal(url,"https://vonpeco-challenges-sync.madcapsoru.workers.dev/api/account-publication");
  assert.equal(options.headers.Authorization,"Bearer test-token");assert.equal(options.credentials,"omit");assert.equal(options.redirect,"error");
  return response;
 };
 assert.deepEqual(await bridge.check(),{feed:false,media:false});
 response=Response.json({error:"Disabled"},{status:503});await assert.rejects(bridge.check(),/503/);
 const p=publicFeedPost(draft);
 response=Response.json({ok:true,publication:{challenges:[],feedPosts:[{...p,text:"Different"}]}});
 await assert.rejects(bridge.publish(p),/no confirmada/);
 response=Response.json({ok:true,publication:{challenges:[],feedPosts:[p]}});
 assert.deepEqual((await bridge.publish(p)).feedPosts,[p]);
});
