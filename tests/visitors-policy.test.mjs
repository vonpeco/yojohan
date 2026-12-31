import test from "node:test";
import assert from "node:assert/strict";
import {classifyVisit,dailySlot,estimateConnections,slots,dayOf,hourOf,sketchDay} from "../analytics/visitors/visit.mjs";
const now=new Date("2026-12-16T03:00:00Z"),key="12".repeat(32),trusted={ip:"192.0.2.15",country:"AR"};
const req=(path="/feed/",headers={},method="GET")=>new Request("https://yojohan.net"+path,{method,headers:{accept:"text/html,application/xhtml+xml",...headers}});
test("aggregate event has no IP, full identifier, precise time, or URL",async()=>{
 const event=await classifyVisit(req("/stacks/?secret=abc",{referer:"https://example.org/private?token=secret","user-agent":"Mobile browser","x-forwarded-for":"203.0.113.5"}),trusted,key,now);
 assert.deepEqual({...event,slot:null},{day:"2026-12-16",page:"stacks",country:"AR",source:"Other site",device:"mobile",slot:null});
 assert.equal(event.slot,await dailySlot(trusted.ip,key,sketchDay(event.day)));assert.ok(event.slot>=0&&event.slot<slots);
 assert.ok(!JSON.stringify(event).includes("192.0.2.15"));assert.ok(!JSON.stringify(event).includes("example.org"));
});
test("honors privacy signals, excludes non-document traffic and known bots",async()=>{
 for(const headers of [{"sec-gpc":"1"},{dnt:"1"},{cookie:"other=x; yojohan-analytics-opt-out=1"},{"sec-purpose":"prefetch"},{"sec-fetch-dest":"image"},{accept:"application/json"},{"user-agent":"Googlebot"}])assert.equal(await classifyVisit(req("/feed",headers),trusted,key,now),null);
 for(const path of ["/account","/api/visitors","/assets/main.js","/unknown"])assert.equal(await classifyVisit(req(path),trusted,key,now),null);
 assert.equal(await classifyVisit(req("/feed",{},"POST"),trusted,key,now),null);
 assert.equal(await classifyVisit(req(),{...trusted,owner:true},key,now),null);
});
test("daily sketch is limited, repeatable, rotates daily; no untrusted IP header",async()=>{
 const event=await classifyVisit(req("/feed",{"x-forwarded-for":"203.0.113.5",referer:"https://x.com/name/status/123"}),{},key,now);
 assert.equal(event.slot,null);assert.equal(event.country,"Unknown");assert.equal(event.source,"X");
 assert.equal(await dailySlot("2001:0db8::1",key,event.day),await dailySlot("2001:db8::1",key,event.day));
 assert.notEqual(await dailySlot(trusted.ip,key,event.day),await dailySlot(trusted.ip,key,"2026-12-17"));
 assert.equal(await dailySlot(trusted.ip,"bad",event.day),null);
 assert.equal(estimateConnections(0,20),0);assert.equal(estimateConnections(4,10),4);assert.equal(estimateConnections(4,4),4);
 assert.ok(estimateConnections(1000,10000)>1000);
});

test("UTC−3 day changes at 03:00 UTC and local sketch matches compatible old UTC traffic",async()=>{
 const before=new Date("2026-12-21T02:59:59Z"),after=new Date("2026-12-21T03:00:00Z");
 assert.equal(dayOf(before),"2026-12-20");assert.equal(hourOf(before),"23");
 assert.equal(dayOf(after),"2026-12-21");assert.equal(hourOf(after),"00");
 const local=await classifyVisit(req(),trusted,key,before),legacy=await classifyVisit(req(),trusted,key,before,{legacy:true});
 assert.equal(local.day,"2026-12-20");assert.equal(legacy.day,"2026-12-21");assert.equal(local.slot,legacy.slot);
 assert.equal(sketchDay(local.day),"2026-12-21");assert.equal(sketchDay(dayOf(after)),"2026-12-22");
});

test("Meta redirect and browser families are distinguished without raw URLs or UA",async()=>{
 const samples=[
  ["https://l.facebook.com/l.php?u=secret","Mozilla Chrome/123.45 [FBAN/FB4A;FBAV/99.1]","Facebook","Facebook (l.facebook.com)","Facebook in-app"],
  ["https://lm.facebook.com/path","Mozilla Chrome/123.45","Facebook","Facebook (lm.facebook.com)","Chrome"],
  ["https://messenger.com/t/private","Mozilla FBAN/Orca","Facebook","Messenger (messenger.com)","Messenger in-app"],
  ["https://l.instagram.com/?u=secret","Instagram 123.45","Instagram","Instagram (l.instagram.com)","Instagram in-app"],
  ["https://facebook.com.evil.invalid/private","Firefox/123.45","Other site","Other site","Firefox"],
  ["https://example.org/private","Chrome/123.45 Edg/456.78","Other site","Other site","Edge"],
  ["https://example.org/private","Version/17 Safari/123.45","Other site","Other site","Safari"]
 ];
 for(const [referer,ua,source,referrer,browser] of samples){
  const event=await classifyVisit(req("/feed",{referer,"user-agent":ua}),trusted,key,now,{details:true});
  assert.equal(event.source,source);assert.equal(event.referrer,referrer);assert.equal(event.browser,browser);
  for(const value of ["private","secret","123.45","example.org","evil.invalid","FBAV/"])assert.ok(!JSON.stringify(event).includes(value));
 }
 for(const ua of ["facebookexternalhit/1.1","meta-externalagent/1.1","meta-externalfetcher/1.1","Facebot","Googlebot"]){
  assert.equal(await classifyVisit(req("/feed",{"user-agent":ua,referer:"https://facebook.com"}),trusted,key,now,{details:true}),null);
 }
});

test("extended details record only public base domains and coarse region codes",async()=>{
 for(const [referer,expected] of [
  ["https://www.example.org/private?token=secret","example.org"],
  ["https://private.name.example.co.uk/path","example.co.uk"],
  ["https://personal-name.github.io/path","github.io"],
  ["https://foo.example.com.ar/path","example.com.ar"],
  ["https://a.b.example.com/path","example.com"],
  ["https://a.b.example.invalid/secret","Other site"],
  ["https://127.0.0.1/path","Other site"],
  ["https://[2001:db8::1]/path","Other site"],
  ["https://co.uk/path","Other site"],
  ["https://l.facebook.com/path","Facebook (l.facebook.com)"]
 ]){
  const event=await classifyVisit(req("/feed",{referer}),{...trusted,countryRegion:"B",city:"Private City",postalCode:"1234"},key,now,{extended:true});
  assert.equal(event.referrer,expected);assert.equal(event.region,"AR-B");
  for(const value of ["token","secret","private.name","personal-name","1234","Private City","192.0.2.15"])assert.ok(!JSON.stringify(event).includes(value));
 }
 const direct=await classifyVisit(req(),{...trusted,countryRegion:"not a code"},key,now,{extended:true});
 assert.equal(direct.referrer,"Direct / unknown");assert.equal(direct.region,"Unknown");
 assert.equal((await classifyVisit(req(),{countryRegion:"B"},key,now,{extended:true})).region,"Unknown");
 assert.equal(await classifyVisit(req("/feed",{"sec-gpc":"1"}),trusted,key,now,{extended:true}),null);
});
