import test from "node:test";
import assert from "node:assert/strict";
import {classifyVisit,maskIp} from "../analytics/visitors/visit.mjs";
const now=new Date("2026-12-16T03:00:00Z");
const trusted={ip:"192.0.2.15",country:"AR"};
const req=(path="/feed/",headers={},method="GET")=>new Request("https://yojohan.net"+path,{method,headers:{accept:"text/html,application/xhtml+xml",...headers}});
test("ordinary HTML navigation has bounded fields and 30-day expiry",()=>{
 const event=classifyVisit(req("/stacks/?secret=abc",{referer:"https://example.org/private?token=secret","user-agent":"Mobile browser","x-forwarded-for":"203.0.113.5"}),trusted,now);
 assert.deepEqual(event,{at:"2026-12-16T03:00:00.000Z",expiresAt:"2027-01-15T03:00:00.000Z",page:"stacks",ip:"192.0.2.15",country:"AR",source:"https://example.org",device:"mobile"});
});
test("honors privacy signals and excludes non-document traffic",()=>{
 for(const headers of [{"sec-gpc":"1"},{dnt:"1"},{"sec-purpose":"prefetch"},{"sec-fetch-dest":"image"},{accept:"application/json"}])assert.equal(classifyVisit(req("/feed",headers),trusted,now),null);
 for(const path of ["/account","/api/visitors","/assets/main.js","/unknown"])assert.equal(classifyVisit(req(path),trusted,now),null);
 assert.equal(classifyVisit(req("/feed",{},"POST"),trusted,now),null);
 assert.equal(classifyVisit(req(),{...trusted,owner:true},now),null);
});
test("no identity inferred from client-supplied IP headers",()=>{
 const event=classifyVisit(req("/feed",{"x-forwarded-for":"203.0.113.5"}),{},now);
 assert.equal(event.ip,null);
 assert.equal(event.country,null);
 assert.equal(maskIp("192.0.2.15"),"192.0.2.x");
 assert.equal(maskIp("2001:db8::1"),"IPv6 · ocultada");
});

test("explicit site opt-out suppresses collection",()=>{
 assert.equal(classifyVisit(req("/feed",{cookie:"other=x; yojohan-analytics-opt-out=1"}),trusted,now),null);
});
