import test from "node:test";
import assert from "node:assert/strict";
import {youtubeVideo,youtubeTextParts,youtubeEmbed} from "../src/feedYouTube.mjs";
const id="M7lc1UVf-VE";
test("normalizes watch, shorts, live, music, privacy embeds and short links",()=>{
 for(const u of ["https://www.youtube.com/watch?v="+id,"https://youtu.be/"+id+"?si=abc","https://m.youtube.com/shorts/"+id,"https://youtube.com/live/"+id,"https://music.youtube.com/watch?v="+id,"https://www.youtube-nocookie.com/embed/"+id]){
  assert.deepEqual(youtubeVideo(u),{id,start:0,watch:"https://www.youtube.com/watch?v="+id});
 }
});
test("keeps start time in the direct link and embedded player",()=>{
 const video=youtubeVideo("https://youtu.be/"+id+"?t=1m23s");
 assert.equal(video.start,83);
 assert.equal(new URL(video.watch).searchParams.get("t"),"83");
 const embed=new URL(youtubeEmbed(video,"https://vonpeco.github.io"));
 assert.equal(embed.origin,"https://www.youtube-nocookie.com");
 assert.equal(embed.searchParams.get("origin"),"https://vonpeco.github.io");
 assert.equal(embed.searchParams.get("start"),"83");
 assert.equal(embed.searchParams.get("playsinline"),"1");
});
test("preserves punctuation, prose and other URLs while rejecting impersonation",()=>{
 const text="Mirá (https://youtu.be/"+id+"?t=42). https://example.org/ ";
 const parts=youtubeTextParts(text);
 assert.equal(parts.map(p=>p.text).join(""),text);
 assert.equal(parts.filter(p=>p.video).length,1);
 assert.equal(parts.find(p=>p.video).video.start,42);
 for(const value of ["https://youtube.com.evil.test/watch?v="+id,"https://www.youtube.com@evil.test/watch?v="+id,"http://youtu.be/"+id,"https://youtu.be/not-an-id","javascript:alert(1)","https://youtube.com/playlist?list=abc"])assert.equal(youtubeVideo(value),null);
});
