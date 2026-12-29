import { test, expect } from "@playwright/test";
test("Public menu remains expanded and content aligned across sections",async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.goto("/share/vonpeco-challenges");
 const nav=page.getByRole("navigation",{name:"Secciones"});
 const content=page.locator(".public-section-content");
 await expect(nav).toBeVisible();
 await expect(page.locator(".public-footer > span").first()).toHaveText("yojohan.");
 await expect(page.locator(".public-footer > span").last()).toContainText("Actualizado");
 await expect(page.locator(".public-profile-card")).toBeVisible();
 await expect(page.locator(".public-profile-card")).toHaveAttribute("href","https://myanimelist.net/profile/VonPeco");
 await expect(nav.locator('a[aria-label="MyAnimeList"]')).toHaveCount(0);
 await expect(page.locator(".mal-banner")).toHaveCount(0);
 await expect(nav.locator(".public-nav-toggle")).toHaveCount(0);
 for(const name of ["Feed","Challenges","Schedule","Ask Peco","Statistics"]){
  await expect(nav.getByRole("button",{name,exact:true}).locator("span")).toBeVisible();
 }
 const before=await content.boundingBox();
 await nav.getByRole("button",{name:"Challenges",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Challenges",exact:true})).toBeVisible();
 expect((await content.boundingBox())?.x).toBe(before?.x);
 await nav.getByRole("button",{name:"Statistics",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Statistics",exact:true})).toBeVisible();
 expect((await content.boundingBox())?.x).toBe(before?.x);
 await page.setViewportSize({width:1000,height:850});
 await expect(nav.getByRole("button",{name:"Feed",exact:true}).locator("span")).toBeVisible();
 await page.setViewportSize({width:390,height:844});
 await expect(nav.getByRole("button",{name:"More",exact:true})).toHaveClass(/active/);
 await expect(nav.getByRole("button")).toHaveCount(5);
 await nav.getByRole("button",{name:"More",exact:true}).click();await expect(nav.getByRole("button",{name:"Statistics",exact:true})).toBeVisible();await expect(nav.getByRole("link",{name:"MyAnimeList",exact:true})).toHaveCount(0);await nav.getByRole("button",{name:"Close More",exact:true}).click();
 await expect(nav.getByRole("button",{name:"Feed",exact:true}).locator("span")).toBeVisible();
 await expect(page.locator(".public-profile-card")).toBeHidden();
});

test("only the feed owner can compose and publish from the mobile public page", async ({page}) => {
  await page.setViewportSize({width:390, height:844});
  await page.route("**/api/animelist?*", route => route.fulfill({json:{data:[], paging:{}}}));
  await page.route("**/api/workspace?*", route => route.fulfill({json:{version:0, record:null}}));
  let isOwner = false;
  let posted = 0;
  await page.route("**/api/publication?*", async route => {
    const publication = {challenges:[], feedPosts:[]};
    if (route.request().method() === "GET") return route.fulfill({json:{publication}});
    if (!isOwner) return route.fulfill({status:403, json:{error:"Sin autorización"}});
    const {payload} = route.request().postDataJSON();
    if (payload.action === "verify") return route.fulfill({json:{ok:true}});
    posted++;
    return route.fulfill({json:{ok:true, publication:{...publication, feedPosts:[payload.post]}}});
  });
  const editor = page.getByRole("textbox", {name:"Publicación", exact:true});
  await page.goto("/share/vonpeco-challenges");
  await expect(page.getByRole("heading", {name:"Feed", exact:true})).toBeVisible();
  await expect(editor).toHaveCount(0);

  await page.evaluate(() => {
    localStorage.setItem("awc2027-vonpeco-workspace-v1", JSON.stringify({
      syncCode:"a".repeat(32) + "." + "b".repeat(64),
    }));
  });
  const denied = page.waitForResponse(response => response.request().method() === "POST" && response.status() === 403);
  await page.reload();
  await denied;
  await expect(editor).toHaveCount(0);

  isOwner = true;
  await page.reload();
  await expect(editor).toBeVisible();
  await expect(page.getByRole("button", {name:"Visibilidad: Pública"})).toBeVisible();
  await expect(page.getByRole("searchbox", {name:"Buscar publicaciones"})).toHaveCount(0);
  await page.getByRole("button", {name:"Más opciones"}).click();
  await editor.fill("Un borrador");
  await page.getByRole("button", {name:"Guardar borrador"}).click();
  await expect(page.getByText("Borradores (1)")).toBeVisible();
  expect(posted).toBe(0);

  await editor.fill("Nuevo episodio");
  await page.getByRole("button", {name:"Post", exact:true}).click();
  await expect(page.locator(".feed-post").getByText("Nuevo episodio")).toBeVisible();
  expect(posted).toBe(1);
});

test("Classic X posts use link-only fallback without official iframe", async ({page}) => {
  const id = "1234567890123456789";
  await page.route("**/api/publication?*", route => route.fulfill({json:{publication:{
    challenges:[],
    feedPosts:[{id:"test-x",animeTitle:"Kidou Senshi Victory Gundam",episode:28,text:"https://x.com/example/status/" + id,createdAt:"2026-12-06T00:00:00Z",spoiler:false,pinned:true}],
  }}}));
  await page.route("https://react-tweet.vercel.app/api/tweet/**",r=>r.fulfill({status:503,json:{error:"unavailable"}}));
  await page.goto("/share/vonpeco-challenges?feedStyle=classic");
  await expect(page.locator(".feed-native-fallback a")).toHaveAttribute("href","https://x.com/i/web/status/"+id);
  await expect(page.getByRole("button", {name:"View video on X"})).toHaveCount(0);
  await expect(page.locator(".feed-post-author time")).toHaveAttribute("datetime","2026-12-06T00:00:00Z");
  await expect(page.locator(".feed-byline .feed-pinned")).toHaveText("Publicación fijada");
  await expect(page.locator(".feed-anime-context span").first()).toHaveCSS("font-size","16px");
  await expect(page.locator(".feed-anime-context span").last()).toHaveCSS("font-size","16px");
  await expect(page.locator(".feed-x-card iframe")).toHaveCount(0);
  const player = page.locator(".feed-native-fallback");
  await expect(page.getByRole("link",{name:/Ver post en X/})).toHaveCount(0);
  await expect(page.locator(".public-feed-heading")).toHaveCSS("border-bottom-width","0px");
  const viewport = page.locator(".feed-x-card");
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({width, height:844});
    const byline = page.locator(".feed-post-author .feed-byline");
    await expect(byline).toHaveCSS("flex-wrap","nowrap");
    const frameBounds = (await player.boundingBox())!;
    const viewportBounds = (await viewport.boundingBox())!;
    expect(frameBounds.width).toBeLessThanOrEqual(viewportBounds.width+1);
    expect(viewportBounds.width).toBeLessThanOrEqual(413);
    expect(frameBounds.height).toBeGreaterThan(0);
    expect(viewportBounds.x + viewportBounds.width).toBeLessThanOrEqual(width);
    if(width<=600){
      const body=page.locator(".feed-timeline .feed-post-content").first();
      const author=page.locator(".feed-timeline .feed-post-author").first();
      const avatar=author.locator(".feed-avatar");
      await expect(body).toHaveCSS("padding-left","0px");
      await expect(avatar).toHaveCSS("position","static");
      const bounds=(await body.boundingBox())!;
      const authorBounds=(await author.boundingBox())!;
      expect(authorBounds.x).toBeCloseTo(bounds.x,0);
      expect(authorBounds.y+authorBounds.height).toBeLessThanOrEqual(viewportBounds.y);
      expect(viewportBounds.width).toBeGreaterThanOrEqual(width*0.90);
      expect(viewportBounds.x).toBeCloseTo(width-(viewportBounds.x+viewportBounds.width),0);
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    }else{
      await expect(page.locator(".feed-timeline .feed-post-content").first()).toHaveCSS("padding-left","0px");
      await expect(page.locator(".feed-post-author .feed-avatar")).toHaveCSS("position","static");
      const authorBounds=(await page.locator(".feed-post-author").boundingBox())!;
      expect(authorBounds.y+authorBounds.height).toBeLessThanOrEqual(viewportBounds.y+1);
    }
  }
});


test("Desktop sidebar stays anchored while a long mixed-media feed scrolls",async({page})=>{
 await page.setViewportSize({width:1440,height:650});
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:Array.from({length:24},(_,i)=>({id:"scroll-"+i,text:"Feed entry "+i+" "+(i%2===0?"https://x.com/example/status/1234567890":"https://youtu.be/M7lc1UVf-VE"),createdAt:"2025-01-01T00:00:00Z",visibility:"public",spoiler:false}))}}}));
 await page.route("https://react-tweet.vercel.app/api/tweet/**",r=>r.fulfill({status:503,json:{error:"unavailable"}}));
 await page.route("https://platform.twitter.com/**",r=>r.fulfill({contentType:"text/html",body:"<title>Mock X</title>"}));
 await page.goto("/feed/");
 const rail=page.locator(".public-sidebar");
 const content=page.locator(".public-section-content");
 await expect(rail).toBeVisible();
 await expect(page.locator("article.feed-post")).toHaveCount(24);
 await expect(page.locator(".feed-native-fallback")).toHaveCount(12);
 await expect(page.locator(".feed-native-fallback iframe")).toHaveCount(0);
 await expect(page.locator(".feed-native-fallback a")).toHaveCount(12);
 await expect(rail).toHaveCSS("position","sticky");
 await expect(rail).toHaveCSS("scrollbar-width","none");
 await expect(rail).toHaveCSS("overflow-y","auto");
 await page.evaluate(()=>window.scrollTo(0,400));
 await expect.poll(async()=>Math.round((await rail.boundingBox())!.y)).toBe(16);
 const before=(await rail.boundingBox())!;
 await page.evaluate(()=>window.scrollTo(0,900));
 await expect.poll(async()=>Math.round((await rail.boundingBox())!.y)).toBe(16);
 const after=(await rail.boundingBox())!;
 expect(after.x).toBeCloseTo(before.x,0);
 expect(after.x+after.width).toBeLessThan((await content.boundingBox())!.x);
 expect(after.y+after.height).toBeLessThanOrEqual(650-16+1);
 expect(await rail.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
 await rail.evaluate(el=>el.scrollTop=el.scrollHeight);
 await expect.poll(()=>rail.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
 expect(await page.evaluate(()=>window.scrollY)).toBe(900);
 await expect(rail.getByRole("button",{name:"Favorites by Year",exact:true})).toBeInViewport();
 await expect(rail.getByRole("button",{name:"Music",exact:true})).toBeInViewport();
 await page.setViewportSize({width:390,height:844});
 await expect(rail.locator("nav")).toHaveCSS("position","fixed");
 await expect(rail.locator(".public-profile-card")).toBeHidden();
});


