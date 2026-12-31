import {test,expect} from "@playwright/test";
test.use({serviceWorkers:"block"});
// Short, silent MP4 fixture used by the existing native X playback regression.
const clip=Buffer.from("AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAQhbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAB9AAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAA0x0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAB9AAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAEAAAABAAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAfQAAAIAAABAAAAAALEbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAAUABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAACb21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAi9zdGJsAAAAv3N0c2QAAAAAAAAAAQAAAK9hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAEAAQABIAAAASAAAAAAAAAABFUxhdmM2MS4xOS4xMDEgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANWF2Y0MBZAAK/+EAGGdkAAqs2UQmwEQAAAMABAAAAwBQPEiWWAEABmjr48siwP34+AAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAAPrAAAAAAAAAAYc3R0cwAAAAAAAAABAAAAFAAABAAAAAAUc3RzcwAAAAAAAAABAAAAAQAAAKhjdHRzAAAAAAAAABMAAAABAAAIAAAAAAEAABQAAAAAAQAACAAAAAABAAAAAAAAAAEAAAQAAAAAAQAAFAAAAAABAAAIAAAAAAEAAAAAAAAAAQAABAAAAAABAAAUAAAAAAEAAAgAAAAAAQAAAAAAAAABAAAEAAAAAAEAABQAAAAAAQAACAAAAAABAAAAAAAAAAEAAAQAAAAAAQAAEAAAAAACAAAEAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAFAAAAAEAAABkc3RzegAAAAAAAAAAAAAAFAAAAt0AAAAOAAAADAAAAAwAAAAMAAAAFAAAAA4AAAAMAAAADAAAABQAAAAOAAAADAAAAAwAAAAUAAAADgAAAAwAAAAMAAAAFAAAAA4AAAAMAAAAFHN0Y28AAAAAAAAAAQAABFEAAABhdWR0YQAAAFltZXRhAAAAAAAAACFoZGxyAAAAAAAAAABtZGlyYXBwbAAAAAAAAAAAAAAAACxpbHN0AAAAJKl0b28AAAAcZGF0YQAAAAEAAAAATGF2ZjYxLjcuMTAzAAAACGZyZWUAAAPzbWRhdAAAAq4GBf//qtxF6b3m2Ui3lizYINkj7u94MjY0IC0gY29yZSAxNjQgcjMxMDggMzFlMTlmOSAtIEguMjY0L01QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjMgLSBodHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0xIHJlZj0zIGRlYmxvY2s9MTowOjAgYW5hbHlzZT0weDM6MHgxMTMgbWU9aGV4IHN1Ym1lPTcgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTEgOHg4ZGN0PTEgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTIgdGhyZWFkcz0yIGxvb2thaGVhZF90aHJlYWRzPTEgc2xpY2VkX3RocmVhZHM9MCBucj0wIGRlY2ltYXRlPTEgaW50ZXJsYWNlZD0wIGJsdXJheV9jb21wYXQ9MCBjb25zdHJhaW5lZF9pbnRyYT0wIGJmcmFtZXM9MyBiX3B5cmFtaWQ9MiBiX2FkYXB0PTEgYl9iaWFzPTAgZGlyZWN0PTEgd2VpZ2h0Yj0xIG9wZW5fZ29wPTAgd2VpZ2h0cD0yIGtleWludD0yNTAga2V5aW50X21pbj0xMCBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTQwIHJjPWNyZiBtYnRyZWU9MSBjcmY9MjMuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAACdliIQAEf/+5+P8Cmx5EcS+BZAGNqbXcqLo1x7YozakvH3bhD2xGf0AAAAKQZokbEEf/rUr7wAAAAhBnkJ4h38FvQAAAAgBnmF0Q38HfAAAAAgBnmNqQ38HfQAAABBBmmhJqEFomUwII//+tSvvAAAACkGehkURLDv/Bb0AAAAIAZ6ldEN/B30AAAAIAZ6nakN/B3wAAAAQQZqsSahBbJlMCCH//qpX3gAAAApBnspFFSw7/wW9AAAACAGe6XRDfwd8AAAACAGe62pDfwd8AAAAEEGa8EmoQWyZTAh///6pnTUAAAAKQZ8ORRUsO/8FvQAAAAgBny10Q38HfQAAAAgBny9qQ38HfAAAABBBmzNJqEFsmUwIb//+p4+IAAAACkGfUUUVLDf/B30AAAAIAZ9yakN/B3w=","base64");
const ids=["1234567890123456778","1234567890123456779"];
const urls=ids.map((_,i)=>"https://video.twimg.com/exclusive-"+i+".mp4");
const directUrl="https://media.example.test/clip.mp4";
const youtubeId="M7lc1UVf-VE";
const mediaHeaders={"access-control-allow-origin":"*","content-range":"bytes 0-"+(clip.length-1)+"/"+clip.length,"accept-ranges":"bytes"};

