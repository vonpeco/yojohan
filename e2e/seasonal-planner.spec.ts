import {test,expect} from "@playwright/test";
test.beforeEach(async({page})=>{await page.route("https://jikan.lucashdo.com/v1/anime/**",r=>r.fulfill({json:{data:{malId:Number(new URL(r.request().url()).pathname.split("/").pop()),studios:[],genres:[],synopsis:null},meta:{}}}))});
test("Seasonal planner uses public catalog and independent browser selections",async({page})=>{
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>r.fulfill({json:{data:[{malId:11,title:"Next anime",type:"TV",episodes:12,imageUrl:"https://cdn.myanimelist.net/images/anime/1/1.jpg",startDate:"20270100",members:100,continuing:false}],meta:{stale:false}}}));
 const listRequests:string[]=[];page.on("request",r=>{if(r.url().includes("/api/animelist")||r.url().includes("/users/"))listRequests.push(r.url())});
 // Start on the planner itself: the Feed now legitimately reads the public MAL list for Orbit.
 await page.goto("/seasonal-planner/");
 const nav=page.getByRole("navigation",{name:"Secciones"});
 await expect(nav.getByRole("button",{name:"Seasonal Planner",exact:true})).toBeVisible();
 const choice=page.getByRole("combobox",{name:"Selection for Next anime"});
 await expect(page.getByRole("button",{name:"Grid",exact:true})).toHaveAttribute("aria-pressed","true");
 await expect(page.getByRole("button",{name:"My selection (0)",exact:true})).toHaveAttribute("aria-pressed","true");
 await expect(choice).toHaveCount(0);
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 await expect(page.getByText("January 2027",{exact:true})).toBeVisible();
 await choice.selectOption("considering");
 await page.getByRole("button",{name:"My selection (1)"}).click();
 await expect(choice).toHaveValue("considering");
 await page.reload();await nav.getByRole("button",{name:"Seasonal Planner",exact:true}).click();
 await expect(page.getByRole("button",{name:"My selection (1)",exact:true})).toHaveAttribute("aria-pressed","true");
 await expect(choice).toHaveValue("considering");
 expect(listRequests).toEqual([]);
 await page.setViewportSize({width:390,height:844});
 await nav.getByRole("button",{name:"More",exact:true}).click();await expect(nav.getByRole("button",{name:"Seasonal Planner",exact:true})).toBeVisible();await nav.getByRole("button",{name:"Close More",exact:true}).click();
 await expect(choice).toBeVisible();
 await choice.selectOption("skipping");
 await expect(choice).toHaveCount(0);
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 await expect(choice).toHaveValue("skipping");
 await choice.selectOption("");
 await expect(choice).toHaveValue("");
 await expect(page.getByRole("button",{name:"My selection (0)"})).toBeVisible();
 await page.reload();
 await expect(page.getByRole("button",{name:"My selection (0)",exact:true})).toHaveAttribute("aria-pressed","true");
 await expect(choice).toHaveCount(0);
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 await expect(choice).toHaveValue("");
});

