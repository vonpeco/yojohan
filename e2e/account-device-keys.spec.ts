import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
const base="/account-crypto-test/";
const files=["record-crypto.mjs","device-key-store.mjs"];
const alice="00000000-0000-4000-8000-000000000001";
const bob="00000000-0000-4000-8000-000000000002";
test("trusted-device key survives reload, requires consent, and stays account and device scoped",async({page,browser})=>{
 async function setup(p:typeof page){
  await p.route("**"+base+"**",async route=>{
   const name=new URL(route.request().url()).pathname.split("/").pop()||"";
   if(files.includes(name))await route.fulfill({contentType:"application/javascript",body:readFileSync(new URL("../account-sync/staging/"+name,import.meta.url),"utf8")});
   else await route.fulfill({contentType:"text/html",body:"<!doctype html><title>Isolated key test</title>"});
  });
  await p.goto(base);
 }
 await setup(page);
 const fixture=await page.evaluate(async({alice,bob,base})=>{
  const c=await import(base+"record-crypto.mjs");
  const d=await import(base+"device-key-store.mjs");
  const {key,recoveryCode,wrappedKey}=await c.createAccountKey(alice);
  const payload=await c.encryptRecord(key,alice,"feedPosts","one",{text:"fixture"});
  let noConsent=false;try{await d.rememberDevice({owner:alice,key,wrappedKey,consent:false});}catch{noConsent=true;}
  const empty=await d.loadDeviceKey({owner:alice,wrappedKey})===null;
  await d.rememberDevice({owner:alice,key,wrappedKey,consent:true});
  let duplicateRejected=false;try{await d.rememberDevice({owner:alice,key,wrappedKey,consent:true});}catch{duplicateRejected=true;}
  const otherOwnerEmpty=await d.loadDeviceKey({owner:bob,wrappedKey})===null;
  return {wrappedKey,payload,recoveryCode,noConsent,empty,duplicateRejected,otherOwnerEmpty};
 },{alice,bob,base});
 expect(fixture.noConsent&&fixture.empty&&fixture.duplicateRejected&&fixture.otherOwnerEmpty).toBe(true);
 await page.reload();
 const persisted=await page.evaluate(async({alice,base,wrappedKey,payload})=>{
  const c=await import(base+"record-crypto.mjs"),d=await import(base+"device-key-store.mjs");
  const key=await d.loadDeviceKey({owner:alice,wrappedKey});
  const other=await c.createAccountKey(alice);
  let mismatchRejected=false;try{await d.loadDeviceKey({owner:alice,wrappedKey:other.wrappedKey});}catch{mismatchRejected=true;}
  const decoded=await c.decryptRecord(key,alice,"feedPosts","one",payload);
  return {extractable:key.extractable,decoded,mismatchRejected};
 },{alice,base,wrappedKey:fixture.wrappedKey,payload:fixture.payload});
 expect(persisted).toEqual({extractable:false,decoded:{text:"fixture"},mismatchRejected:true});
 const second=await browser.newContext();
 try{
  const p=await second.newPage();await setup(p);
  const result=await p.evaluate(async({alice,base,wrappedKey,payload,recoveryCode})=>{
   const c=await import(base+"record-crypto.mjs"),d=await import(base+"device-key-store.mjs");
   const initiallyEmpty=await d.loadDeviceKey({owner:alice,wrappedKey})===null;
   const key=await c.recoverAccountKey(alice,recoveryCode,wrappedKey);
   return {initiallyEmpty,decoded:await c.decryptRecord(key,alice,"feedPosts","one",payload)};
  },{alice,base,wrappedKey:fixture.wrappedKey,payload:fixture.payload,recoveryCode:fixture.recoveryCode});
  expect(result).toEqual({initiallyEmpty:true,decoded:{text:"fixture"}});
 }finally{await second.close();}
 const forgotten=await page.evaluate(async({alice,base,wrappedKey})=>{
  const d=await import(base+"device-key-store.mjs");await d.forgetDevice(alice);
  return await d.loadDeviceKey({owner:alice,wrappedKey})===null;
 },{alice,base,wrappedKey:fixture.wrappedKey});
 expect(forgotten).toBe(true);
});
