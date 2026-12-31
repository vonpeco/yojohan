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
test("only minimized aggregate categories, region and sketch bucket are forwarded",async()=>{
 const result=await forwardVisit(req("/feed?token=secret",{referer:"https://example.org/a?b=secret"}),{ip:"192.0.2.15",country:"AR",countryRegion:"C"},env,async(url,options)=>{
 assert.equal(url,"https://yojohan-visitors.madcapsoru.workers.dev/internal/aggregate-v2");
 assert.equal(options.redirect,"error");
 assert.equal(await checkVisitorSignature(options.headers.Authorization,"POST","/internal/aggregate-v2",options.body,{publicKey}),"verified");
 const body=JSON.parse(options.body);
 assert.equal(body.page,"feed");assert.equal(body.source,"Other site");assert.equal(body.referrer,"example.org");assert.equal(body.region,"AR-C");assert.equal(body.browser,"Other / unknown");
 assert.ok(body.slot>=0&&body.slot<4096);
 for(const privateValue of ["192.0.2.15","token","/a?b","secret","\"ip\"","expiresAt"])assert.ok(!options.body.includes(privateValue));
 return new Response(null,{status:204});
 });assert.equal(result,true);
 assert.equal(await forwardVisit(req(),{},env,async()=>{throw Error("offline");}),false);
});

test("old Worker 404 fallback during rolling deployment; no retry for ambiguous failure",async()=>{
 const paths=[];assert.equal(await forwardVisit(req(),{ip:"192.0.2.15"},env,async(url)=>{paths.push(url);return new Response(null,{status:paths.length<4?404:204});}),true);
 assert.equal(paths.length,4);assert.ok(paths[0].endsWith("/aggregate-v2"));assert.ok(paths[1].endsWith("/aggregate-detail"));assert.ok(paths[2].endsWith("/aggregate-local"));assert.ok(paths[3].endsWith("/aggregate"));
 let n=0;assert.equal(await forwardVisit(req(),{},env,async()=>{n++;return new Response(null,{status:503});}),false);assert.equal(n,1);
});

test("fallback to old local endpoint strips new fields and never doubles successful requests",async()=>{
 let calls=0;assert.equal(await forwardVisit(req("/feed",{referer:"https://l.facebook.com/l.php","user-agent":"Chrome/123"}),{},env,async(url,options)=>{
  calls++;const event=JSON.parse(options.body);
  if(calls===1){assert.ok(url.endsWith("/aggregate-v2"));assert.equal(event.referrer,"Facebook (l.facebook.com)");return new Response(null,{status:404});}
  if(calls===2){assert.ok(url.endsWith("/aggregate-detail"));assert.ok(!("region" in event));return new Response(null,{status:404});}
  assert.ok(url.endsWith("/aggregate-local"));assert.ok(!("referrer" in event));assert.ok(!("browser" in event));return new Response(null,{status:204});
 }),true);assert.equal(calls,3);
});

test("fallback redacts the new public domain on an older Worker",async()=>{
 let calls=0;assert.equal(await forwardVisit(req("/feed",{referer:"https://person.example.org/private"}),{country:"AR",countryRegion:"B"},env,async(url,options)=>{
  calls++;const body=JSON.parse(options.body);
  if(calls===1){assert.equal(body.referrer,"example.org");assert.equal(body.region,"AR-B");return new Response(null,{status:404});}
  assert.ok(url.endsWith("/aggregate-detail"));assert.equal(body.referrer,"Other site");assert.ok(!("region" in body));return new Response(null,{status:204});
 }),true);assert.equal(calls,2);
});
