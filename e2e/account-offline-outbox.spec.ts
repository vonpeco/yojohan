import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
const base="/account-outbox-test/";
const files=new Set(["offline-outbox.mjs","offline-outbox-storage.mjs","record-crypto.mjs"]);
test("offline encrypted changes survive reload and conflict without discarding data",async({page})=>{
 await page.route("**"+base+"**",async route=>{
  const path=new URL(route.request().url()).pathname.slice(base.length);
  if(path==="index.html"){await route.fulfill({body:"<!doctype html><title>Offline test</title>",contentType:"text/html"});return;}
  if(!files.has(path)){await route.abort();return;}
  await route.fulfill({body:readFileSync(new URL("../account-sync/staging/"+path,import.meta.url),"utf8"),contentType:"application/javascript"});
 });
 await page.goto(base+"index.html");
 const recovery=await page.evaluate(async(base)=>{
  const {createAccountKey}=await import(base+"record-crypto.mjs");
  const {createOfflineOutbox}=await import(base+"offline-outbox.mjs");
  const {createIndexedOutboxStorage}=await import(base+"offline-outbox-storage.mjs");
  const owner="00000000-0000-4000-8000-000000000001";
  const {key,recoveryCode,wrappedKey}=await createAccountKey(owner),storage=createIndexedOutboxStorage();
  const client={save:async()=>{throw Error("offline");},remove:async()=>{throw Error("offline");}};
  const queue=createOfflineOutbox({owner,key,storage,client});
  await queue.enqueue({action:"save",collection:"feedPosts",recordId:"post",expectedRevision:1,payload:{text:"unsent draft"}});
  await queue.enqueue({action:"delete",collection:"stacks",recordId:"old",expectedRevision:2});
  const flush=await queue.flush();
  const rows=await storage.list(owner);
  if(!flush.paused||rows.length!==2||JSON.stringify(rows).includes("unsent draft"))throw Error("Unsafe offline queue");
  return {recoveryCode,wrappedKey};
 },base);
 await page.reload();
 const result=await page.evaluate(async({base,recovery})=>{
  const {recoverAccountKey}=await import(base+"record-crypto.mjs");
  const {createOfflineOutbox}=await import(base+"offline-outbox.mjs");
  const {createIndexedOutboxStorage}=await import(base+"offline-outbox-storage.mjs");
  const owner="00000000-0000-4000-8000-000000000001",storage=createIndexedOutboxStorage();
  const key=await recoverAccountKey(owner,recovery.recoveryCode,recovery.wrappedKey);
  const calls:any[]=[];
  const client={save:async(...args:any[])=>{calls.push(args);return {ok:false,conflict:true};},remove:async(...args:any[])=>{calls.push(args);return {ok:true,revision:3};}};
  const q=createOfflineOutbox({owner,key,storage,client});
  const flush=await q.flush(),pending=await q.pending();
  const foreign=await storage.list("00000000-0000-4000-8000-000000000002");
  q.lock();
  let locked=false;try{await q.pending();}catch{locked=true;}
  return {flush,pending,calls,foreign,locked};
 },{base,recovery});
 expect(result.flush.synced).toBe(1);
 expect(result.flush.conflicts).toHaveLength(1);
 expect(result.pending).toHaveLength(1);
 expect(result.pending[0].operation.payload.text).toBe("unsent draft");
 expect(result.calls).toContainEqual(["feedPosts","post",1,{text:"unsent draft"}]);
 expect(result.foreign).toEqual([]);
 expect(result.locked).toBe(true);
});
