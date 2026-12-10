import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {projectOriginalFeed,openOriginalFeed} from "../account-sync/destination/original-feed.mjs";
const row={id:"original",payload:{id:"original",text:"Existing post",createdAt:"2026-12-01T00:00:00Z",visibility:"public",animeId:1,episode:4,tags:["anime"],gallery:["https://i.imgur.com/a.jpg","https://example.org/secret.jpg"],cloudGallery:[{kind:"cloudinary",mediaId:"secret"}],syncCode:"legacy-secret"}};
const draft={revision:3,projection:{readOnly:true,sections:{feedPosts:[row]}}};
test("private Feed uses verified projection and never emits legacy credentials, public routes or unapproved media",()=>{
 const original=structuredClone(draft),out=projectOriginalFeed(draft);
 assert.deepEqual(out,{revision:3,posts:[{id:"original",text:"Existing post",createdAt:"2026-12-01T00:00:00Z",visibility:"private",spoiler:false,draft:false,pinned:false,animeId:1,episode:4,tags:["anime"],gallery:["https://i.imgur.com/a.jpg"]}]});
 assert.deepEqual(draft,original);assert.throws(()=>projectOriginalFeed({...draft,projection:{...draft.projection,readOnly:false}}),/Verified/);
});
test("locked adapter never attempts account requests or edits",async()=>{
 let calls=0;
 const api=openOriginalFeed({owner:"12345678-1234-4234-8234-123456789abc",getAccessToken:async()=>"test",draftEditsEnabled:true,request:async()=>{calls++;throw Error("unexpected")}});
 await assert.rejects(api.save({text:"draft",expectedRevision:0}),/Editing unavailable/);api.lock();
 await assert.rejects(api.unlock("code"),/locked/);await assert.rejects(api.save({text:"draft",expectedRevision:0}),/locked/);assert.equal(calls,0);
});
test("original page renders only the existing Feed while private adapter remains isolated for recovery",()=>{
 const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const page=read("src/PublicPage.tsx"),view=read("src/OriginalAccountFeed.tsx"),timeline=read("src/AnimeFeed.tsx");
 assert.ok(!page.includes("OriginalAccountFeed"));assert.ok(!page.includes("FeedWrapper"));assert.equal((page.match(/<FeedTimeline /g)||[]).length,1);assert.ok(page.includes("(!account.enabled||account.verified)&&composer"));
 assert.ok(page.includes("<FeedTimeline streamlined likesApi={API} slug={slug}"));
 assert.ok(view.includes("<FeedTimeline streamlined privateAccount posts={snapshot.posts}"));
 assert.ok(!view.includes("likesApi="));assert.ok(!view.includes("localStorage"));
 assert.ok(view.includes("client.current?.lock()"));assert.ok(view.includes("expectedRevision:snapshot.revision"));
 assert.ok(timeline.includes("privateAccount&&!mediaAllowed"));
});
