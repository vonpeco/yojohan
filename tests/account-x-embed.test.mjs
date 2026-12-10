import test from "node:test";
import assert from "node:assert/strict";
import {findXPost,mountXFrame} from "../account-sync/destination/login/x-embed.mjs";
test("only genuine X status links are recognized and query strings are stripped",()=>{
 assert.deepEqual(findXPost("Comentario https://twitter.com/example/status/123/video/1?s=20"),{id:"123",url:"https://x.com/example/status/123"});
 assert.equal(findXPost("https://x.com.evil.test/example/status/123"),null);
 assert.equal(findXPost("https://evil.test/https://x.com/example/status/123"),null);
 assert.equal(findXPost("https://x.com/example/status/123abc"),null);
});
test("X frame uses fixed host, scoped sandbox and trusted bounded resize messages",()=>{
 let listener,removed=false;
 const win={addEventListener(type,cb){assert.equal(type,"message");listener=cb},removeEventListener(type,cb){assert.equal(cb,listener);removed=true}};
 const frame={style:{},attributes:{},contentWindow:{},setAttribute(k,v){this.attributes[k]=v}};
 const box={style:{},children:[],ownerDocument:{defaultView:win,createElement(tag){assert.equal(tag,"iframe");return frame}},append(f){this.children.push(f)},replaceChildren(){this.children=[]}};
 const close=mountXFrame(box,"123");assert.equal(new URL(frame.src).origin,"https://platform.twitter.com");assert.equal(new URL(frame.src).searchParams.get("theme"),"light");assert.equal(frame.referrerPolicy,"no-referrer");assert.ok(!frame.attributes.sandbox.includes("allow-top-navigation"));
 const message=(origin,source,height)=>listener({origin,source,data:{"twttr.embed":{method:"twttr.private.resize",params:[{height}]}}});
 message("https://evil.test",frame.contentWindow,100);message("https://platform.twitter.com",{},100);message("https://platform.twitter.com",frame.contentWindow,100000);assert.equal(frame.style.height,"690px");
 message("https://platform.twitter.com",frame.contentWindow,400);assert.equal(frame.style.height,"402px");assert.equal(box.style.height,"301.5px");
 close();assert.equal(removed,true);assert.equal(frame.src,"about:blank");assert.equal(box.children.length,0);
});
