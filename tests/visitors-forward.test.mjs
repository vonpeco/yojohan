import test from "node:test";
import assert from "node:assert/strict";
import {forwardVisit} from "../analytics/visitors/forward.mjs";
import {generateKeyPairSync} from "node:crypto";
import {checkVisitorSignature} from "../analytics/visitors/signing.mjs";
const pair=generateKeyPairSync("ec",{namedCurve:"prime256v1"});
const publicKey=pair.publicKey.export({type:"spki",format:"der"}).toString("base64");
const env={VISITORS_AGGREGATE_ENABLED:"true",VISITORS_PRIVACY_NOTICE_READY:"true",VISITORS_SKETCH_KEY_V1:"ab".repeat(32),VISITORS_SIGNING_KEY_V1:pair.privateKey.export({type:"pkcs8",format:"der"}).toString("base64")};
const req=(path="/feed",headers={})=>new Request("https://yojohan.net"+path,{headers:{accept:"text/html",...headers}});
test("forwarding off by default, honors opt-outs, requires new flag and independent key",async()=>{
 let calls=0;const fetcher=async()=>{calls++;return new Response(null,{status:204});};
 for(const settings of [{}, {...env,VISITORS_PRIVACY_NOTICE_READY:"false"}, {...env,VISITORS_AGGREGATE_ENABLED:"false",VISITORS_ENABLED:"true"}, {...env,VISITORS_SKETCH_KEY_V1:""}])assert.equal(await forwardVisit(req(),{},settings,fetcher),false);
 for(const headers of [{"sec-gpc":"1"},{dnt:"1"},{cookie:"yojohan-analytics-opt-out=1"}])assert.equal(await forwardVisit(req("/feed",headers),{},env,fetcher),false);
 assert.equal(calls,0);
});
test("only aggregate categories and sketch bucket are forwarded",async()=>{
 const result=await forwardVisit(req("/feed?token=secret",{referer:"https://example.org/a?b=secret"}),{ip:"192.0.2.15",country:"AR"},env,async(url,options)=>{
 assert.equal(url,"https://yojohan-visitors.madcapsoru.workers.dev/internal/aggregate-detail");
 assert.equal(options.redirect,"error");
 assert.equal(await checkVisitorSignature(options.headers.Authorization,"POST","/internal/aggregate-detail",options.body,{publicKey}),"verified");
 const body=JSON.parse(options.body);
 assert.equal(body.page,"feed");assert.equal(body.source,"Other site");assert.equal(body.referrer,"Other site");assert.equal(body.browser,"Other / unknown");
 assert.ok(body.slot>=0&&body.slot<4096);
 for(const privateValue of ["192.0.2.15","token","example.org","\"ip\"","expiresAt"])assert.ok(!options.body.includes(privateValue));
 return new Response(null,{status:204});
 });assert.equal(result,true);
 assert.equal(await forwardVisit(req(),{},env,async()=>{throw Error("offline");}),false);
});

test("old Worker 404 fallback during rolling deployment; no retry for ambiguous failure",async()=>{
 const paths=[];assert.equal(await forwardVisit(req(),{ip:"192.0.2.15"},env,async(url)=>{paths.push(url);return new Response(null,{status:paths.length<3?404:204});}),true);
 assert.equal(paths.length,3);assert.ok(paths[0].endsWith("/aggregate-detail"));assert.ok(paths[1].endsWith("/aggregate-local"));assert.ok(paths[2].endsWith("/aggregate"));
 let n=0;assert.equal(await forwardVisit(req(),{},env,async()=>{n++;return new Response(null,{status:503});}),false);assert.equal(n,1);
});

test("fallback to old local endpoint strips new fields and never doubles successful requests",async()=>{
 let calls=0;assert.equal(await forwardVisit(req("/feed",{referer:"https://l.facebook.com/l.php","user-agent":"Chrome/123"}),{},env,async(url,options)=>{
  calls++;const event=JSON.parse(options.body);
  if(calls===1){assert.ok(url.endsWith("/aggregate-detail"));assert.equal(event.referrer,"Facebook (l.facebook.com)");return new Response(null,{status:404});}
  assert.ok(url.endsWith("/aggregate-local"));assert.ok(!("referrer" in event));assert.ok(!("browser" in event));return new Response(null,{status:204});
 }),true);assert.equal(calls,2);
});
