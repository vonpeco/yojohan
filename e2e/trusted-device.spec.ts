import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
const adapter=readFileSync(resolve("account-sync/destination/trusted-device.mjs"),"utf8");
test("trusted device persists a non-extractable key across reload, isolates owners and can forget",async({page})=>{
 await page.route("**/trusted-device-test",route=>route.fulfill({contentType:"text/html",body:"<!doctype html><title>Trusted device test</title>"}));
 await page.goto("/trusted-device-test");
 const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
 const encrypted=await page.evaluate(async({adapter,owner,other})=>{
  const url=URL.createObjectURL(new Blob([adapter],{type:"text/javascript"}));
  const mod=await import(url);URL.revokeObjectURL(url);
  if(await mod.loadDeviceKey(owner)!==null)throw Error("Unexpected existing key");
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  await mod.rememberDeviceKey(owner,key);
  if(await mod.loadDeviceKey(other)!==null)throw Error("Foreign owner key");
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode("trusted"));
  return {iv:[...iv],ciphertext:[...new Uint8Array(ciphertext)]};
 },{adapter,owner,other});
 await page.reload();
 const result=await page.evaluate(async({adapter,owner,other,encrypted})=>{
  const url=URL.createObjectURL(new Blob([adapter],{type:"text/javascript"}));
  const mod=await import(url);URL.revokeObjectURL(url);
  const key=await mod.loadDeviceKey(owner);
  const value=new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(encrypted.iv)},key,new Uint8Array(encrypted.ciphertext)));
  let exportBlocked=false;try{await crypto.subtle.exportKey("raw",key);}catch{exportBlocked=true;}
  const foreign=await mod.loadDeviceKey(other);
  await mod.forgetDeviceKey(owner);
  return {value,extractable:key.extractable,exportBlocked,foreign,forgotten:await mod.loadDeviceKey(owner),local:localStorage.length,session:sessionStorage.length};
 },{adapter,owner,other,encrypted});
 expect(result).toEqual({value:"trusted",extractable:false,exportBlocked:true,foreign:null,forgotten:null,local:0,session:0});
});
