import test from "node:test";
import assert from "node:assert/strict";
import {classifyFeedMedia,mountFeedMedia} from "../account-sync/destination/login/feed-media-preview.mjs";
test("classifies only known HTTPS media references and preserves protected references separately",()=>{
 const p={gallery:["https://i.imgur.com/a.jpg","https://i.imgur.com/a.jpg","https://i.imgur.com.evil.test/a.jpg","https://user@i.imgur.com/a.jpg","http://i.imgur.com/a.jpg","https://i.imgur.com/a.svg","https://127.0.0.1/a.jpg"],media:{kind:"cloudinary",mediaId:"protected"},cloudGallery:[{kind:"cloudinary",mediaId:"other"}]};
 const original=structuredClone(p),result=classifyFeedMedia(p);
 assert.deepEqual(result,{available:[{kind:"image",url:"https://i.imgur.com/a.jpg"}],protectedCount:2,unavailableCount:5});assert.deepEqual(p,original);
 assert.deepEqual(classifyFeedMedia({media:{kind:"video",url:"https://youtu.be/dQw4w9WgXcQ?si=test"}}).available,[{kind:"youtube",id:"dQw4w9WgXcQ",url:"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}]);
 assert.equal(classifyFeedMedia({media:{kind:"video",url:"https://video.twimg.com/a.mp4"}}).available[0].kind,"video");
 assert.equal(classifyFeedMedia({media:{kind:"video",url:"https://www.youtube.com.evil.test/watch?v=dQw4w9WgXcQ"}}).unavailableCount,1);
});
test("mount only explicit media previews and stop playback on cleanup",()=>{
 const doc={createElement(tag){return {tag,children:[],attributes:{},append(...children){this.children.push(...children)},setAttribute(k,v){this.attributes[k]=v},removeAttribute(k){delete this[k]},pause(){this.paused=true},load(){this.reset=true}}}};
 const box={ownerDocument:doc,children:[],append(c){this.children.push(c)},replaceChildren(){this.children=[]}};
 const items=[{kind:"image",url:"https://i.imgur.com/a.jpg"},{kind:"video",url:"https://video.twimg.com/a.mp4"},{kind:"youtube",id:"dQw4w9WgXcQ",url:"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}];
 const close=mountFeedMedia(box,items),[image,video,frame]=box.children.map(c=>c.children[0]);
 assert.equal(image.referrerPolicy,"no-referrer");assert.equal(video.preload,"none");assert.equal(video.crossOrigin,"anonymous");
 assert.equal(frame.src,"https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");assert.equal(frame.referrerPolicy,"no-referrer");
 assert.ok(!frame.attributes.sandbox.includes("allow-top-navigation"));
 close();assert.equal(video.paused,true);assert.equal(video.reset,true);assert.equal(frame.src,"about:blank");assert.equal(box.children.length,0);
});