test("Orbit fits inside the same Feed canvas at desktop and laptop widths",async({page})=>{
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[{id:"desktop-rail",text:"Feed rail layout",createdAt:"2026-12-16T00:00:00Z",spoiler:false,visibility:"public"}]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("**/api/schedule",r=>r.fulfill({json:[]}));
 await page.route("**/api/ask?*",r=>r.fulfill({json:{accepting:false,questions:[]}}));
 await page.setViewportSize({width:1024,height:900});
 await page.goto("/feed/");
 const orbit=page.getByRole("complementary",{name:"My Orbit"});
 await expect(orbit).toBeVisible();
 await expect(page.locator("article.feed-post")).toHaveCount(1);
 for(const width of [980,1024,1280,1440]){
  await page.setViewportSize({width,height:900});
  const [header,sidebar,content,right]=await Promise.all([
   page.locator(".public-identity").boundingBox(),page.locator(".public-sidebar").boundingBox(),
   page.locator(".public-section-content").boundingBox(),orbit.boundingBox()
  ]);
  expect(header&&sidebar&&content&&right).toBeTruthy();
  expect(sidebar!.x).toBeCloseTo(header!.x,0);
  expect(right!.x+right!.width).toBeCloseTo(header!.x+header!.width,0);
  expect(right!.y).toBeCloseTo(sidebar!.y,0);
  expect(right!.x).toBeGreaterThanOrEqual(content!.x+content!.width);
  const card=(await page.locator("article.feed-post").boundingBox())!;
  expect(card.x-content!.x).toBeCloseTo(27,0);
  expect(card.width).toBeCloseTo(content!.width*.9,0);
  expect(card.x+card.width).toBeLessThanOrEqual(right!.x);
  expect(card.x-sidebar!.x-sidebar!.width).toBeCloseTo(51,0);
  expect(right!.width).toBeCloseTo(200,0);
  expect(header!.width).toBeCloseTo(sidebar!.width+content!.width+right!.width+48,0);

  await expect(orbit).toHaveCSS("position","static");
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 }
 const feedHeader=(await page.locator(".public-identity").boundingBox())!;
 const feedSidebar=(await page.locator(".public-sidebar").boundingBox())!;
 await page.getByRole("navigation",{name:"Secciones"}).getByRole("button",{name:"Challenges",exact:true}).click();
 await expect(orbit).toHaveCount(0);
 const otherHeader=(await page.locator(".public-identity").boundingBox())!;
 const otherSidebar=(await page.locator(".public-sidebar").boundingBox())!;
 expect(otherHeader.x).toBeCloseTo(feedHeader.x,0);
 expect(otherHeader.width).toBeCloseTo(feedHeader.width,0);
 expect(otherSidebar.x).toBeCloseTo(feedSidebar.x,0);
 await page.getByRole("navigation",{name:"Secciones"}).getByRole("button",{name:"Feed",exact:true}).click();
 await page.setViewportSize({width:390,height:844});
 await expect(orbit).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test("Mobile header retains the logo and opens real search, activity and profile panels",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const feedPosts=[{id:"one",text:"Gundam discussion",createdAt:"2026-12-15T00:00:00Z",spoiler:false,visibility:"public"},{id:"two",text:"Other post",createdAt:"2026-12-14T00:00:00Z",spoiler:false,visibility:"public"}];
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("**/api/likes?*",r=>r.fulfill({json:{count:2,liked:false}}));
 await page.route("**/api/comments?*",r=>r.fulfill({json:{count:1,comments:[],accepting:false}}));
 await page.route("**/api/schedule",r=>r.fulfill({json:[]}));
 await page.goto("/feed/");
 const header=page.locator(".public-identity");
 await expect(header.locator(".brand-mark")).toHaveAttribute("src",/icon\.svg$/);
 await expect(header.locator(".brand-mark")).toBeVisible();
 await expect(header).toHaveCSS("position","sticky");
 await header.getByRole("button",{name:"Buscar en el Feed"}).click();
 await header.getByRole("searchbox",{name:"Buscar publicaciones"}).fill("Gundam");
 await expect(page.locator(".feed-post")).toHaveCount(1);
 await expect(page.locator(".feed-post")).toContainText("Gundam discussion");
 await header.getByRole("button",{name:"Cerrar búsqueda"}).click();
 await expect(page.locator(".feed-post")).toHaveCount(2);
 await header.getByRole("button",{name:"Actividad del Feed"}).click();
 await expect(header.getByRole("region",{name:"Actividad reciente"})).toBeVisible();
 const activity=header.locator(".mobile-activity-row").filter({hasText:"Gundam discussion"});
 await expect(activity).toContainText("2");
 await expect(activity).toContainText("1");
 await header.getByRole("button",{name:"Perfil y cuenta"}).click();
 await expect(header.getByRole("link",{name:"MyAnimeList"})).toBeVisible();
 await header.getByRole("button",{name:"Perfil y cuenta"}).click();
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});
  const brand=(await header.locator(".brand").boundingBox())!;
  const actions=(await header.locator(".mobile-header-actions").boundingBox())!;
  expect(brand.x+brand.width).toBeLessThanOrEqual(actions.x+1);
  expect(Math.abs(brand.y+brand.height/2-actions.y-actions.height/2)).toBeLessThan(4);
 }
 await page.setViewportSize({width:1280,height:900});
 await expect(header.locator(".mobile-header-actions")).toBeHidden();
 await expect(header.locator(".brand-tagline")).toBeVisible();
});