for(const {date,current,next,nextYear} of [
 {date:"2027-01-02",current:"winter",next:"spring",nextYear:2027},
 {date:"2027-04-02",current:"spring",next:"summer",nextYear:2027},
 {date:"2027-07-02",current:"summer",next:"fall",nextYear:2027},
 {date:"2027-10-02",current:"fall",next:"winter",nextYear:2028}
]){
 test("Planner defaults to "+current+" and Next season navigates forward",async({page})=>{
  await page.clock.setFixedTime(new Date(date+"T12:00:00Z"));
  await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
  await page.goto("/seasonal-planner/");
  const season=page.getByLabel("Season",{exact:true}),year=page.getByLabel("Year",{exact:true});
  await expect(season).toHaveValue(current);
  await expect(year).toHaveValue("2027");
  await expect(page.getByRole("button",{name:"My selection (0)",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"Next season",exact:true}).click();
  await expect(season).toHaveValue(next);
  await expect(year).toHaveValue(String(nextYear));
  await season.selectOption(current);
  await expect(season).toHaveValue(current);
  await page.reload();
  await expect(season).toHaveValue(current);
  await expect(year).toHaveValue("2027");
 });
}

test("compact season catalog is grouped and searched without extra requests",async({page})=>{
 let requests=0;
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>{requests++;expect(new URL(r.request().url()).search).toBe("");return r.fulfill({json:{data:Array.from({length:30},(_,i)=>({malId:i+1,title:"Season title "+(i+1),type:"TV",episodes:null,startDate:"20270100"})),meta:{stale:true}}})});
 await page.goto("/share/vonpeco-challenges");
 await page.getByRole("button",{name:"Seasonal Planner",exact:true}).click();
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 await expect(page.locator(".seasonal-card")).toHaveCount(30);
 await page.getByRole("textbox",{name:"Search visible anime"}).fill("Season title 30");
 await expect(page.locator(".seasonal-card")).toHaveCount(1);
 await expect(page.getByRole("link",{name:"Season title 30"})).toBeVisible();
 await expect(page.getByText("Showing cached catalog data; the provider could not refresh it.")).toBeVisible();
 expect(requests).toBe(1);
});

test("groups TV, ONA, movies and confirmed leftovers in both layouts",async({page})=>{
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>r.fulfill({json:{data:[{malId:1,title:"TV premiere",type:"TV",continuing:false},{malId:2,title:"Online premiere",type:"ONA"},{malId:3,title:"Movie premiere",type:"Movie"},{malId:4,title:"Continuing TV",type:"TV",continuing:true}],meta:{}}}));
 await page.goto("/share/vonpeco-challenges");
 await page.getByRole("button",{name:"Seasonal Planner",exact:true}).click();
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 await expect(page.getByRole("region",{name:"Leftovers",exact:true})).toContainText("Continuing TV");
 await expect(page.getByRole("region",{name:"TV",exact:true})).not.toContainText("Continuing TV");
 await page.getByRole("combobox",{name:"Selection for TV premiere"}).selectOption("considering");
 await expect(page.locator(".seasonal-grid .seasonal-card")).toHaveCount(4);
 await page.getByRole("button",{name:"List",exact:true}).click();
 await expect(page.getByRole("button",{name:"List",exact:true})).toHaveAttribute("aria-pressed","true");
 await page.reload();await page.getByRole("button",{name:"Seasonal Planner",exact:true}).click();
 await expect(page.getByRole("button",{name:"List",exact:true})).toHaveAttribute("aria-pressed","true");
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 await page.getByRole("button",{name:"Grid",exact:true}).click();
 await expect(page.locator(".seasonal-grid .seasonal-card")).toHaveCount(4);
 await expect(page.getByRole("combobox",{name:"Selection for TV premiere"})).toHaveValue("considering");
 await page.getByRole("button",{name:"Movie (1)",exact:true}).click();
 await expect(page.locator(".seasonal-card")).toHaveCount(1);
 await page.getByRole("button",{name:"All (4)",exact:true}).click();
 await page.setViewportSize({width:390,height:844});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.reload();await page.getByRole("button",{name:"More",exact:true}).click();await page.getByRole("button",{name:"Seasonal Planner",exact:true}).click();
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 await expect(page.locator(".seasonal-grid .seasonal-card")).toHaveCount(4);
 await expect(page.getByRole("combobox",{name:"Selection for TV premiere"})).toHaveValue("considering");
});

