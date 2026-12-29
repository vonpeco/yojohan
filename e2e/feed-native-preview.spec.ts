import {test,expect} from "@playwright/test";
test.use({serviceWorkers:"block"});
test("Native dark Feed is the default and handles X API failure without losing posts",async({page})=>{
 const id="1234567890123456789";
 const base={createdAt:"2026-12-16T00:00:00Z",visibility:"public",spoiler:false};
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[
  {...base,id:"shared-x",text:"https://x.com/example/status/"+id},
  {...base,id:"original",text:"Original post"},
  {...base,id:"youtube",text:"https://youtu.be/M7lc1UVf-VE"}
 ]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("**/api/schedule",r=>r.fulfill({json:[]}));
 await page.route("**/api/ask?*",r=>r.fulfill({json:{accepting:false}}));
 await page.route("**/api/likes?*",r=>r.fulfill({json:{count:0,liked:false}}));
 await page.route("**/api/comments?*",r=>r.fulfill({json:{count:0,comments:[],accepting:false}}));
 await page.route("https://platform.twitter.com/**",r=>r.fulfill({contentType:"text/html",body:"<title>Fallback X</title>"}));
 let unavailable=false,alternateAvailable=false,requests=0;
 await page.route("https://api.fxtwitter.com/status/**",r=>alternateAvailable?r.fulfill({headers:{"access-control-allow-origin":"*"},json:{code:200,tweet:{id,text:"Recovered X post",author:{name:"Recovered author",screen_name:"example"},media:{photos:[{url:"https://pbs.twimg.com/media/recovered.jpg"}]}}}}):r.fulfill({status:503,headers:{"access-control-allow-origin":"*"},json:{code:503}}));
 const user={id_str:"42",name:"Example author",screen_name:"example",profile_image_url_https:"https://pbs.twimg.com/profile_images/42/avatar_normal.jpg",verified:false,is_blue_verified:false};
 const entities={hashtags:[],urls:[],user_mentions:[],symbols:[],media:[]};
 const tweet={__typename:"Tweet",id_str:id,text:"Native X post",display_text_range:[0,13],created_at:"2026-12-15T00:00:00Z",lang:"en",user,entities,favorite_count:25,conversation_count:2,reply_count:2,retweet_count:1,quoted_tweet:{id_str:"1234567890123456790",text:"Quoted example",display_text_range:[0,14],created_at:"2026-12-14T00:00:00Z",lang:"en",user,entities}};
 await page.route("https://react-tweet.vercel.app/api/tweet/**",r=>{requests++;return unavailable?r.fulfill({status:503,json:{error:"unavailable"}}):r.fulfill({headers:{"access-control-allow-origin":"*"},json:{data:tweet}})});
 await page.goto("/feed/?feedStyle=classic");
 await expect(page.locator(".feed-post-shared-x")).toHaveCSS("background-color","rgb(255, 255, 255)");
 await expect(page.locator(".feed-native-x")).toContainText("Native X post");
 await expect(page.locator(".feed-x-video-frame")).toHaveCount(0);
 expect(requests).toBeGreaterThan(0);
 await page.goto("/feed/");
 const native=page.locator(".feed-native-x");
 await expect(native).toContainText("Native X post");
 await expect(native).toContainText("Quoted example");
 await expect(native.locator(".react-tweet-theme").first()).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
 await expect(page.locator(".feed-x-video-frame")).toHaveCount(0);
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:900});
  for(const card of await page.locator(".feed-post").all())await expect(card).toHaveCSS("background-color","rgb(27, 24, 39)");
  await expect(page.locator(".feed-post-shared-x .feed-post-author")).toHaveCSS("border-bottom-width","0px");
  const card=page.locator(".feed-post-shared-x");
  await expect(card).toHaveCSS("border-left-width","1px");
  await expect(card).toHaveCSS("border-right-width","1px");
  await expect(card).toHaveCSS("border-radius","12px");
  const outer=(await card.boundingBox())!;
  const inner=(await native.boundingBox())!;
  expect(inner.x).toBeGreaterThanOrEqual(outer.x+1-0.1);
  expect(inner.x+inner.width).toBeLessThanOrEqual(outer.x+outer.width-1+0.1);

  await expect(page.locator(".feed-post-shared-x").getByRole("button",{name:"Me gusta",exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 }
 unavailable=true;
 const failedAlternate=page.waitForResponse(r=>r.url().startsWith("https://api.fxtwitter.com/status/")&&r.status()===503);
 await page.reload();
 await failedAlternate;
 await expect(page.locator(".feed-native-x")).toContainText("Native X post");
 await expect.poll(()=>page.evaluate(id=>JSON.parse(localStorage.getItem("yojohan:public-x-preview:v1")||"{}")[id]?.kind,id)).toBe("native");
 // A cold visitor must still receive the retry fallback when both providers fail.
 await page.evaluate(()=>localStorage.removeItem("yojohan:public-x-preview:v1"));
 await page.reload();
 await expect(page.locator(".feed-native-fallback")).toBeVisible({timeout:12000});
 await expect(page.locator(".feed-native-fallback a")).toHaveAttribute("href","https://x.com/i/web/status/"+id);
 await expect(page.locator(".feed-native-fallback iframe")).toHaveCount(0);
 alternateAvailable=true;
 await page.getByRole("button",{name:"Reintentar vista previa"}).click();
 await expect(page.locator(".feed-native-x")).toContainText("Recovered X post");
 await expect(page.locator(".feed-native-x")).toContainText("Recovered author");
 await expect(page.locator(".feed-native-x img")).toHaveAttribute("src","https://pbs.twimg.com/media/recovered.jpg");
 await expect(page.locator(".feed-x-card iframe")).toHaveCount(0);
});

