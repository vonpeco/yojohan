import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
const base="/account-incoming-test/";
const modules=new Set(["incoming-sync.mjs","incoming-storage.mjs","record-crypto.mjs","offline-outbox.mjs","offline-outbox-storage.mjs"]);
test("incoming mirror persists remote revisions without overwriting encrypted local drafts",async({page})=>{
 await page.route("**"+base+"**",async route=>{
  const path=new URL(route.request().url()).pathname.slice(base.length);
  if(path==="index.html"){await route.fulfill({body:"<!doctype html><title>Incoming mirror test</title>",contentType:"text/html"});return;}
  if(!modules.has(path)){await route.abort();return;}
  await route.fulfill({body:readFileSync(new URL("../account-sync/staging/"+path,import.meta.url),"utf8"),contentType:"application/javascript"});
 });
 await page.goto(base+"index.html");
 const recovery=await page.evaluate(async(base)=>{
  const {createAccountKey}=await import(base+"record-crypto.mjs");
  const {createIncomingSync}=await import(base+"incoming-sync.mjs");
  const {createIndexedIncomingStorage}=await import(base+"incoming-storage.mjs");
  const {createOfflineOutbox}=await import(base+"offline-outbox.mjs");
  const {createIndexedOutboxStorage}=await import(base+"offline-outbox-storage.mjs");
  const owner="00000000-0000-4000-8000-000000000001",storage=createIndexedIncomingStorage();
  const {key,recoveryCode,wrappedKey}=await createAccountKey(owner);
  const outbox=createOfflineOutbox({owner,key,storage:createIndexedOutboxStorage(),client:{}});
  await outbox.enqueue({action:"save",collection:"feedPosts",recordId:"post",expectedRevision:1,payload:{text:"offline draft"}});
  const remote={collection:"feedPosts",id:"post",sequence:7,revision:2,updatedAt:"2026-12-08T00:00:00Z",deletedAt:null,payload:{text:"remote edit"}};
  const incoming=createIncomingSync({owner,key,storage,outbox,client:{changes:async()=>({changes:[remote],cursor:7,hasMore:false})}});
  await incoming.pull();
  const row=await storage.read(owner,"feedPosts","post");
  if(JSON.stringify(row).includes("remote edit")||await storage.cursor(owner)!==7)throw Error("Unsafe mirror");
  return {recoveryCode,wrappedKey};
 },base);
 await page.reload();
 const result=await page.evaluate(async({base,recovery})=>{
  const {recoverAccountKey}=await import(base+"record-crypto.mjs");
  const {createIncomingSync}=await import(base+"incoming-sync.mjs");
  const {createIndexedIncomingStorage}=await import(base+"incoming-storage.mjs");
  const {createOfflineOutbox}=await import(base+"offline-outbox.mjs");
  const {createIndexedOutboxStorage}=await import(base+"offline-outbox-storage.mjs");
  const owner="00000000-0000-4000-8000-000000000001",storage=createIndexedIncomingStorage();
  const key=await recoverAccountKey(owner,recovery.recoveryCode,recovery.wrappedKey);
  const outbox=createOfflineOutbox({owner,key,storage:createIndexedOutboxStorage(),client:{}});
  const remote={collection:"feedPosts",id:"post",sequence:9,revision:3,updatedAt:"2026-12-08T01:00:00Z",deletedAt:"2026-12-08T01:00:00Z",payload:{text:"remote edit"}};
  const client={changes:async({after}:any)=>{if(after!==7)throw Error("Lost cursor");return {changes:[remote],cursor:9,hasMore:false};}};
  const incoming=createIncomingSync({owner,key,storage,outbox,client});
  const before=await incoming.compare("feedPosts","post");
  await incoming.pull();
  const after=await incoming.compare("feedPosts","post");
  const row=await storage.read(owner,"feedPosts","post");
  const stale=await storage.commitPage(owner,7,9,[row]);
  const foreign=await storage.read("00000000-0000-4000-8000-000000000002","feedPosts","post");
  return {before,after,stale,foreign,cursor:await storage.cursor(owner)};
 },{base,recovery});
 expect(result.before.remote.payload.text).toBe("remote edit");
 expect(result.before.conflict).toBe(true);
 expect(result.after.remote.deletedAt).not.toBeNull();
 expect(result.after.pending[0].operation.payload.text).toBe("offline draft");
 expect(result.after.conflict).toBe(true);
 expect(result.stale).toBe(false);
 expect(result.foreign).toBeNull();
 expect(result.cursor).toBe(9);
});