test("rich cards keep fixed height with long text and expose full detail",async({page})=>{
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>r.fulfill({json:{data:[{malId:11,title:"Short",type:"TV",startDate:"20270108",members:100},{malId:12,title:"A very long title ".repeat(12),type:"TV",members:50}],meta:{}}}));
 await page.route("https://jikan.lucashdo.com/v1/anime/**",r=>{const id=Number(new URL(r.request().url()).pathname.split("/").pop());return r.fulfill({json:{data:{malId:id,studios:[{name:"Studio Example"}],genres:[{name:"Music"},{name:"Romance"}],source:"Manga",synopsis:"Full synopsis example. ".repeat(id===11?70:1),episodes:12},meta:{}}})});
 await page.goto("/share/vonpeco-challenges");await page.getByRole("button",{name:"Seasonal Planner",exact:true}).click();
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 await page.getByRole("button",{name:"Grid",exact:true}).click();
 const cards=page.locator(".seasonal-card");await expect(cards).toHaveCount(2);
 await cards.first().scrollIntoViewIfNeeded();
 await expect(cards.first()).toContainText("Studio Example");await expect(cards.first()).toContainText("Manga");await expect(cards.first()).toContainText("Music");await expect(cards.first()).toContainText("January 8, 2027");
 await page.setViewportSize({width:1280,height:900});
 await page.locator(".seasonal-planner").evaluate(el=>{(el as HTMLElement).style.maxWidth="663px"});
 const desktopGeometry=await cards.evaluateAll(els=>els.map(e=>{const b=e.getBoundingClientRect();const footer=e.querySelector(".seasonal-card-footer")!.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,footerFits:footer.bottom<=b.bottom&&footer.right<=b.right}}));
 expect(desktopGeometry[0].y).toBe(desktopGeometry[1].y);expect(desktopGeometry[0].x).toBeLessThan(desktopGeometry[1].x);expect(desktopGeometry[0].w).toBeCloseTo(desktopGeometry[1].w,1);expect(desktopGeometry.every(b=>b.h===260&&b.w<=332&&b.footerFits)).toBe(true);
 await cards.first().getByRole("button",{name:"Details",exact:true}).click();await expect(page.getByRole("dialog",{name:"Details for Short"})).toContainText("Full synopsis example.");
 await page.getByRole("button",{name:"Close",exact:true}).click();
 await page.setViewportSize({width:390,height:844});
 expect(await cards.evaluateAll(els=>els.map(e=>e.getBoundingClientRect().height))).toEqual([260,260]);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test("published seasonal choices are visible without login and cannot be changed by visitors",async({page})=>{
 await page.clock.setFixedTime(new Date("2027-01-02T12:00:00Z"));
 const year=2027,season="winter";
 const selections={[`${year}-${season}-11`]:{year,season,choice:"planning",anime:{id:11,title:"Owner anime",cover:"",type:"TV",episodes:12,date:""}},[`${year}-${season}-12`]:{year,season,choice:"skipping",anime:{id:12,title:"Other anime",cover:"",type:"TV",episodes:12,date:""}}};
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[],seasonalPlanner:selections}}}));
 await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>r.fulfill({json:{data:[{malId:11,title:"Owner anime",type:"TV",episodes:12},{malId:12,title:"Other anime",type:"TV",episodes:12}],meta:{}}}));
 await page.addInitScript(()=>localStorage.setItem("yojohan:seasonal-planner:v1",JSON.stringify({})));
 await page.goto("/share/vonpeco-challenges");
 await page.getByRole("navigation",{name:"Secciones"}).getByRole("button",{name:"Seasonal Planner",exact:true}).click();
 await expect(page.getByRole("button",{name:"VonPeco’s selection (1)"})).toHaveAttribute("aria-pressed","true");
 await expect(page.getByRole("combobox",{name:"Selection for Owner anime"})).toHaveValue("planning");
 await expect(page.getByRole("combobox",{name:"Selection for Owner anime"})).toBeDisabled();
 await expect(page.getByRole("button",{name:"Publish choices",exact:true})).toHaveCount(0);
 await expect(page.locator(".seasonal-card")).toHaveCount(1);
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 await expect(page.locator(".seasonal-card")).toHaveCount(2);
 await expect(page.getByRole("combobox",{name:"Selection for Other anime"})).toBeDisabled();
 await page.getByRole("combobox",{name:"Filter selection"}).selectOption("skipping");
 await expect(page.getByRole("combobox",{name:"Selection for Other anime"})).toHaveValue("skipping");
 await expect(page.getByRole("combobox",{name:"Selection for Owner anime"})).toHaveCount(0);
 await page.reload();
 await page.getByRole("navigation",{name:"Secciones"}).getByRole("button",{name:"Seasonal Planner",exact:true}).click();
 await expect(page.getByRole("combobox",{name:"Selection for Owner anime"})).toHaveValue("planning");
});


