import test from "node:test";
import assert from "node:assert/strict";
import {inventoryFeedMedia,archiveHostedMedia} from "../account-sync/staging/media-backup.mjs";
const workspaceId="a".repeat(32);
const img=n=>({kind:"cloudinary",format:"png",mediaId:"feed/"+workspaceId+"/00000000-0000-4000-8000-"+String(n).padStart(12,"0")});
const posts=feedPosts=>({feedPosts});
const context={workspaceId,local:posts([{id:"draft",draft:true,media:img(1),cloudGallery:[img(2)]},{id:"external",gallery:["https://example.invalid/image.png"]}]),remote:{payload:posts([{id:"private",visibility:"private",media:img(1)}])},publications:[{slug:"vonpeco",publication:posts([{id:"public",media:img(2)}])},{slug:"stacks-example",publication:{stacks:[]}}],recovery:{checkpoints:[{id:1,backup:posts([{id:"old",media:img(3)}])}],recovery:null}};
test("inventory includes draft, private, public, gallery and recovery references with deduplication",()=>{
 const i=inventoryFeedMedia(context);
 assert.equal(i.hosted.length,3);assert.equal(i.hosted[0].references.length,2);assert.equal(i.external.length,1);
 assert.throws(()=>inventoryFeedMedia({...context,local:posts([{id:"bad",media:{...img(1),mediaId:img(1).mediaId.replace(workspaceId,"b".repeat(32))}}])}),/Invalid hosted/);
 assert.throws(()=>inventoryFeedMedia({...context,remote:{payload:{}}}),/unavailable/);
});
test("archive requires provider inventory and includes even unreferenced owned files",async()=>{
 const inventory=inventoryFeedMedia(context);
 const bytes=new Uint8Array([137,80,78,71,13,10,26,10,1]);
 const readImage=async()=>bytes;
 await assert.rejects(archiveHostedMedia({workspaceId,inventory,readImage}),/provider inventory/);
 await assert.rejects(archiveHostedMedia({workspaceId,inventory,providerInventory:{complete:true,assets:[img(1)]},readImage}),/missing/);
 const result=await archiveHostedMedia({workspaceId,inventory,providerInventory:{complete:true,assets:[1,2,3,4].map(img)},readImage});
 assert.equal(result.recordCount,4);
 const saved=JSON.parse(new TextDecoder().decode(result.bytes));
 assert.deepEqual(Buffer.from(saved.images[0].bytes,"base64"),Buffer.from(bytes));
 assert.match(saved.images[0].sha256,/^[a-f0-9]{64}$/);
 await assert.rejects(archiveHostedMedia({workspaceId,inventory,providerInventory:{complete:true,assets:[1,2,3].map(img)},readImage:async()=>new Uint8Array([1,2,3])}),/invalid/);
});
