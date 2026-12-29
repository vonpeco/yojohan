import { devices, expect, test } from "@playwright/test";

test.describe("Android navigation", () => {
  const { viewport, deviceScaleFactor, isMobile, hasTouch, userAgent } = devices["Pixel 7"];
  test.use({ viewport, deviceScaleFactor, isMobile, hasTouch, userAgent });

  test("keeps all sections and quick access reachable", async ({ page }) => {
    await page.route("**/api/animelist?**", route => route.fulfill({ json: { data: [], paging: {} } }));
    await page.route("https://jikan.lucashdo.com/v1/seasons/**", route => route.fulfill({json:{data:[],meta:{stale:false}}}));
    await page.goto("./");
    await expect(page).toHaveTitle("yojohan.");
    await expect(page.locator(".brand [lang=ja]")).toHaveCount(0);

    const navigation = page.getByRole("navigation", { name: "Navegación principal" });
    await expect(navigation).toHaveCSS("position", "fixed");
    const quickAccess = page.getByRole("button", { name: "Abrir acceso rápido" });
    const navBounds = (await navigation.boundingBox())!;
    const quickBounds = (await quickAccess.boundingBox())!;
    expect(quickBounds.y + quickBounds.height).toBeLessThan(navBounds.y);

    const sections = ["Anime Feed", "Ask Peco", "Dashboard", "Config", "Challenges", "Stats", "Import", "Settings", "Schedule", "Seasonal Planner", "Stacks", "Favorites by Year"];
    await expect(navigation.getByRole("button")).toHaveCount(5);
    const primary=["Anime Feed","Challenges","Schedule","Ask Peco"];
    const more=navigation.getByRole("button",{name:"More",exact:true});
    for (const section of sections) {
      const secondary=!primary.includes(section);
      if(secondary)await more.tap();
      const button = navigation.getByRole("button", { name: section, exact: true });
      await expect(button.locator("svg.lucide")).toHaveAttribute("aria-hidden", "true");
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await button.tap();
      if(secondary){await expect(navigation.getByRole("dialog")).toBeHidden();await expect(more).toHaveClass(/active/)}else await expect(button).toHaveAttribute("aria-current", "page");
      await expect(page.locator(".topbar")).toContainText(section);
    }
    await quickAccess.tap();
    await expect(page.getByRole("combobox", { name: "Perfil activo del acceso rápido" })).toBeVisible();
  });
});

test("brands the opening screen before the app loads", async ({ page }) => {
  await page.route("**/assets/*.js", route => route.abort());
  await page.goto("./");
  const loading = page.getByRole("status");
  await expect(loading).toContainText("yojohan.");
  await expect(loading).not.toContainText("四畳半");
  await expect(loading).toContainText("Your own little anime galaxy.");
  await expect.poll(() => loading.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
});

test("public deep links resolve the brand and existing PWA identity", async ({ page, request }) => {
  await page.route("**/api/animelist?**", route => route.fulfill({ json: { data: [], paging: {} } }));
  await page.route("**/api/publication?slug=vonpeco-challenges", route => route.fulfill({ json: { publication: { challenges: [
    { id: "legacy", name: "Challenge publicado", categories: [] }
  ] } } }));
  await page.goto("./share/vonpeco-challenges");
  const brand = page.locator(".public-identity");
  await expect(page.locator(".public-profile-card strong")).toHaveText("vonpeco");
  await expect(page.locator(".public-profile-card")).toHaveAttribute("href","https://myanimelist.net/profile/VonPeco");
  await expect(brand).toContainText("yojohan.");
  await expect(page.locator(".public-footer > span").first()).toHaveText("yojohan.");
  await expect(brand.locator("[lang=ja]")).toHaveCount(0);
  await expect(brand).toContainText("Your own little anime galaxy.");
  const tagline=brand.locator(".brand-copy .brand-tagline");
  await expect(tagline).toBeVisible();
  for(const viewport of [{width:1280,height:900},{width:390,height:844},{width:320,height:800}]){
   await page.setViewportSize(viewport);
   const mark=brand.locator(".brand-mark");
   const mobile=viewport.width<=600;
   const logoSize=mobile?(viewport.width<=350?"34px":"40px"):"55px";
   await expect(mark).toHaveCSS("height",logoSize);
   await expect(mark).toHaveCSS("width",logoSize);
   await expect(mark).toHaveCSS("margin-top",mobile?"0px":"2px");
   await expect(mark).toHaveAttribute("src",/icon\.svg$/);
   await expect(mark).toBeVisible();
   const title=await brand.locator(".brand-copy b").boundingBox();
   expect(title).not.toBeNull();
   if(mobile){
    await expect(tagline).toBeHidden();
    await expect(brand.locator(".mobile-header-actions")).toBeVisible();
   }else{
    const caption=await tagline.boundingBox();
    expect(caption).not.toBeNull();
    expect(Math.abs(title!.x-caption!.x)).toBeLessThanOrEqual(1);
    expect(caption!.y).toBeGreaterThanOrEqual(title!.y+title!.height-1);
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  }
  await page.setViewportSize({width:1280,height:900});
  await expect.poll(() => brand.locator(".brand-mark").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Challenges", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Challenge publicado" })).toBeVisible();

  const manifestHref = (await page.locator('link[rel="manifest"]').getAttribute("href"))!;
  const manifest = await request.get(new URL(manifestHref, page.url()).href);
  expect(manifest.ok()).toBe(true);
  expect(await manifest.json()).toMatchObject({
    name: "yojohan.",
    short_name: "yojohan.",
    description: "Your own little anime galaxy.",
    id: "./",
    start_url: "./",
    scope: "./"
  });
});