test("seasonal trailers are hover previews, load only after play, and close without changing choices",async({page})=>{
 const videoId="gY5nDXOtv_o";
 const embed="https://www.youtube-nocookie.com/embed/"+videoId+"?autoplay=1&playsinline=1";
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>r.fulfill({json:{data:[{malId:11,title:"With trailer",type:"TV",members:100},{malId:12,title:"No trailer",type:"TV",members:50},{malId:13,title:"Invalid trailer",type:"TV",members:25}],meta:{}}}));
 await page.route("https://jikan.lucashdo.com/v1/anime/**",r=>{
  const id=Number(new URL(r.request().url()).pathname.split("/").pop());
  return r.fulfill({json:{data:{malId:id,studios:[],genres:[],synopsis:"Loaded details "+id,trailer:{youtubeId:id===11?videoId:id===13?"https://example.invalid/":null,embedUrl:"https://example.invalid/untrusted"}},meta:{}}});
 });
 await page.route("https://i.ytimg.com/**",r=>r.fulfill({status:404,body:""}));
 let playerRequests=0;
 await page.route("https://www.youtube-nocookie.com/**",r=>{playerRequests++;return r.fulfill({contentType:"text/html",body:"<p>Mock video player</p>"})});
 // Upgrade an old cache entry without a trailer field instead of hiding trailers for six hours.
 await page.addInitScript(()=>localStorage.setItem("yojohan:seasonal-public-detail:v1",JSON.stringify({"11":{at:Date.now(),data:{studios:[],genres:[],synopsis:"Old details",source:"",date:"",rating:"",episodes:null,stale:false}}})));
 await page.goto("/seasonal-planner/");
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 const card=page.locator(".seasonal-card").filter({hasText:"With trailer"});
 await card.scrollIntoViewIfNeeded();
 const button=card.getByRole("button",{name:"Play trailer for With trailer"});
 await expect(button).toHaveCount(1);
 await page.locator(".seasonal-planner h2").hover();
 await expect(button).toHaveCSS("opacity","0");
 const slot=card.locator(".seasonal-trailer-slot");
 await expect(slot).toHaveCSS("height","0px");
 const geometry=()=>card.evaluate(el=>{const rect=(selector:string)=>{const r=el.querySelector(selector)!.getBoundingClientRect();return {top:r.top-el.getBoundingClientRect().top,bottom:r.bottom-el.getBoundingClientRect().top,left:r.left,right:r.right}};return {date:rect(".seasonal-card-meta"),trailer:rect(".seasonal-trailer-preview"),cover:rect(".seasonal-cover"),footer:rect(".seasonal-card-footer")}});
 const before=await geometry();
 expect(playerRequests).toBe(0);
 await card.hover();
 await expect(button).toHaveCSS("opacity","1");
 await expect(button).toHaveCSS("background-image",/i\.ytimg\.com/);
 await expect(card).toHaveCSS("height","260px");
 await expect(slot).toHaveCSS("height","53px");
 const after=await geometry();
 expect(after.date.top-before.date.top).toBeCloseTo(53,0);
 expect(after.trailer.left).toBeGreaterThanOrEqual(after.cover.right);
 expect(after.trailer.bottom).toBeLessThanOrEqual(after.date.top);
 expect(after.footer.top).toBeCloseTo(before.footer.top,1);
 await page.locator(".seasonal-planner h2").hover();
 await expect(slot).toHaveCSS("height","0px");
 expect((await geometry()).date.top).toBeCloseTo(before.date.top,1);
 await card.hover();
 await page.getByRole("combobox",{name:"Selection for With trailer"}).selectOption("planning");
 await button.click();
 const dialog=page.getByRole("dialog",{name:"Trailer for With trailer"});
 await expect(dialog).toBeVisible();
 await expect(dialog.locator("iframe")).toHaveAttribute("src",embed);
 await expect(dialog.getByRole("link",{name:"Watch on YouTube"})).toHaveAttribute("href","https://www.youtube.com/watch?v="+videoId);
 await expect.poll(()=>playerRequests).toBe(1);
 await dialog.getByRole("button",{name:"Close",exact:true}).click();
 await expect(dialog).not.toBeVisible();
 await expect(page.locator(".seasonal-trailer-player")).toHaveCount(0);
 await expect(page.getByRole("combobox",{name:"Selection for With trailer"})).toHaveValue("planning");
 for(const [title,id] of [["No trailer",12],["Invalid trailer",13]] as const){
  const other=page.locator(".seasonal-card").filter({hasText:title});
  await other.scrollIntoViewIfNeeded();
  await expect(other).toContainText("Loaded details "+id);
  await expect(other.getByRole("button",{name:/Play trailer/})).toHaveCount(0);
 }
 await page.getByRole("button",{name:"List",exact:true}).click();
 await card.hover();
 await expect(button).toHaveCSS("opacity","1");
 await button.click();
 await expect(dialog).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(dialog).not.toBeVisible();
 await expect(page.locator(".seasonal-trailer-player")).toHaveCount(0);
});