for(const width of [1280,390])test("Only one Feed video plays at a time ("+width+"px)",async({page})=>{
 const base={createdAt:"2026-12-16T00:00:00Z",visibility:"public",spoiler:false};
 const user={id_str:"42",name:"Example author",screen_name:"example",profile_image_url_https:"https://pbs.twimg.com/profile_images/42/avatar_normal.jpg",verified:false,is_blue_verified:false};
 const first={__typename:"Tweet",id_str:ids[0],text:"First native clip",display_text_range:[0,17],created_at:base.createdAt,lang:"en",user,entities:{hashtags:[],urls:[],user_mentions:[],symbols:[],media:[]},favorite_count:2,conversation_count:0,mediaDetails:[{type:"video",media_url_https:"https://pbs.twimg.com/media/exclusive-0.jpg",original_info:{width:640,height:360,focus_rects:[]},video_info:{aspect_ratio:[16,9],variants:[{content_type:"video/mp4",bitrate:256000,url:urls[0]}]}}]};
 const second={id:ids[1],text:"Second alternate clip",author:{name:"Example author",screen_name:"example"},media:{videos:[{type:"video",thumbnail_url:"https://pbs.twimg.com/media/exclusive-1.jpg",url:urls[1]}]}};
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[
  {...base,id:"native",text:"https://x.com/example/status/"+ids[0]},
  {...base,id:"alternate",text:"https://x.com/example/status/"+ids[1]},
  {...base,id:"youtube-1",text:"First YouTube clip https://youtu.be/"+youtubeId+"?t=42"},
  {...base,id:"youtube-2",text:"Second YouTube clip https://youtu.be/"+youtubeId},
  {...base,id:"direct",text:"Direct attachment clip",media:{kind:"video",url:directUrl}}
 ]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("**/api/likes?*",r=>r.fulfill({json:{count:0,liked:false}}));
 await page.route("**/api/comments?*",r=>r.fulfill({json:{count:0,comments:[],accepting:false}}));
 await page.route("https://react-tweet.vercel.app/api/tweet/**",r=>r.request().url().includes(ids[0])?r.fulfill({headers:{"access-control-allow-origin":"*"},json:{data:first}}):r.fulfill({status:503,headers:{"access-control-allow-origin":"*"},json:{error:"unavailable"}}));
 await page.route("https://api.fxtwitter.com/status/**",r=>r.fulfill({headers:{"access-control-allow-origin":"*"},json:{code:200,tweet:second}}));
 const poster='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="purple"/></svg>';
 await page.route("https://pbs.twimg.com/media/exclusive-*",r=>r.fulfill({contentType:"image/svg+xml",body:poster}));
 await page.route("https://i.ytimg.com/**",r=>r.fulfill({contentType:"image/svg+xml",body:poster}));
 await page.route("https://www.youtube-nocookie.com/**",r=>r.fulfill({contentType:"text/html",body:"<title>Mock player</title>"}));
 await page.route("https://yojohan-video.madcapsoru.workers.dev/api/video?*",r=>{
  expect(urls).toContain(new URL(r.request().url()).searchParams.get("url"));
  return r.fulfill({status:206,contentType:"video/mp4",headers:mediaHeaders,body:clip});
 });
 await page.route(directUrl,r=>r.fulfill({status:206,contentType:"video/mp4",headers:mediaHeaders,body:clip}));
 await page.setViewportSize({width,height:850});
 await page.goto("/feed/");
 const post=(text:string)=>page.locator("article.feed-post").filter({hasText:text});
 const native=post("First native clip"),alternate=post("Second alternate clip");
 const a=native.locator("video"),b=alternate.locator("video");
 const yt1=post("First YouTube clip"),yt2=post("Second YouTube clip"),direct=post("Direct attachment clip").locator("video");
 await native.getByRole("button",{name:"Reproducir video",exact:true}).click();
 await expect(a).toBeVisible();
 await a.evaluate(el=>(el as HTMLVideoElement).loop=true);
 await expect.poll(()=>a.evaluate(el=>(el as HTMLVideoElement).currentTime)).toBeGreaterThan(0.1);
 await expect(a).toHaveJSProperty("paused",false);
 await alternate.getByRole("button",{name:"Reproducir video",exact:true}).click();
 await expect(b).toBeVisible();
 await b.evaluate(el=>(el as HTMLVideoElement).loop=true);
 await expect(b).toHaveJSProperty("paused",false);
 await expect(a).toHaveJSProperty("paused",true);
 await expect(a).toHaveAttribute("src","https://yojohan-video.madcapsoru.workers.dev/api/video?url="+encodeURIComponent(urls[0]));
 const pausedTime=await a.evaluate(el=>(el as HTMLVideoElement).currentTime);
 await yt1.getByRole("button",{name:"Reproducir video de YouTube"}).click();
 await expect(b).toHaveJSProperty("paused",true);
 await expect(yt1.locator("iframe")).toHaveAttribute("src",/start=42/);
 await yt2.getByRole("button",{name:"Reproducir video de YouTube"}).click();
 await expect(yt1.locator("iframe")).toHaveCount(0);
 await expect(yt1.getByRole("button",{name:"Reproducir video de YouTube"})).toBeVisible();
 await expect(yt1.getByRole("link",{name:"Ver en YouTube"})).toHaveAttribute("href","https://www.youtube.com/watch?v="+youtubeId+"&t=42");
 await expect(yt2.locator("iframe")).toBeVisible();
 await expect(page.locator("iframe[title='Video de YouTube']")).toHaveCount(1);
 await direct.evaluate(async el=>{const v=el as HTMLVideoElement;v.loop=true;await v.play();});
 await expect(direct).toHaveJSProperty("paused",false);
 await expect(yt2.locator("iframe")).toHaveCount(0);
 // Native media remains mounted and keeps its position when another player starts.
 expect(await a.evaluate(el=>(el as HTMLVideoElement).currentTime)).toBeCloseTo(pausedTime,1);
 await a.evaluate(el=>(el as HTMLVideoElement).play());
 await expect(a).toHaveJSProperty("paused",false);
 await expect(direct).toHaveJSProperty("paused",true);
 await expect(b).toHaveJSProperty("paused",true);
 await expect(page.locator("iframe[title='Video de YouTube']")).toHaveCount(0);
});
