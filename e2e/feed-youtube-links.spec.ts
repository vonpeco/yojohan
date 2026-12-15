import {test,expect} from "@playwright/test";
test.use({serviceWorkers:"block"});
test("YouTube text links and attachments are playable on demand with direct fallback",async({page})=>{
 const id="M7lc1UVf-VE";
 const base={createdAt:"2025-01-01T00:00:00Z",visibility:"public",spoiler:false};
 await page.route("**/api/publication?slug=*",route=>route.fulfill({json:{publication:{challenges:[],feedPosts:[
 {...base,id:"yt-text",text:"Mirá este video\nhttps://youtu.be/"+id+"?t=42"},
 {...base,id:"yt-attached",text:"https://www.youtube.com/watch?v="+id,media:{kind:"video",url:"https://youtu.be/"+id}},
 {...base,id:"yt-spoiler",spoiler:true,text:"https://youtu.be/"+id}
 ]}}}));
 await page.route("https://www.youtube-nocookie.com/**",route=>route.fulfill({contentType:"text/html",body:"<title>Mock player</title>"}));
 await page.goto("/feed/");
 const text=page.locator("article.feed-post").filter({hasText:"Mirá"});
 await expect(text.locator(".feed-text")).toHaveText("Mirá este video");
 await expect(text.getByRole("link",{name:"Ver en YouTube"})).toHaveAttribute("href","https://www.youtube.com/watch?v="+id+"&t=42");
 await expect(page.locator("article.feed-post").nth(1).locator(".feed-text")).toHaveCount(0);
 await expect(page.locator("article.feed-post .feed-text")).not.toContainText("https://");
 await expect(text.getByRole("button",{name:"Reproducir video de YouTube"})).toBeVisible();
 await expect(page.locator("iframe[title='Video de YouTube']")).toHaveCount(0);
 await text.getByRole("button",{name:"Reproducir video de YouTube"}).click();
 await expect(text.locator("iframe")).toHaveAttribute("src",/start=42/);
 await expect(text.getByRole("link",{name:"Ver en YouTube"})).toBeVisible();
 await text.getByRole("button",{name:"Cerrar reproductor"}).click();
 await expect(text.locator("iframe")).toHaveCount(0);
 await expect(page.getByRole("button",{name:"Reproducir video de YouTube"})).toHaveCount(2);
});