test("seasonal trailer is accessible without hover on touch screens",async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 try{
  const page=await context.newPage();
  await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
  await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>r.fulfill({json:{data:[{malId:11,title:"Mobile anime",type:"TV"}],meta:{}}}));
  await page.route("https://jikan.lucashdo.com/v1/anime/**",r=>r.fulfill({json:{data:{malId:11,studios:[],genres:[],trailer:{youtubeId:"gY5nDXOtv_o"}},meta:{}}}));
  await page.route("https://i.ytimg.com/**",r=>r.fulfill({status:404,body:""}));
  await page.route("https://www.youtube-nocookie.com/**",r=>r.fulfill({contentType:"text/html",body:"<p>Mock player</p>"}));
  await page.goto("http://127.0.0.1:4173/seasonal-planner/");
  await page.getByRole("button",{name:"Browse",exact:true}).click();
  await page.locator(".seasonal-card").filter({hasText:"Mobile anime"}).scrollIntoViewIfNeeded();
  const button=page.getByRole("button",{name:"Play trailer for Mobile anime"});
  await button.scrollIntoViewIfNeeded();
  await expect(button).toHaveCSS("opacity","1");
  const card=page.locator(".seasonal-card").filter({hasText:"Mobile anime"});
  await expect(card.locator(".seasonal-trailer-slot")).toHaveCSS("height","53px");
  const fits=await card.evaluate(el=>{const trailer=el.querySelector(".seasonal-trailer-preview")!.getBoundingClientRect(),cover=el.querySelector(".seasonal-cover")!.getBoundingClientRect(),date=el.querySelector(".seasonal-card-meta")!.getBoundingClientRect(),footer=el.querySelector(".seasonal-card-footer")!.getBoundingClientRect(),bounds=el.getBoundingClientRect();return trailer.left>=cover.right&&trailer.bottom<=date.top&&footer.bottom<=bounds.bottom&&footer.right<=bounds.right});
  expect(fits).toBe(true);
  await button.tap();
  const dialog=page.getByRole("dialog",{name:"Trailer for Mobile anime"});
  await expect(dialog).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await dialog.getByRole("button",{name:"Close",exact:true}).tap();
  await expect(page.locator(".seasonal-trailer-player")).toHaveCount(0);
 }finally{await context.close()}
});