test("public outline icons remain distinct, accessible and aligned",async({page})=>{
 await page.setViewportSize({width:1280,height:900});
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>r.fulfill({json:{data:[],meta:{}}}));
 await page.goto("./share/vonpeco-challenges");
 const nav=page.getByRole("navigation",{name:"Secciones"});
 const buttons=nav.getByRole("button");
 await expect(buttons).toHaveCount(10);
 await expect(nav.getByRole("button",{name:"Music",exact:true})).toBeVisible();
 const icons=await buttons.locator("svg").evaluateAll(els=>els.map(el=>({markup:el.innerHTML,hidden:el.getAttribute("aria-hidden"),width:el.getBoundingClientRect().width})));
 expect(new Set(icons.map(x=>x.markup)).size).toBe(10);
 expect(icons.every(x=>x.hidden==="true"&&x.width===28)).toBe(true);
 const seasonal=nav.getByRole("button",{name:"Seasonal Planner",exact:true});
 await seasonal.click();await expect(seasonal).toHaveAttribute("aria-pressed","true");
 await expect(seasonal).toHaveCSS("border-top-color","rgb(165, 117, 217)");
 const bounds=await seasonal.evaluate(el=>{const b=el.getBoundingClientRect(),t=el.querySelector("span")!.getBoundingClientRect();return t.right<=b.right&&t.left>=b.left});
 expect(bounds).toBe(true);
 await page.setViewportSize({width:390,height:844});
 await expect(nav.getByRole("button",{name:"More",exact:true})).toHaveClass(/active/);
 await nav.getByRole("button",{name:"More",exact:true}).click();await expect(seasonal).toBeVisible();await nav.getByRole("button",{name:"Close More",exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test("public profile details sit below avatar and above navigation",async({page})=>{
 await page.setViewportSize({width:1280,height:900});
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.goto("./share/vonpeco-challenges");
 const avatar=page.locator(".public-profile-card"),details=page.locator(".public-profile-details"),nav=page.getByRole("navigation",{name:"Secciones"});
 await expect(details).toBeVisible();
 await expect(details.locator("dt")).toHaveText(["Location","Birthday","Joined MAL"]);
 await expect(details.locator("dd")).toHaveText(["Shimogamo Yusuiso","Nov 02","Sep 29, 2014"]);
 await expect(details.locator(":scope > div").first()).toHaveCSS("padding-top","3px");
 const a=(await avatar.boundingBox())!,d=(await details.boundingBox())!,n=(await nav.boundingBox())!;
 expect(a.y+a.height).toBeLessThanOrEqual(d.y);
 expect(d.y+d.height).toBeLessThanOrEqual(n.y);
 expect(a.width-d.width).toBeCloseTo(14,1);
 await expect(details.locator("dt svg")).toHaveCount(3);
 await expect(details.locator(":scope > div").nth(1)).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
 await page.setViewportSize({width:390,height:844});
 await expect(details).toBeHidden();
 await expect(nav).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

 test("Stacks editor saves local drafts and adds MAL links",async({page})=>{await page.route("**/api/animelist?**",r=>r.fulfill({json:{data:[],paging:{}}}));await page.route("https://jikan.lucashdo.com/v1/anime/80",r=>r.fulfill({json:{data:{malId:80,title:"Mobile Suit Gundam",type:"TV"}}}));await page.goto("./");await page.getByRole("navigation",{name:"Navegación principal"}).getByRole("button",{name:"Stacks",exact:true}).click();await page.getByRole("button",{name:"+ New Stack",exact:true}).click();await page.getByRole("textbox",{name:"Título",exact:true}).fill("Gundam guide");await page.getByRole("textbox",{name:"Buscar anime"}).fill("https://myanimelist.net/anime/80");await page.getByRole("button",{name:"Agregar anime",exact:true}).click();await page.getByRole("button",{name:"Mobile Suit Gundam",exact:true}).click();await page.getByRole("textbox",{name:"Nota Mobile Suit Gundam"}).fill("Start here");await page.reload();await page.getByRole("navigation",{name:"Navegación principal"}).getByRole("button",{name:"Stacks",exact:true}).click();await page.getByRole("button",{name:/Gundam guide/}).click();await expect(page.getByRole("textbox",{name:"Nota Mobile Suit Gundam"})).toHaveValue("Start here");});

test("public Stack deep link renders only the published snapshot",async({page})=>{const id="12345678-1234-4123-8123-123456789abc";await page.route("**/api/publication?slug=vonpeco-challenges",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));await page.route("**/api/publication?slug=stacks-*",r=>r.fulfill({json:{publication:{challenges:[],stacks:[{id,title:"Gundam guide",description:"Public selection",items:[{id:80,title:"Mobile Suit Gundam",image:"",note:"Start here"}]}]}}}));await page.goto("./share/vonpeco-challenges?stack="+id);await expect(page.getByRole("heading",{name:"Gundam guide"})).toBeVisible();await expect(page.getByText("Start here",{exact:true})).toBeVisible();await expect(page.getByRole("textbox",{name:"Título",exact:true})).toHaveCount(0);await expect(page.getByRole("button",{name:"+ New Stack",exact:true})).toHaveCount(0);await page.getByRole("button",{name:"← All Stacks",exact:true}).click();await expect(page.getByRole("button",{name:/Gundam guide/})).toBeVisible();});

 test("published yearly favorites are read-only and reachable on mobile",async({page})=>{await page.setViewportSize({width:390,height:844});await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],favorites:[{year:1998,winnerId:1,anime:[{id:1,title:"Cowboy Bebop"},{id:2,title:"Other candidate"}]},{year:1999,winnerId:null,anime:[{id:3,title:"Pending choice"}]}]}}}));await page.goto("./share/vonpeco-challenges");const nav=page.getByRole("navigation",{name:"Secciones"});await nav.getByRole("button",{name:"More",exact:true}).click();await nav.getByRole("button",{name:"Favorites by Year",exact:true}).click();await expect(page.getByRole("heading",{name:"Favorites by Year"})).toBeVisible();await expect(page.getByRole("link",{name:"Cowboy Bebop"})).toBeVisible();await expect(page.getByRole("link",{name:"Other candidate"})).toHaveCount(0);await expect(page.getByRole("link",{name:"Pending choice"})).toBeVisible();await expect(page.getByText("1 candidate",{exact:true})).toBeVisible();await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);});