test("Native X video uses violet controls and preserves the poster after media failure",async({page})=>{
 const id="1234567890123456789";
 const user={id_str:"42",name:"Example author",screen_name:"example",profile_image_url_https:"https://pbs.twimg.com/profile_images/42/avatar_normal.jpg",verified:false,is_blue_verified:false};
 const tweet={__typename:"Tweet",id_str:id,text:"Video example",display_text_range:[0,13],created_at:"2026-12-15T00:00:00Z",lang:"en",user,entities:{hashtags:[],urls:[],user_mentions:[],symbols:[],media:[]},favorite_count:2,conversation_count:0,mediaDetails:[{type:"video",media_url_https:"https://pbs.twimg.com/media/example.jpg",original_info:{width:640,height:360,focus_rects:[]},video_info:{aspect_ratio:[16,9],variants:[{content_type:"application/x-mpegURL",url:"https://video.twimg.com/example.m3u8"},{content_type:"video/mp4",bitrate:256000,url:"https://video.twimg.com/example.mp4"}]}}]};
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[{id:"video",text:"https://x.com/example/status/"+id,createdAt:"2026-12-16T00:00:00Z",visibility:"public",spoiler:false}]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("https://react-tweet.vercel.app/api/tweet/**",r=>r.fulfill({headers:{"access-control-allow-origin":"*"},json:{data:tweet}}));
 await page.route("https://platform.twitter.com/**",r=>r.fulfill({contentType:"text/html",body:"<title>Official player</title>"}));
 await page.route("https://pbs.twimg.com/media/example*",r=>r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="purple"/></svg>'}));
 let blocked=false;
 let videoRequests=0;
 const clip=Buffer.from("AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAQhbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAB9AAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAA0x0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAB9AAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAEAAAABAAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAfQAAAIAAABAAAAAALEbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAAUABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAACb21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAi9zdGJsAAAAv3N0c2QAAAAAAAAAAQAAAK9hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAEAAQABIAAAASAAAAAAAAAABFUxhdmM2MS4xOS4xMDEgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANWF2Y0MBZAAK/+EAGGdkAAqs2UQmwEQAAAMABAAAAwBQPEiWWAEABmjr48siwP34+AAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAAPrAAAAAAAAAAYc3R0cwAAAAAAAAABAAAAFAAABAAAAAAUc3RzcwAAAAAAAAABAAAAAQAAAKhjdHRzAAAAAAAAABMAAAABAAAIAAAAAAEAABQAAAAAAQAACAAAAAABAAAAAAAAAAEAAAQAAAAAAQAAFAAAAAABAAAIAAAAAAEAAAAAAAAAAQAABAAAAAABAAAUAAAAAAEAAAgAAAAAAQAAAAAAAAABAAAEAAAAAAEAABQAAAAAAQAACAAAAAABAAAAAAAAAAEAAAQAAAAAAQAAEAAAAAACAAAEAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAFAAAAAEAAABkc3RzegAAAAAAAAAAAAAAFAAAAt0AAAAOAAAADAAAAAwAAAAMAAAAFAAAAA4AAAAMAAAADAAAABQAAAAOAAAADAAAAAwAAAAUAAAADgAAAAwAAAAMAAAAFAAAAA4AAAAMAAAAFHN0Y28AAAAAAAAAAQAABFEAAABhdWR0YQAAAFltZXRhAAAAAAAAACFoZGxyAAAAAAAAAABtZGlyYXBwbAAAAAAAAAAAAAAAACxpbHN0AAAAJKl0b28AAAAcZGF0YQAAAAEAAAAATGF2ZjYxLjcuMTAzAAAACGZyZWUAAAPzbWRhdAAAAq4GBf//qtxF6b3m2Ui3lizYINkj7u94MjY0IC0gY29yZSAxNjQgcjMxMDggMzFlMTlmOSAtIEguMjY0L01QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjMgLSBodHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0xIHJlZj0zIGRlYmxvY2s9MTowOjAgYW5hbHlzZT0weDM6MHgxMTMgbWU9aGV4IHN1Ym1lPTcgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTEgOHg4ZGN0PTEgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTIgdGhyZWFkcz0yIGxvb2thaGVhZF90aHJlYWRzPTEgc2xpY2VkX3RocmVhZHM9MCBucj0wIGRlY2ltYXRlPTEgaW50ZXJsYWNlZD0wIGJsdXJheV9jb21wYXQ9MCBjb25zdHJhaW5lZF9pbnRyYT0wIGJmcmFtZXM9MyBiX3B5cmFtaWQ9MiBiX2FkYXB0PTEgYl9iaWFzPTAgZGlyZWN0PTEgd2VpZ2h0Yj0xIG9wZW5fZ29wPTAgd2VpZ2h0cD0yIGtleWludD0yNTAga2V5aW50X21pbj0xMCBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTQwIHJjPWNyZiBtYnRyZWU9MSBjcmY9MjMuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAACdliIQAEf/+5+P8Cmx5EcS+BZAGNqbXcqLo1x7YozakvH3bhD2xGf0AAAAKQZokbEEf/rUr7wAAAAhBnkJ4h38FvQAAAAgBnmF0Q38HfAAAAAgBnmNqQ38HfQAAABBBmmhJqEFomUwII//+tSvvAAAACkGehkURLDv/Bb0AAAAIAZ6ldEN/B30AAAAIAZ6nakN/B3wAAAAQQZqsSahBbJlMCCH//qpX3gAAAApBnspFFSw7/wW9AAAACAGe6XRDfwd8AAAACAGe62pDfwd8AAAAEEGa8EmoQWyZTAh///6pnTUAAAAKQZ8ORRUsO/8FvQAAAAgBny10Q38HfQAAAAgBny9qQ38HfAAAABBBmzNJqEFsmUwIb//+p4+IAAAACkGfUUUVLDf/B30AAAAIAZ9yakN/B3w=","base64");
 await page.route("https://yojohan-video.madcapsoru.workers.dev/api/video?*",r=>{
  videoRequests++;
  expect(new URL(r.request().url()).searchParams.get("url")).toBe("https://video.twimg.com/example.mp4");
  if(blocked)return r.fulfill({status:403,headers:{"access-control-allow-origin":"*"},body:"Forbidden"});
  return r.fulfill({status:206,contentType:"video/mp4",headers:{"access-control-allow-origin":"*","content-range":"bytes 0-"+(clip.length-1)+"/"+clip.length,"accept-ranges":"bytes"},body:clip});
 });
 for(const width of [1280,390]){
  blocked=width===390;
  videoRequests=0;
  await page.setViewportSize({width,height:850});
  await page.goto("/feed/");
  const video=page.locator(".feed-native-x video");
  await expect(page.getByRole("button",{name:"Reproducir video",exact:true})).toBeVisible();
  await expect(video).toHaveCount(0);
  expect(videoRequests).toBe(0);
  await page.getByRole("button",{name:"Reproducir video",exact:true}).click();
  if(width===1280){
   await expect(video).toBeVisible();
   await expect(video).toHaveJSProperty("playsInline",true);
   await expect(video).toHaveAttribute("src","https://yojohan-video.madcapsoru.workers.dev/api/video?url="+encodeURIComponent("https://video.twimg.com/example.mp4"));
   await expect.poll(()=>video.evaluate(el=>(el as HTMLVideoElement).currentTime)).toBeGreaterThan(0.1);
   await expect(video).toHaveJSProperty("error",null);
  }else{
   await expect(page.locator(".feed-native-x video")).toHaveCount(0);
   await expect(page.locator(".feed-native-x")).toContainText("Video example");
   await expect(page.locator(".feed-native-x img[src*='pbs.twimg.com/media/example']")).toBeVisible();
   await expect(page.getByRole("link",{name:"Ver en X ↗",exact:true})).toHaveAttribute("href","https://x.com/i/web/status/"+id);
   await expect(page.locator(".feed-native-fallback iframe")).toHaveCount(0);
  }
  await expect(page.locator(".feed-x-card iframe")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Usar reproductor de X"})).toHaveCount(0);
  await expect(page.locator(".feed-post")).toHaveCSS("background-color","rgb(27, 24, 39)");
 }
});


test("Feed reveals posts in order while X-only previews load, including cached older posts",async({page})=>{
 const id="2133616700713050133",oldId="2133616700713050132";
 const cachedTweet={id:oldId,text:"Cached older X post",author:{name:"Older author",screen_name:"example"}};
 await page.addInitScript(({id,tweet})=>localStorage.setItem("yojohan:public-x-preview:v1",JSON.stringify({[id]:{kind:"alternate",data:tweet,at:Date.now()}})),{id:oldId,tweet:cachedTweet});
 const base={visibility:"public",spoiler:false};
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[
  {...base,id:"older-x",text:"https://x.com/i/web/status/"+oldId,createdAt:"2026-12-15T00:00:00Z"},
  {...base,id:"quiet-x",text:"https://x.com/i/web/status/"+id,createdAt:"2026-12-16T00:00:00Z"},
  {...base,id:"newer",text:"Newer independent post",createdAt:"2026-12-17T00:00:00Z"},
  {...base,id:"older",text:"Older independent post",createdAt:"2026-12-14T00:00:00Z"}
 ]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("**/api/likes?*",r=>r.fulfill({json:{count:0,liked:false}}));
 await page.route("**/api/comments?*",r=>r.fulfill({json:{count:0,comments:[],accepting:false}}));
 let releasePrimary!:()=>void,releaseAlternate!:()=>void,releaseRetry!:()=>void;
 const primaryGate=new Promise<void>(resolve=>{releasePrimary=resolve});
 const alternateGate=new Promise<void>(resolve=>{releaseAlternate=resolve});
 const retryGate=new Promise<void>(resolve=>{releaseRetry=resolve});
 let primaryRequests=0,alternateRequests=0;
 const headers={"access-control-allow-origin":"*"};
 await page.route("https://react-tweet.vercel.app/api/tweet/**",async r=>{
  if(r.request().url().endsWith(id)){primaryRequests++;await primaryGate;}
  return r.fulfill({status:503,headers,json:{error:"unavailable"}});
 });
 await page.route("https://api.fxtwitter.com/status/**",async r=>{
  if(r.request().url().endsWith(oldId))return r.fulfill({headers,json:{code:200,tweet:cachedTweet}});
  alternateRequests++;
  if(alternateRequests===1){await alternateGate;return r.fulfill({status:503,headers,json:{code:503}});}
  await retryGate;
  return r.fulfill({headers,json:{code:200,tweet:{id,text:"Eventually loaded X post",author:{name:"Example author",screen_name:"example"}}}});
 });
 try{
  await page.goto("/feed/",{waitUntil:"domcontentloaded"});
  const card=page.locator(".feed-post-shared-x").first(),older=page.locator(".feed-post-shared-x").last();
  await expect(card).toBeAttached();
  await expect.poll(()=>primaryRequests).toBeGreaterThan(0);
  await expect(older).toContainText("Cached older X post");
  await expect(card).toHaveCSS("display","none");
  await expect(older).toBeHidden();
  await expect(page.getByText("Older independent post")).toBeHidden();
  await expect(page.getByText("Newer independent post")).toBeVisible();
  await expect(card.locator(".feed-native-loading")).toHaveCount(0);
  await expect(card.locator(".feed-native-x")).toHaveCount(0);
  releasePrimary();
  await expect.poll(()=>alternateRequests,{timeout:12000}).toBe(1);
  await expect(card).toHaveCSS("display","none");
  await expect(older).toBeHidden();
  await expect(page.getByText("Older independent post")).toBeHidden();
  releaseAlternate();
  await expect(card.locator(".feed-native-fallback")).toBeVisible();
  await expect(older).toBeVisible();
  await expect(page.getByText("Older independent post")).toBeVisible();
  await card.getByRole("button",{name:"Reintentar vista previa"}).click();
  await expect.poll(()=>alternateRequests).toBe(2);
  await expect(card.locator(".feed-native-fallback")).toBeVisible();
  await expect(older).toBeVisible();
  await expect(page.getByText("Older independent post")).toBeVisible();
  releaseRetry();
  await expect(card.locator(".feed-native-x")).toContainText("Eventually loaded X post");
  await expect(card.getByRole("button",{name:"Me gusta",exact:true})).toBeVisible();
  const rects=await page.locator(".feed-timeline > .feed-post").evaluateAll(cards=>cards.map(card=>card.getBoundingClientRect().top));
  expect(rects).toEqual([...rects].sort((a,b)=>a-b));
 }finally{releasePrimary();releaseAlternate();releaseRetry()}
});


test("public X previews survive reload and refresh automatically without a blank card",async({page})=>{
 const nativeId="1234567890123456789",alternateId="1234567890123456790";
 const base={createdAt:"2026-12-16T00:00:00Z",visibility:"public",spoiler:false};
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[
  {...base,id:"native-cache",text:"https://x.com/example/status/"+nativeId},
  {...base,id:"alternate-cache",text:"https://x.com/example/status/"+alternateId}
 ]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 const user={id_str:"42",name:"Example author",screen_name:"example",profile_image_url_https:"https://pbs.twimg.com/profile_images/42/avatar_normal.jpg",verified:false,is_blue_verified:false};
 const entities={hashtags:[],urls:[],user_mentions:[],symbols:[],media:[]};
 let delayed=false,primaryRequests=0,alternateRequests=0;
 let releasePrimary!:()=>void,releaseAlternate!:()=>void;
 const primaryGate=new Promise<void>(resolve=>{releasePrimary=resolve});
 const alternateGate=new Promise<void>(resolve=>{releaseAlternate=resolve});
 await page.route("https://react-tweet.vercel.app/api/tweet/**",async r=>{
  const id=new URL(r.request().url()).pathname.split("/").pop();
  primaryRequests++;
  if(delayed)await primaryGate;
  if(id===alternateId)return r.fulfill({status:503,headers:{"access-control-allow-origin":"*"},json:{error:"unavailable"}});
  const text=delayed?"Updated native preview":"Initial native preview";
  return r.fulfill({headers:{"access-control-allow-origin":"*"},json:{data:{__typename:"Tweet",id_str:nativeId,text,display_text_range:[0,text.length],created_at:"2026-12-15T00:00:00Z",lang:"en",user,entities,favorite_count:1,conversation_count:0,reply_count:0,retweet_count:0}}});
 });
 await page.route("https://api.fxtwitter.com/status/**",async r=>{
  alternateRequests++;
  if(delayed)await alternateGate;
  return r.fulfill({headers:{"access-control-allow-origin":"*"},json:{code:200,tweet:{id:alternateId,text:delayed?"Updated alternate preview":"Initial alternate preview",author:{name:"Example author",screen_name:"example"}}}});
 });
 const nativeCard=page.locator(".feed-post-shared-x").first();
 const altCard=page.locator(".feed-post-shared-x").last();
 try{
  await page.goto("/feed/");
  await expect(nativeCard.locator(".feed-native-x")).toContainText("Initial native preview");
  await expect(altCard.locator(".feed-native-x")).toContainText("Initial alternate preview");
  await expect.poll(()=>page.evaluate(([a,b])=>{const rows=JSON.parse(localStorage.getItem("yojohan:public-x-preview:v1")||"{}");return [rows[a]?.kind,rows[b]?.kind]},[nativeId,alternateId])).toEqual(["native","alternate"]);
  delayed=true;primaryRequests=0;alternateRequests=0;
  await page.reload({waitUntil:"domcontentloaded"});
  await expect.poll(()=>primaryRequests).toBeGreaterThanOrEqual(2);
  await expect(nativeCard).toBeVisible();
  await expect(altCard).toBeVisible();
  await expect(nativeCard.locator(".feed-native-x")).toContainText("Initial native preview");
  await expect(altCard.locator(".feed-native-x")).toContainText("Initial alternate preview");
  releasePrimary();
  await expect(nativeCard.locator(".feed-native-x")).toContainText("Updated native preview");
  await expect.poll(()=>alternateRequests,{timeout:12000}).toBeGreaterThan(0);
  await expect(altCard.locator(".feed-native-x")).toContainText("Initial alternate preview");
  releaseAlternate();
  await expect(altCard.locator(".feed-native-x")).toContainText("Updated alternate preview");
  await expect(page.locator(".feed-native-loading")).toHaveCount(0);
 }finally{releasePrimary();releaseAlternate()}
});

test("Feed photo galleries scroll horizontally for native X, alternate X and original posts",async({page})=>{
 const nativeId="1234567890123456789",alternateId="1234567890123456790";
 const base={createdAt:"2026-12-16T00:00:00Z",visibility:"public",spoiler:false};
 const photos=[1,2,3].map(i=>"https://pbs.twimg.com/media/carousel-"+i+".jpg");
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[
  {...base,id:"native-photos",text:"https://x.com/example/status/"+nativeId},
  {...base,id:"alternate-photos",text:"https://x.com/example/status/"+alternateId},
  {...base,id:"original-photos",text:"Original gallery",gallery:photos},
  {...base,id:"single-photo",text:"Single image",media:{kind:"image",url:photos[0]}}
 ]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("**/api/likes?*",r=>r.fulfill({json:{count:0,liked:false}}));
 await page.route("**/api/comments?*",r=>r.fulfill({json:{count:0,comments:[],accepting:false}}));
 const user={id_str:"42",name:"Example author",screen_name:"example",profile_image_url_https:"https://pbs.twimg.com/profile_images/42/avatar_normal.jpg",verified:false,is_blue_verified:false};
 const tweet={__typename:"Tweet",id_str:nativeId,text:"Native photos",display_text_range:[0,13],created_at:"2026-12-15T00:00:00Z",lang:"en",user,entities:{hashtags:[],urls:[],user_mentions:[],symbols:[],media:[]},favorite_count:1,conversation_count:0,reply_count:0,retweet_count:0,mediaDetails:photos.map(url=>({type:"photo",media_url_https:url,original_info:{width:640,height:360,focus_rects:[]}}))};
 await page.route("https://react-tweet.vercel.app/api/tweet/**",r=>r.request().url().endsWith(nativeId)?r.fulfill({headers:{"access-control-allow-origin":"*"},json:{data:tweet}}):r.fulfill({status:503,headers:{"access-control-allow-origin":"*"},json:{error:"unavailable"}}));
 await page.route("https://api.fxtwitter.com/status/**",r=>r.fulfill({headers:{"access-control-allow-origin":"*"},json:{code:200,tweet:{id:alternateId,text:"Alternate photos",author:{name:"Example author",screen_name:"example"},media:{photos:photos.map(url=>({url}))}}}}));
 await page.route("https://pbs.twimg.com/**",r=>r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="purple"/></svg>'}));
 await page.emulateMedia({reducedMotion:"reduce"});
 await page.setViewportSize({width:390,height:850});
 await page.goto("/feed/");
 await expect(page.locator(".feed-photo-carousel")).toHaveCount(3,{timeout:15000});
 await expect(page.locator(".feed-post").filter({hasText:"Single image"}).locator(".feed-media")).toBeVisible();
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:850});
  for(const carousel of await page.locator(".feed-photo-carousel").all()){
   const rail=carousel.locator(".feed-photo-rail");
   await expect(rail.locator("img")).toHaveCount(3);
   await expect(rail.locator("a").first()).toHaveAttribute("href",photos[0]);
   await rail.evaluate(el=>el.scrollLeft=0);
   await expect.poll(()=>rail.evaluate(el=>el.scrollWidth>el.clientWidth&&el.scrollLeft<=2)).toBe(true);
   const first=rail.locator(".feed-photo-slide").first(),second=rail.locator(".feed-photo-slide").nth(1);
   const a=(await first.boundingBox())!,b=(await second.boundingBox())!,outer=(await rail.boundingBox())!;
   expect(Math.abs(a.y-b.y)).toBeLessThan(2);
   expect(b.x).toBeGreaterThan(a.x);
   expect(b.x).toBeLessThan(outer.x+outer.width);
   const next=carousel.getByRole("button",{name:"Imagen siguiente"});
   const prev=carousel.getByRole("button",{name:"Imagen anterior"});
   await next.click();
   await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(10);
   await prev.click();
   await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeLessThanOrEqual(2);
   await rail.focus();
   await rail.press("ArrowRight");
   await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(10);
  }
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});

test("FxTwitter fallback preserves quoted posts, their own media and unavailable quotes",async({page})=>{
 const id="2137754765828460931",quoteId="2114567697677619408",second="2137754765828460932";
 const author={name:"Example parent",screen_name:"example"};
 const quoted={id:quoteId,text:"Quoted calendar example",author:{name:"Quoted author",screen_name:"quoted",avatar_url:"https://pbs.twimg.com/profile_images/42/avatar.jpg"},media:{photos:[{url:"https://pbs.twimg.com/media/quote1.jpg"},{url:"https://pbs.twimg.com/media/quote2.jpg"},{url:"https://pbs.twimg.com/media/quote3.jpg"},{url:"https://evil.example/image.jpg"}],videos:[{thumbnail_url:"https://pbs.twimg.com/media/quotevideo.jpg",url:"https://video.twimg.com/quotevideo.mp4",type:"video"}]}};
 const root={id,text:"Parent post",author,media:{photos:[{url:"https://pbs.twimg.com/media/parent.jpg"}]},quote:quoted};
 const base={createdAt:"2026-12-29T00:00:00Z",visibility:"public",spoiler:false};
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[{...base,id:"quoted",text:"https://x.com/i/web/status/"+id},{...base,id:"unavailable",text:"https://x.com/i/web/status/"+second}]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("**/api/likes?*",r=>r.fulfill({json:{count:0,liked:false}}));
 await page.route("**/api/comments?*",r=>r.fulfill({json:{count:0,comments:[],accepting:false}}));
 await page.route("https://react-tweet.vercel.app/api/tweet/**",r=>r.fulfill({status:400,headers:{"access-control-allow-origin":"*"},json:{error:"Not available"}}));
 await page.route("https://api.fxtwitter.com/status/**",r=>r.fulfill({headers:{"access-control-allow-origin":"*"},json:{code:200,tweet:r.request().url().endsWith(id)?root:{id:second,text:"Parent with unavailable quote",author,quote:{type:"tombstone",id:quoteId,reason:"deleted"}}}}));
 await page.route("https://pbs.twimg.com/**",r=>r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="purple"/></svg>'}));
 await page.goto("/feed/");
 const card=page.locator(".feed-post-shared-x").filter({hasText:"Parent post"});
 const quote=card.getByRole("region",{name:"Publicación citada"});
 await expect(quote).toContainText("Quoted calendar example");
 await expect(quote).toContainText("Quoted author");
 await expect(quote.getByRole("link",{name:"Ver publicación citada de Quoted author en X"})).toHaveAttribute("href","https://x.com/i/web/status/"+quoteId);
 await expect(card.locator("img[src*='parent.jpg']")).toHaveCount(1);
 await expect(quote.locator("img[src*='parent.jpg']")).toHaveCount(0);
 await expect(quote.locator(".feed-photo-slide")).toHaveCount(3);
 await expect(quote.locator("img[src*='evil.example']")).toHaveCount(0);
 await expect(quote.getByRole("button",{name:"Reproducir video"})).toBeVisible();
 await expect(quote.locator("img[src*='quotevideo.jpg']")).toBeVisible();
 const rail=quote.locator(".feed-photo-rail");
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:900});
  await expect(quote).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await expect.poll(()=>rail.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
 }
 await quote.getByRole("button",{name:"Imagen siguiente"}).click();
 await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
 const unavailable=page.locator(".feed-post-shared-x").filter({hasText:"Parent with unavailable quote"});
 await expect(unavailable).toContainText("Publicación citada no disponible");
 await expect(unavailable).toContainText("Parent with unavailable quote");
 await page.reload();
 await expect(page.locator(".feed-native-quote").filter({hasText:"Quoted calendar example"}).locator(".feed-photo-slide")).toHaveCount(3);
});
