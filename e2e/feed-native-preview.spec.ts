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
 let unavailable=false,requests=0;
 const user={id_str:"42",name:"Example author",screen_name:"example",profile_image_url_https:"https://pbs.twimg.com/profile_images/42/avatar_normal.jpg",verified:false,is_blue_verified:false};
 const entities={hashtags:[],urls:[],user_mentions:[],symbols:[],media:[]};
 const tweet={__typename:"Tweet",id_str:id,text:"Native X post",display_text_range:[0,13],created_at:"2026-12-15T00:00:00Z",lang:"en",user,entities,favorite_count:25,conversation_count:2,reply_count:2,retweet_count:1,quoted_tweet:{id_str:"1234567890123456790",text:"Quoted example",display_text_range:[0,14],created_at:"2026-12-14T00:00:00Z",lang:"en",user,entities}};
 await page.route("https://react-tweet.vercel.app/api/tweet/**",r=>{requests++;return unavailable?r.fulfill({status:503,json:{error:"unavailable"}}):r.fulfill({headers:{"access-control-allow-origin":"*"},json:{data:tweet}})});
 await page.goto("/feed/?feedStyle=classic");
 await expect(page.locator(".feed-post-shared-x")).toHaveCSS("background-color","rgb(255, 255, 255)");
 await expect(page.locator(".feed-x-video-frame")).toHaveAttribute("src",/[?&]theme=light/);
 expect(requests).toBe(0);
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
 unavailable=true;await page.reload();
 await expect(page.locator(".feed-native-fallback")).toBeVisible({timeout:12000});
 await expect(page.locator(".feed-native-fallback a")).toHaveAttribute("href","https://x.com/i/web/status/"+id);
 await expect(page.locator(".feed-native-fallback iframe")).toHaveAttribute("src",/[?&]theme=dark/);
});

test("Native X video uses violet controls and preserves the poster after media failure",async({page})=>{
 const id="1234567890123456789";
 const user={id_str:"42",name:"Example author",screen_name:"example",profile_image_url_https:"https://pbs.twimg.com/profile_images/42/avatar_normal.jpg",verified:false,is_blue_verified:false};
 const tweet={__typename:"Tweet",id_str:id,text:"Video example",display_text_range:[0,13],created_at:"2026-12-15T00:00:00Z",lang:"en",user,entities:{hashtags:[],urls:[],user_mentions:[],symbols:[],media:[]},favorite_count:2,conversation_count:0,mediaDetails:[{type:"video",media_url_https:"https://pbs.twimg.com/media/example.jpg",original_info:{width:640,height:360,focus_rects:[]},video_info:{aspect_ratio:[16,9],variants:[{content_type:"application/x-mpegURL",url:"https://video.twimg.com/example.m3u8"},{content_type:"video/mp4",bitrate:256000,url:"https://video.twimg.com/example.mp4"}]}}]};
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[{id:"video",text:"https://x.com/example/status/"+id,createdAt:"2026-12-16T00:00:00Z",visibility:"public",spoiler:false}]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("https://react-tweet.vercel.app/api/tweet/**",r=>r.fulfill({headers:{"access-control-allow-origin":"*"},json:{data:tweet}}));
 await page.route("https://platform.twitter.com/**",r=>r.fulfill({contentType:"text/html",body:"<title>Official player</title>"}));
 await page.route("https://video.twimg.com/**",r=>r.fulfill({status:403,body:"Forbidden"}));
 for(const width of [1280,390]){
  await page.setViewportSize({width,height:850});
  await page.goto("/feed/");
  const video=page.locator(".feed-native-x video");
  await expect(video).toBeVisible();
  await expect(video).toHaveJSProperty("playsInline",true);
  await expect(video.locator("source")).toHaveAttribute("src","https://video.twimg.com/example.mp4");
  await expect(page.locator(".feed-native-fallback")).toHaveCount(0);
  const play=page.getByRole("button",{name:"View video on X"});
  await expect(play).toHaveCSS("background-color","rgb(118, 81, 181)");
  if(width===390){
   await play.click();
   await expect(page.locator(".feed-native-x video")).toHaveCount(0);
   await expect(page.locator(".feed-native-x")).toContainText("Video example");
   await expect(page.locator(".feed-native-x img[src*='pbs.twimg.com/media/example.jpg']")).toBeVisible();
   await expect(page.getByRole("link",{name:"Ver video en X ↗",exact:true})).toHaveAttribute("href","https://x.com/i/web/status/"+id);
   await expect(page.locator(".feed-native-fallback iframe")).toHaveCount(0);
  }
  await page.getByRole("button",{name:"Usar reproductor de X"}).click();
  await expect(page.locator(".feed-native-fallback iframe")).toHaveAttribute("src",/[?&]theme=dark/);
  await expect(page.locator(".feed-native-fallback a")).toHaveAttribute("href","https://x.com/i/web/status/"+id);
  await expect(page.locator(".feed-post")).toHaveCSS("background-color","rgb(27, 24, 39)");
 }
});
