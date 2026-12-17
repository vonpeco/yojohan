import {test,expect} from "@playwright/test";
test.use({serviceWorkers:"block"});
for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 for(const classic of [false,true]) test(`${classic?"Classic":"Native"} Feed media and text share the content rail at ${viewport.width}`,async({page})=>{
  await page.setViewportSize(viewport);
  const base={createdAt:"2025-01-01T00:00:00Z",visibility:"public",spoiler:false};
  await page.route("**/api/publication?slug=*",route=>route.fulfill({json:{publication:{challenges:[],feedPosts:[
   {...base,id:"x",text:"Twitter example https://x.com/example/status/1234567890"},
   {...base,id:"yt",text:"YouTube example https://youtu.be/M7lc1UVf-VE"},
   {...base,id:"image",text:"Image example",media:{kind:"image",url:"https://example.com/photo.svg"}},
   {...base,id:"gallery",text:"Gallery example",gallery:["https://example.com/photo.svg","https://example.com/photo.svg?2"]},
   {...base,id:"video",text:"Video example",media:{kind:"video",url:"https://example.com/video.mp4"}},
   {...base,id:"text",text:"Text example "+"Long text for wrapping. ".repeat(20)}
  ]}}}));
  await page.route("https://platform.twitter.com/**",route=>route.fulfill({contentType:"text/html",body:"<title>Mock X</title>"}));
  await page.route("https://example.com/photo.svg*",route=>route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600"><rect width="1000" height="600" fill="purple"/></svg>'}));
  await page.route("https://example.com/video.mp4",route=>route.abort());
  const user={id_str:"42",name:"Example author",screen_name:"example",profile_image_url_https:"https://pbs.twimg.com/profile_images/42/avatar_normal.jpg",verified:false,is_blue_verified:false};
  const tweet={__typename:"Tweet",id_str:"1234567890",text:"Native X post",display_text_range:[0,13],created_at:"2025-01-01T00:00:00Z",lang:"en",user,entities:{hashtags:[],urls:[],user_mentions:[],symbols:[],media:[]},favorite_count:1,conversation_count:0,reply_count:0,retweet_count:0};
  await page.route("https://react-tweet.vercel.app/api/tweet/**",route=>route.fulfill({headers:{"access-control-allow-origin":"*"},json:{data:tweet}}));
  await page.goto(classic?"/feed/?feedStyle=classic":"/feed/");
  const x=page.locator(classic?".feed-x-video-viewport":".feed-native-x");
  await expect(x).toBeVisible();
  const cap=(await x.boundingBox())!.width;
  const cardBounds=(await x.locator("xpath=ancestor::article").boundingBox())!;
  expect(cap).toBeCloseTo(cardBounds.width-(classic?0:2),0);
  if(classic) {
   expect(cap).toBeLessThanOrEqual(413);
   if(viewport.width===1440)expect(cap).toBeGreaterThan(411);
  } else {
   await expect(x).toContainText("Native X post");
   if(viewport.width===1440)expect(cap).toBeGreaterThan(413);
   else expect(cap).toBeGreaterThanOrEqual(viewport.width*.9);
  }
  for(const selector of [".feed-youtube",".feed-gallery",".feed-media",".feed-text",".feed-public-actions"]){
   const items=page.locator("article.feed-post "+selector);
   expect(await items.count()).toBeGreaterThan(0);
   for(const item of await items.all()){
    await expect(item).toBeVisible();
    const width=(await item.boundingBox())!.width;
    expect(width).toBeLessThanOrEqual(cap+1);
   }
  }
  for(const selector of [".feed-youtube",".feed-gallery"]){
   const item=page.locator(selector).first();
   const bounds=(await item.boundingBox())!;
   const expected=cap-24;
   expect(Math.abs(bounds.width-expected)).toBeLessThanOrEqual(1);
   const card=(await item.locator("xpath=ancestor::article").boundingBox())!;
   const gutter=classic?12:13;
   expect(Math.abs(bounds.x-card.x-gutter)).toBeLessThanOrEqual(1);
   expect(Math.abs(card.x+card.width-bounds.x-bounds.width-gutter)).toBeLessThanOrEqual(1);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 });
}