test("approved tatami mark is shared by the brand, favicon and installable icons",async({page,request})=>{
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.goto("./share/vonpeco-challenges");
 const src=await page.locator(".public-identity .brand-mark").getAttribute("src");
 const favicon=await page.locator('link[rel="icon"]').getAttribute("href");
 const iconUrl=new URL(src!,page.url()).href;
 expect(new URL(favicon!,page.url()).href).toBe(iconUrl);
 const icon=await request.get(iconUrl);
 expect(icon.ok()).toBe(true);
 const svg=await icon.text();
 expect(svg).toContain('M192 77V320 M192 186H435 M320 186V435 M77 320H320');
 expect(svg).toContain('cx="384" cy="383"');
 expect(svg).toContain('#b69aff');
 const manifestUrl=new URL((await page.locator('link[rel="manifest"]').getAttribute("href"))!,page.url());
 const manifest=await (await request.get(manifestUrl.href)).json();
 const maskable=manifest.icons.find((i:{purpose:string})=>i.purpose==="maskable");
 expect(maskable).toBeTruthy();
 const safeIcon=await request.get(new URL(maskable.src,manifestUrl).href);
 expect(safeIcon.ok()).toBe(true);
 expect(await safeIcon.text()).toContain('cx="384" cy="383"');
});

 test("public section titles remain accessible but occupy no visual space on mobile",async({page})=>{await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));await page.route("**/api/animelist?**",r=>r.fulfill({json:{data:[],paging:{}}}));for(const width of [1280,390]){await page.setViewportSize({width,height:844});for(const [path,title] of [["feed","Feed"],["schedule","Schedule"],["ask-peco","Ask Peco"],["statistics","Statistics"],["stacks","Stacks"],["favorites-by-year","Favorites by Year"],["challenges","Challenges"],["seasonal-planner","Seasonal Planner"],["history","History"]]){await page.goto("./"+path+"/");const heading=page.locator(".public-section-heading").filter({has:page.getByRole("heading",{name:title,exact:true})});await expect(heading).toHaveCount(1);if(width===390){await expect(heading).toHaveCSS("position","absolute");await expect(heading).toHaveCSS("height","1px");await expect(heading).toHaveCSS("clip-path","inset(50%)");continue;}await expect(heading.locator(":scope > svg")).toBeVisible();const positions=await heading.evaluate(el=>({title:el.querySelector("h2")!.getBoundingClientRect().right,icon:el.querySelector("svg")!.getBoundingClientRect().left}));expect(positions.icon).toBeGreaterThan(positions.title);}}});