test("My selection only includes interested anime and retains skipped choices in Browse",async({page})=>{
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>r.fulfill({json:{data:[{malId:21,title:"Plan anime",type:"TV"},{malId:22,title:"Maybe anime",type:"ONA"},{malId:23,title:"Skipped anime",type:"TV"},{malId:24,title:"Unselected anime",type:"TV"}],meta:{}}}));
 await page.goto("/seasonal-planner/");
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 const plan=page.getByRole("combobox",{name:"Selection for Plan anime"}),maybe=page.getByRole("combobox",{name:"Selection for Maybe anime"}),skipped=page.getByRole("combobox",{name:"Selection for Skipped anime"});
 const filter=page.getByRole("combobox",{name:"Filter selection"});
 await plan.selectOption("planning");await maybe.selectOption("considering");await skipped.selectOption("skipping");
 await page.getByRole("button",{name:"My selection (2)"}).click();
 await expect(page.locator(".seasonal-card")).toHaveCount(2);
 await expect(plan).toHaveValue("planning");await expect(maybe).toHaveValue("considering");await expect(skipped).toHaveCount(0);
 await expect(page.getByRole("button",{name:"All (2)",exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"TV (1)",exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"ONA (1)",exact:true})).toBeVisible();
 await expect(filter.locator('option[value="skipping"]')).toHaveCount(0);
 await expect(page.locator(".seasonal-summary").getByText("Not Interested").locator("..").locator("strong")).toHaveText("1");
 await filter.selectOption("considering");await expect(page.locator(".seasonal-card")).toHaveCount(1);await expect(maybe).toBeVisible();
 await filter.selectOption("all");await plan.selectOption("skipping");
 await expect(plan).toHaveCount(0);await expect(page.getByRole("button",{name:"My selection (1)"})).toBeVisible();
 await page.getByRole("button",{name:"Browse",exact:true}).click();await filter.selectOption("skipping");
 await expect(page.locator(".seasonal-card")).toHaveCount(2);await expect(plan).toHaveValue("skipping");await expect(skipped).toHaveValue("skipping");
 await page.getByRole("button",{name:"My selection (1)"}).click();await expect(filter).toHaveValue("all");await expect(maybe).toHaveValue("considering");
});

test("sort selected anime across formats without modifying choices, keep filters and layout",async({page})=>{
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>r.fulfill({json:{data:[
  {malId:31,title:"Zulu TV",type:"TV",startDate:"20270112",members:20,episodes:12},
  {malId:32,title:"Alpha ONA",type:"ONA",startDate:"2027-01-03",members:90,episodes:6},
  {malId:33,title:"Beta Movie",type:"Movie",startDate:"2027-01",members:40,episodes:1},
  {malId:34,title:"Delta TBA",type:"TV",episodes:null},
  {malId:35,title:"Gamma February",type:"TV",startDate:"20270201",members:60,episodes:24},
  {malId:36,title:"Skipped",type:"TV",startDate:"20270101",members:300}
 ],meta:{}}}));
 await page.goto("/seasonal-planner/");
 await page.getByRole("button",{name:"Browse",exact:true}).click();
 for(const [title,status] of [["Zulu TV","planning"],["Alpha ONA","considering"],["Beta Movie","considering"],["Delta TBA","planning"],["Gamma February","considering"],["Skipped","skipping"]]){
  await page.getByRole("combobox",{name:"Selection for "+title}).selectOption(status);
 }
 await page.getByRole("button",{name:"My selection (5)",exact:true}).click();
 const sort=page.getByRole("combobox",{name:"Sort by"});
 const titles=page.locator(".seasonal-card .seasonal-title");
 const saved=await page.evaluate(()=>localStorage.getItem("yojohan:seasonal-planner:v1"));
 await expect(sort).toHaveValue("format");
 await expect(page.locator(".seasonal-card").filter({has:page.getByRole("link",{name:"Alpha ONA",exact:true})}).locator(".seasonal-date")).toHaveText("January 3, 2027");
 await expect(page.locator(".seasonal-card").filter({has:page.getByRole("link",{name:"Beta Movie",exact:true})}).locator(".seasonal-date")).toHaveText("January 2027");
 await sort.selectOption("release");
 await expect(titles).toHaveText(["Alpha ONA","Zulu TV","Beta Movie","Gamma February","Delta TBA"]);
 await sort.selectOption("title");
 await expect(titles).toHaveText(["Alpha ONA","Beta Movie","Delta TBA","Gamma February","Zulu TV"]);
 await sort.selectOption("popularity");
 await expect(titles).toHaveText(["Alpha ONA","Gamma February","Beta Movie","Zulu TV","Delta TBA"]);
 await sort.selectOption("episodes");
 await expect(titles).toHaveText(["Gamma February","Zulu TV","Alpha ONA","Beta Movie","Delta TBA"]);
 await sort.selectOption("status");
 await expect(titles).toHaveText(["Delta TBA","Zulu TV","Alpha ONA","Beta Movie","Gamma February"]);
 await sort.selectOption("release");
 await page.getByRole("button",{name:"TV (3)",exact:true}).click();
 await expect(titles).toHaveText(["Zulu TV","Gamma February","Delta TBA"]);
 await page.getByRole("button",{name:"All (5)",exact:true}).click();
 await page.getByRole("button",{name:"List",exact:true}).click();
 await expect(titles).toHaveText(["Alpha ONA","Zulu TV","Beta Movie","Gamma February","Delta TBA"]);
 expect(await page.evaluate(()=>localStorage.getItem("yojohan:seasonal-planner:v1"))).toBe(saved);
 await page.reload();
 await expect(sort).toHaveValue("release");
 await expect(titles).toHaveText(["Alpha ONA","Zulu TV","Beta Movie","Gamma February","Delta TBA"]);
 await page.setViewportSize({width:390,height:844});
 await expect(sort).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await sort.selectOption("format");
 await expect(page.getByRole("region",{name:"TV",exact:true})).toContainText("Zulu TV");
});

