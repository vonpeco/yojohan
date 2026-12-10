import test from "node:test";
import assert from "node:assert/strict";
import {protectedAttachments,readProtectedAttachment} from "../account-sync/destination/login/protected-media.mjs";
import {deriveWorkspaceAuthKey,signWorkspaceUpdate} from "../src/cloudSync.js";
const id="a".repeat(32),secret="b".repeat(64);
const image={kind:"cloudinary",mediaId:"feed/"+id+"/12345678-1234-1234-1234-123456789abc",format:"png"};
const location={origin:"https://vonpeco.github.io",pathname:"/yojohan/account/"};
const storage={getItem(k){assert.equal(k,"awc2027-vonpeco-workspace-v1");return JSON.stringify({syncCode:id+"."+secret});}};
const png=Uint8Array.from([137,80,78,71,13,10,26,10]);
test("valid protected references are deduplicated without mutating imported records",()=>{
 const post={media:image,cloudGallery:[image,{...image,format:"svg"},{...image,mediaId:"../unsafe"}]};
 const original=structuredClone(post);assert.deepEqual(protectedAttachments(post),[image]);assert.deepEqual(post,original);
});
test("authenticated read is fixed to owner workspace, read action and approved origin",async()=>{
 let count=0;
 const request=async(url,opts)=>{
  count++;assert.equal(url,"https://vonpeco-challenges-sync.madcapsoru.workers.dev/api/media?id="+id);
  assert.equal(opts.method,"POST");assert.equal(opts.credentials,"omit");assert.equal(opts.redirect,"error");assert.equal(opts.referrerPolicy,"no-referrer");
  const {auth,updatedAt,...payload}=JSON.parse(opts.body);assert.deepEqual(payload,{action:"read",data:image});
  assert.equal(auth,await signWorkspaceUpdate(await deriveWorkspaceAuthKey(secret),0,{updatedAt,iv:"media:"+id,ciphertext:JSON.stringify(payload)}));
  assert.ok(!opts.body.includes(secret));return new Response(png,{headers:{"content-type":"image/png"}});
 };
 const blob=await readProtectedAttachment(image,{location,storage,request});assert.equal(blob.type,"image/png");assert.deepEqual(new Uint8Array(await blob.arrayBuffer()),png);
 await assert.rejects(readProtectedAttachment({...image,mediaId:image.mediaId.replace(id,"c".repeat(32))},{location,storage,request}));
 await assert.rejects(readProtectedAttachment(image,{location:{...location,origin:"https://example.org"},storage,request}));
 assert.equal(count,1);
});
test("rejects wrong content type, invalid signature, oversized response and missing legacy key",async()=>{
 for(const response of [new Response(png,{headers:{"content-type":"text/html"}}),new Response("invalid",{headers:{"content-type":"image/png"}}),new Response(new Uint8Array(5*1024*1024+1),{headers:{"content-type":"image/png"}})]){
  await assert.rejects(readProtectedAttachment(image,{location,storage,request:async()=>response}));
 }
 await assert.rejects(readProtectedAttachment(image,{location,storage:{getItem:()=>null},request:async()=>assert.fail("No request permitted")}));
});
