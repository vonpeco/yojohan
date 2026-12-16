import test from "node:test";
import assert from "node:assert/strict";
import {forwardVisit} from "../analytics/visitors/forward.mjs";
const env={VISITORS_ENABLED:"true",VISITORS_PRIVACY_NOTICE_READY:"true",VISITORS_INGEST_SECRET:"x".repeat(40)};
const req=(path="/feed",headers={})=>new Request("https://yojohan.net"+path,{headers:{accept:"text/html",...headers}});
test("forwarding is off by default and honors privacy signals",async()=>{
 let calls=0;const fetcher=async()=>{calls++;return new Response(null,{status:204});};
 for(const settings of [{}, {...env,VISITORS_PRIVACY_NOTICE_READY:"false"}])assert.equal(await forwardVisit(req(),{},settings,fetcher),false);
 assert.equal(await forwardVisit(req("/feed",{"sec-gpc":"1"}),{},env,fetcher),false);
 assert.equal(calls,0);
});
test("forwards limited metadata to fixed endpoint and fails safely",async()=>{
 const result=await forwardVisit(req("/feed?token=secret",{referer:"https://example.org/a?b=secret"}),{ip:"192.0.2.15",country:"AR"},env,async(url,options)=>{
 assert.equal(url,"https://yojohan-visitors.madcapsoru.workers.dev/internal/visit");
 assert.equal(options.redirect,"error");
 const body=JSON.parse(options.body);
 assert.equal(body.page,"feed");assert.equal(body.source,"https://example.org");assert.equal(body.ip,"192.0.2.15");
 assert.ok(!options.body.includes("token"));return new Response(null,{status:204});
 });assert.equal(result,true);
 assert.equal(await forwardVisit(req(),{},env,async()=>{throw Error("offline");}),false);
});
