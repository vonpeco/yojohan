import {test,expect} from "@playwright/test";
test.use({serviceWorkers:"block"});
for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 test("Feed media and text share the X width cap at "+viewport.width,async({page})=>{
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
  await page.goto("/feed/");
  const x=page.locator(".feed-x-video-viewport");
  await expect(x).toBeVisible();
  const cap=(await x.boundingBox())!.width;
  expect(cap).toBeLessThanOrEqual(413);
  if(viewport.width===1440)expect(cap).toBeGreaterThan(411);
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
   const expected=cap-(viewport.width<=600?24:0);
   expect(Math.abs(bounds.width-expected)).toBeLessThanOrEqual(1);
   if(viewport.width<=600){
    const card=(await item.locator("xpath=ancestor::article").boundingBox())!;
    expect(Math.abs(bounds.x-card.x-12)).toBeLessThanOrEqual(1);
    expect(Math.abs(card.x+card.width-bounds.x-bounds.width-12)).toBeLessThanOrEqual(1);
   }
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 });
}