test("Classic Feed posts share integrated white cards and source-specific content on mobile and desktop",async({page})=>{
 const feedPosts=[
  {id:"shared-x",text:"https://x.com/example/status/1234567890123456789",tags:["X"],createdAt:"2026-12-15T00:00:00Z",spoiler:false,visibility:"public"},
  {id:"original",text:"Una publicación original",tags:["Gundam"],media:{kind:"image",url:"https://example.com/cover.png"},createdAt:"2026-12-14T00:00:00Z",spoiler:false,visibility:"public"},
  {id:"youtube",text:"https://www.youtube.com/watch?v=M7lc1UVf-VE",createdAt:"2026-12-13T00:00:00Z",spoiler:false,visibility:"public"}
 ];
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("**/api/likes?*",r=>r.fulfill({json:{count:0,liked:false}}));
 await page.route("**/api/comments?*",r=>r.fulfill({json:{count:0,comments:[],accepting:false}}));
 await page.route("https://react-tweet.vercel.app/api/tweet/**",r=>r.fulfill({status:503,json:{error:"unavailable"}}));
 await page.setViewportSize({width:390,height:844});
 await page.goto("/feed/?feedStyle=classic");
 const card=page.locator(".feed-post-shared-x");
 const original=page.locator(".feed-post").filter({hasText:"Una publicación original"});
 await expect(card).toHaveCount(1);
 await expect(card).toHaveCSS("background-color","rgb(255, 255, 255)");
 await expect(card.locator(".feed-shared-x-label")).toBeVisible();
 await expect(card.getByText("Compartido desde X",{exact:true})).toBeVisible();
 await expect(card.locator(".feed-x-redundant-tag")).toBeHidden();
 await expect(card.locator(".feed-native-fallback a")).toHaveAttribute("href","https://x.com/i/web/status/1234567890123456789");
  await expect(card.locator("iframe")).toHaveCount(0);
 await expect(card.getByRole("button",{name:"Me gusta",exact:true})).toBeVisible();
 await expect(card.getByRole("button",{name:"0 comentarios"})).toBeVisible();
 await expect(card.getByRole("button",{name:"Compartir publicación"})).toBeVisible();
 await expect(original).not.toHaveClass(/feed-post-shared-x/);
 await expect(original).toHaveCSS("background-color","rgb(255, 255, 255)");
 await expect(original.locator(".feed-text")).toHaveCSS("color","rgb(25, 23, 31)");
 const youtube=page.locator(".feed-post").filter({has:page.getByRole("button",{name:"Reproducir video de YouTube"})});
 await expect(youtube).toHaveCount(1);
 await expect(youtube).toHaveCSS("background-color","rgb(255, 255, 255)");
 const source=youtube.locator(".feed-post-author .feed-shared-youtube-label");
 await expect(source).toBeVisible();
 await expect(source).toHaveText("Compartido desde YouTube");
 await expect(source).toHaveAttribute("href",/youtube\.com\/watch\?v=M7lc1UVf-VE/);
 await expect(youtube.locator(".feed-youtube-source")).toBeHidden();
 await expect(original.locator(".feed-shared-youtube-label")).toHaveCount(0);
 for(const item of [original,youtube]){
  await expect(item.locator(".feed-post-author")).toBeVisible();
  await expect(item.getByRole("button",{name:"Me gusta",exact:true})).toBeVisible();
  await expect(item.getByRole("button",{name:"Compartir publicación"})).toBeVisible();
  await expect(item).toHaveCSS("border-radius","12px");
 }
 await expect(original.getByRole("button",{name:"#Gundam",exact:true})).toBeVisible();
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});
  const bounds=(await card.boundingBox())!;
  expect(bounds.width).toBeGreaterThanOrEqual(width*.90);
  const ytb=(await youtube.boundingBox())!;
  const playerBounds=(await youtube.locator(".feed-youtube-preview").boundingBox())!;
  expect(playerBounds.x-ytb.x).toBeCloseTo(12,0);
  expect(ytb.x+ytb.width-playerBounds.x-playerBounds.width).toBeCloseTo(12,0);
  await expect(original.locator(".feed-media")).toHaveCSS("max-width","calc(100% - 24px)");

  const author=(await card.locator(".feed-post-author").boundingBox())!;
  const player=(await card.locator(".feed-x-card").boundingBox())!;
  const actions=(await card.locator(".feed-public-actions").boundingBox())!;
  expect(author.y+author.height).toBeLessThanOrEqual(player.y+1);
  expect(player.y+player.height).toBeLessThanOrEqual(actions.y+1);
  expect(actions.y+actions.height).toBeLessThanOrEqual(bounds.y+bounds.height+1);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 }
 await page.setViewportSize({width:1280,height:900});
 await expect(card.locator(".feed-shared-x-label")).toBeVisible();
 await expect(card.locator(".feed-x-redundant-tag")).toBeHidden();
 await expect(source).toBeVisible();
 await expect(youtube.locator(".feed-youtube-source")).toBeHidden();
 for(const item of [card,original,youtube]){
  await expect(item).toHaveCSS("background-color","rgb(255, 255, 255)");
  await expect(item).toHaveCSS("border-radius","12px");
  await expect(item.locator(".feed-post-author .feed-avatar")).toHaveCSS("position","static");
  const bounds=(await item.boundingBox())!;
  expect(bounds.width).toBeLessThanOrEqual(413);
  const author=(await item.locator(".feed-post-author").boundingBox())!;
  const actions=(await item.locator(".feed-public-actions").boundingBox())!;
  expect(author.y).toBeGreaterThanOrEqual(bounds.y);
  expect(actions.y+actions.height).toBeLessThanOrEqual(bounds.y+bounds.height+1);
 }
 const desktopCard=(await youtube.boundingBox())!;
 const desktopMedia=(await youtube.locator(".feed-youtube-preview").boundingBox())!;
 expect(desktopMedia.x-desktopCard.x).toBeCloseTo(12,0);
 expect(desktopCard.x+desktopCard.width-desktopMedia.x-desktopMedia.width).toBeCloseTo(12,0);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
});
