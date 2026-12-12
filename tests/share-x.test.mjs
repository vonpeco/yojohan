import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const read=name=>readFileSync(new URL("../public/"+name,import.meta.url),"utf8");
const home="https://vonpeco.github.io/yojohan/";
const saved=new Map();
const {receiveShare,sharedStatus}=runInNewContext(read("share-x.js")+"\n;({receiveShare,sharedStatus})",{
  self:{registration:{scope:home}},crypto,Response, caches:{open:async()=>({put:(key,response)=>saved.set(key,response)})}
});
const link="https://x.com/demo/status/2104213943183155457?s=20";
test("Android accepts a single X status in text or URL, without tracking or commentary",async()=>{
 const target=JSON.parse(read("manifest.webmanifest")).share_target;
 assert.equal(target.method,"POST");
 assert.equal(target.action,"./receive-x");
 assert.ok(read("sw.js").includes('importScripts("./share-x.js")'));
 const form=new FormData();
 form.set(target.params.text,"Mirá esto\n"+link);
 form.set(target.params.url,link);
 const request={mode:"navigate",headers:new Headers(),referrer:"",formData:async()=>form};
 const response=await receiveShare({request,clientId:""});
 assert.equal(response.status,303);
 const redirect=response.headers.get("location");
 assert.ok(redirect.startsWith(home+"#share-x="));
 assert.ok(!redirect.includes("2104213943183155457"));
 const payload=await saved.get(home+"receive-x/"+redirect.split("=")[1]).json();
 assert.equal(payload.id,"2104213943183155457");
 assert.deepEqual(Object.keys(payload).sort(),["id","time"]);
 assert.equal(sharedStatus(["https://twitter.com/i/web/status/123/photo/1"]),"123");
});
test("Reject unrelated links, ambiguous shares and browser form submissions",async()=>{
 for(const values of [[link,"https://x.com/a/status/222"],["https://evil.com/?next="+link],["https://x.com/home"],["http://x.com/x/status/123"]])
   assert.equal(sharedStatus(values),null);
 const response=await receiveShare({request:{mode:"navigate",headers:new Headers({"Sec-Fetch-Site":"cross-site"})}});
 assert.equal(response.headers.get("location"),home+"#share-x=invalid");
});
