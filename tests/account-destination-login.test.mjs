import test from "node:test";import assert from "node:assert/strict";import {checkDestination,destination,worker,clientOptions,verifiedSessionOptions} from "../account-sync/destination/login/auth.mjs";
const auth={getUser:async()=>({data:{user:{id:"owner"}}}),getSession:async()=>({data:{session:{user:{id:"owner"},access_token:"synthetic"}}})};
test("destination identity verified against both Google and the dedicated Worker",async()=>{assert.equal(await checkDestination(auth,async(url,init)=>{assert.equal(url,worker+"/api/session");assert.equal(init.headers.Authorization,"Bearer synthetic");assert.equal(init.redirect,"error");return Response.json({userId:"owner",destination});}),true);});
test("rejects foreign owner, wrong destination, missing session and unauthenticated requests",async()=>{for(const body of [{userId:"other",destination},{userId:"owner",destination:"staging"}])await assert.rejects(checkDestination(auth,async()=>Response.json(body)),/destino/);await assert.rejects(checkDestination(auth,async()=>new Response(null,{status:403})),/403/);await assert.rejects(checkDestination({...auth,getSession:async()=>({data:{session:null}})}),/sesión/);assert.equal(clientOptions({}).auth.storageKey,"yojohan-account-destination-v1");});

test("old or disabled Worker never exposes draft editing; explicit true required",async()=>{for(const value of [undefined,false,"true",true]){const r=await checkDestination(auth,async()=>Response.json({userId:"owner",destination,draftEditsEnabled:value}),{capabilities:true});assert.equal(r.draftEditsEnabled,value===true);}});

import {appReturnKey,consumeAppReturn} from "../account-sync/destination/login/auth.mjs";
import {readFileSync} from "node:fs";
test("return to original interface flag is single use and accepts no arbitrary redirect",()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),removeItem:k=>data.delete(k)};
 data.set(appReturnKey,"https://evil.test");assert.equal(consumeAppReturn(storage),false);assert.equal(data.has(appReturnKey),false);
 data.set(appReturnKey,"1");assert.equal(consumeAppReturn(storage),true);assert.equal(consumeAppReturn(storage),false);
});
test("the existing public UI is preserved and composer requires verified account on official application routes",()=>{
 const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const page=read("src/PublicPage.tsx"),main=read("account-sync/destination/login/main.js");
 assert.ok(page.includes("{account.verified&&<GoogleAccountButton />}"));assert.ok(read("src/PublicEntry.tsx").includes("<GoogleAccountButton />"));assert.ok(page.includes("(!account.enabled||account.verified)&&composer"));
 assert.ok(page.includes("<ResponsiveNavigation"));assert.ok(page.includes("<FeedTimeline"));
 assert.ok(main.includes('const returnPath=consumeAppReturnPath(sessionStorage);if(returnPath){location.replace(site+returnPath);return;}'));
 assert.ok(main.indexOf("await checkDestination")<main.indexOf("const returnPath=consumeAppReturnPath"));
});

import {createAuthStorage,authStorageKey} from "../account-sync/destination/login/auth.mjs";
const memoryStorage=()=>{
 const values=new Map();
 return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
};
test("remembered Google session survives a new window and PKCE callback, while default is tab-only",()=>{
 const first=memoryStorage(),second=memoryStorage(),local=memoryStorage();
 const app=createAuthStorage(first,local),callback=createAuthStorage(second,local);
 app.setItem(authStorageKey,"synthetic-session");
 app.setItem(authStorageKey+"-code-verifier","synthetic-verifier");
 first.setItem("unrelated-recovery-code","never-copy");
 assert.equal(callback.getItem(authStorageKey),null);
 app.setRemembered(true);
 assert.equal(first.getItem(authStorageKey),null);
 assert.equal(callback.getItem(authStorageKey),"synthetic-session");
 assert.equal(callback.getItem(authStorageKey+"-code-verifier"),"synthetic-verifier");
 assert.equal(local.getItem("unrelated-recovery-code"),null);
 callback.setItem(authStorageKey,"refreshed-session");
 assert.equal(app.getItem(authStorageKey),"refreshed-session");
 callback.setRemembered(false);
 assert.equal(local.getItem(authStorageKey),null);
 assert.equal(callback.getItem(authStorageKey),"refreshed-session");
 assert.equal(app.getItem(authStorageKey),null);
});
test("signout removal clears the remembered session for a new window",()=>{
 const local=memoryStorage(),app=createAuthStorage(memoryStorage(),local);
 app.setRemembered(true);
 app.setItem(authStorageKey,"synthetic");
 app.removeItem(authStorageKey);
 assert.equal(createAuthStorage(memoryStorage(),local).getItem(authStorageKey),null);
});