test("confirmed detail dates replace saved month estimates and sort My selection without browsing",async({page})=>{
 await page.clock.setFixedTime(new Date("2027-01-02T12:00:00Z"));
 const year=2027,season="winter";
 const selections=Object.fromEntries([
  {id:62100,title:"Hirayasumi",date:"2027-01"},
  {id:65066,title:"Sekiro: No Defeat (TV)",date:"2027-01"},
  {id:71,title:"Later TV",date:"2027-01-12"}
 ].map(anime=>[`${year}-${season}-${anime.id}`,{year,season,choice:"considering",anime:{...anime,type:"TV",cover:"",episodes:null}}]));
 await page.addInitScript(selections=>{
  localStorage.setItem("yojohan:seasonal-planner:v1",JSON.stringify(selections));
  localStorage.setItem("yojohan:seasonal-planner:v1:sort","release");
 },selections);
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 let catalogRequests=0;
 await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>{catalogRequests++;return r.fulfill({json:{data:[],meta:{}}})});
 await page.route("https://jikan.lucashdo.com/v1/anime/**",r=>{
  const id=Number(new URL(r.request().url()).pathname.split("/").pop()),date=id===62100?"2027-01-09":id===65066?"2027-01-06":null;
  return r.fulfill({json:{data:{malId:id,studios:[],genres:[],aired:{from:date}},meta:{}}});
 });
 await page.goto("/seasonal-planner/");
 const titles=page.locator(".seasonal-card .seasonal-title"),dates=page.locator(".seasonal-card .seasonal-date");
 await expect(page.getByRole("button",{name:"My selection (3)",exact:true})).toBeVisible();
 const saved=await page.evaluate(()=>localStorage.getItem("yojohan:seasonal-planner:v1"));
 await expect(titles).toHaveText(["Sekiro: No Defeat (TV)","Hirayasumi","Later TV"],{timeout:20000});
 await expect(dates).toHaveText(["January 6, 2027","January 9, 2027","January 12, 2027"]);
 await page.getByRole("button",{name:"List",exact:true}).click();
 await expect(dates).toHaveText(["2027-01-06","2027-01-09","2027-01-12"]);
 expect(await page.evaluate(()=>localStorage.getItem("yojohan:seasonal-planner:v1"))).toBe(saved);
 expect(catalogRequests).toBe(0);
});
