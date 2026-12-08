import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
const base="/account-conflict-test/";
const modules=new Set(["conflict-resolution.mjs","offline-outbox.mjs","offline-outbox-storage.mjs","record-crypto.mjs"]);
test("explicit conflict resolution preserves encrypted original and rejects stale review",async({page})=>{
 await page.route("**"+base+"**",async route=>{
  const path=new URL(route.request().url()).pathname.slice(base.length);
  if(path==="index.html"){await route.fulfill({body:"<!doctype html><title>Conflict review</title>",contentType:"text/html"});return;}
  if(!modules.has(path)){await route.abort();return;}
  await route.fulfill({body:readFileSync(new URL("../account-sync/staging/"+path,import.meta.url),"utf8"),contentType:"application/javascript"});
 });
 await page.goto(base+"index.html");
 const result=await page.evaluate(async(base)=>{
  const {createAccountKey}=await import(base+"record-crypto.mjs");
  const {createConflictReview}=await import(base+"conflict-resolution.mjs");
  const {createOfflineOutbox}=await import(base+"offline-outbox.mjs");
  const {createIndexedOutboxStorage}=await import(base+"offline-outbox-storage.mjs");
  const owner="00000000-0000-4000-8000-000000000001",storage=createIndexedOutboxStorage();
  const {key}=await createAccountKey(owner);
  let revision=2,deletedAt=null as string|null;
  const client={history:async()=>({record:{id:"post",revision,deletedAt,payload:{text:"remote revision "+revision}}})};
  const outbox=createOfflineOutbox({owner,key,storage,client});
  const review=createConflictReview({owner,key,storage,client});
  const {id}=await outbox.enqueue({action:"save",collection:"feedPosts",recordId:"post",expectedRevision:1,payload:{text:"local draft"}});
  const first=await review.review(id);
  const decision={id,reviewToken:first.reviewToken,reviewedRevision:2,decision:"retryLocal",confirmed:true};
  revision=3;
  const stale=await review.resolve(decision);
  const fresh=await review.review(id);
  const requeued=await review.resolve({...decision,reviewedRevision:3,reviewToken:fresh.reviewToken});
  const pending=await outbox.pending(),archive=await review.archived();
  revision=4;deletedAt="2026-12-08T00:00:00Z";
  const deleted=await review.review(id);
  let blocked=false;try{await review.resolve({...decision,reviewedRevision:4,reviewToken:deleted.reviewToken});}catch{blocked=true;}
  const kept=await review.resolve({...decision,reviewedRevision:4,reviewToken:deleted.reviewToken,decision:"keepRemote"});
  return {stale,requeued,pending,archive,blocked,kept,remaining:await outbox.pending(),finalArchive:await review.archived(),raw:await storage.resolved(owner)};
 },base);
 expect(result.stale).toEqual({ok:false,stale:true});
 expect(result.requeued.requeued).toBe(true);
 expect(result.pending[0].operation.expectedRevision).toBe(3);
 expect(result.archive[0].operation.expectedRevision).toBe(1);
 expect(result.blocked).toBe(true);
 expect(result.kept.ok).toBe(true);
 expect(result.remaining).toEqual([]);
 expect(result.finalArchive).toHaveLength(2);
 expect(JSON.stringify(result.raw)).not.toContain("local draft");
});