test("one verified restoration connection uses live tokens only for the verified owner",async()=>{
 let owner="owner",token="first",calls=0;
 const currentAuth={getUser:async()=>({data:{user:{id:owner}}}),getSession:async()=>({data:{session:{user:{id:owner},access_token:token}}})};
 const fetcher=async(url,init)=>{calls++;assert.equal(url,worker+"/api/session");assert.equal(init.headers.Authorization,"Bearer first");return Response.json({userId:"owner",destination,draftEditsEnabled:true});};
 const options=await verifiedSessionOptions(currentAuth,"owner",fetcher);
 assert.equal(options.owner,"owner");assert.equal(options.draftEditsEnabled,true);assert.equal(await options.getAccessToken(),"first");
 token="refreshed";assert.equal(await options.getAccessToken(),"refreshed");assert.equal(calls,1);
 owner="other";await assert.rejects(options.getAccessToken(),/Session changed/);await assert.rejects(verifiedSessionOptions(currentAuth,"owner",fetcher),/Google/);assert.equal(calls,1);
 owner="owner";await assert.rejects(verifiedSessionOptions(currentAuth,"owner",async()=>new Response(null,{status:403})),/403/);
});

test("parallel verification shares only in-flight checks for the same token and still requires both",async()=>{
 let userCalls=0,workerCalls=0,token="first",releaseUser,releaseWorker;
 const currentAuth={getSession:async()=>({data:{session:{user:{id:"owner"},access_token:token}}}),getUser:async(jwt)=>{userCalls++;assert.equal(jwt,token);return new Promise(resolve=>{releaseUser=resolve;});}};
 const fetcher=async(url,init)=>{workerCalls++;assert.equal(init.headers.Authorization,"Bearer "+token);return new Promise(resolve=>{releaseWorker=resolve;});};
 const first=checkDestination(currentAuth,fetcher),second=checkDestination(currentAuth,fetcher,{capabilities:true,expectedOwner:"owner"});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(userCalls,1);assert.equal(workerCalls,1);
 releaseWorker(Response.json({userId:"owner",destination,draftEditsEnabled:true}));
 let settled=false;void first.then(()=>{settled=true;},()=>{settled=true;});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false);
 releaseUser({data:{user:{id:"owner"}}});
 assert.equal(await first,true);assert.deepEqual(await second,{draftEditsEnabled:true});
 const rejected=checkDestination(currentAuth,fetcher);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(userCalls,2);assert.equal(workerCalls,2);
 releaseWorker(Response.json({userId:"owner",destination}));
 releaseUser({data:{user:{id:"foreign"}}});
 await assert.rejects(rejected,/Google/);
});

test("new access tokens and failed verification never reuse an older in-flight result",async()=>{
 let token="first",users=new Map(),workers=new Map();
 const currentAuth={getSession:async()=>({data:{session:{user:{id:"owner"},access_token:token}}}),getUser:jwt=>new Promise(resolve=>users.set(jwt,resolve))};
 const fetcher=async(url,init)=>new Promise(resolve=>workers.set(init.headers.Authorization.slice(7),resolve));
 const first=checkDestination(currentAuth,fetcher);
 await new Promise(resolve=>setImmediate(resolve));
 token="second";const second=checkDestination(currentAuth,fetcher);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(users.size,2);assert.equal(workers.size,2);
 workers.get("first")(Response.json({userId:"owner",destination}));users.get("first")({data:{user:{id:"owner"}}});
 assert.equal(await first,true);
 workers.get("second")(new Response(null,{status:403}));users.get("second")({data:{user:{id:"owner"}}});
 await assert.rejects(second,/403/);
 users.clear();workers.clear();
 const retry=checkDestination(currentAuth,fetcher);
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(users.has("second"));assert.ok(workers.has("second"));
 workers.get("second")(Response.json({userId:"owner",destination}));users.get("second")({data:{user:{id:"owner"}}});
 assert.equal(await retry,true);
});
