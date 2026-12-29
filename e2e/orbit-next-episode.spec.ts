import {test,expect} from "@playwright/test";
test("Next Episode uses the same MAL matching as Schedule and distinguishes errors from empty weeks",async({page})=>{
 await page.clock.setFixedTime(new Date("2026-12-16T19:00:00Z"));
 const entries=[
  {node:{id:101,title:"Koori no Jouheki 2nd Season",alternative_titles:{en:"The Ice Wall Season 2"}},list_status:{status:"watching"}},
  {node:{id:102,title:"Friday Anime"},list_status:{status:"watching"}},
  {node:{id:103,title:"Not watching"},list_status:{status:"plan_to_watch"}}
 ];
 const airings=[
  {malId:103,title:"Not watching",route:"not-watching",episodeNumber:4,episodeDate:"2026-12-16T21:00:00Z"},
  {malId:999,title:"The Ice Wall Season 2",route:"unrelated",episodeNumber:99,episodeDate:"2026-12-16T22:00:00Z"},
  {title:"The Ice Wall Season 2",route:"the-ice-wall-season-2",imageVersionRoute:"orbit-test-cover.svg",episodeNumber:12,episodeDate:"2026-12-17T15:30:00Z"},
  {malId:"102",title:"Friday Anime",route:"friday-anime",episodeNumber:12,episodeDate:"2026-12-18T15:00:00Z"}
 ];
 let failure=false,empty=false,malFailure=false;
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("**/api/animelist?*",r=>malFailure?r.fulfill({status:503,body:"unavailable"}):r.fulfill({json:{data:entries,paging:{}}}));
 await page.route("**/api/schedule",r=>failure?r.fulfill({status:503,body:"unavailable"}):r.fulfill({json:empty?[]:airings}));
 await page.route("**/api/ask?*",r=>r.fulfill({json:{accepting:false}}));
 await page.route("https://api.listenbrainz.org/**",r=>r.fulfill({json:{payload:{listens:[],playing_now:false}}}));
 await page.route("https://img.animeschedule.net/production/assets/public/img/orbit-test-cover.svg",r=>r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="145"><rect width="100" height="145" fill="purple"/></svg>'}));
 await page.goto("/feed/");
 const widget=page.locator(".orbit-card").filter({has:page.getByRole("heading",{name:"Next Episode",exact:true})});
 await expect(widget).toContainText("The Ice Wall Season 2 · Ep. 12");
 await expect(widget).not.toContainText("Sin próximos episodios");
 const cover=widget.locator("img.orbit-episode-cover");
 await expect(cover).toBeVisible();
 await expect(cover).toHaveAttribute("src","https://img.animeschedule.net/production/assets/public/img/orbit-test-cover.svg");
 await expect.poll(()=>cover.evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBe(100);
 const coverBox=(await cover.boundingBox())!;
 const copyBox=(await widget.locator(".orbit-episode-copy").boundingBox())!;
 expect(coverBox.width).toBeCloseTo(38,0);
 expect(coverBox.height).toBeCloseTo(55,0);
 expect(copyBox.x).toBeGreaterThanOrEqual(coverBox.x+coverBox.width);
 expect(Math.abs(copyBox.y-coverBox.y)).toBeLessThanOrEqual(1);
 await widget.getByRole("button",{name:"Ver Schedule"}).click();
 await expect(page.locator(".schedule-card").filter({hasText:"The Ice Wall Season 2"})).toHaveCount(1);
 await expect(page.locator(".schedule-card").filter({hasText:"Friday Anime"})).toHaveCount(1);
 await expect(page.locator(".schedule-card").filter({hasText:"Not watching"})).toHaveCount(0);
 await page.goto("/feed/");
 await page.route("https://img.animeschedule.net/production/assets/public/img/orbit-test-cover.svg",r=>r.abort());
 await page.reload();
 await expect(widget.locator(".orbit-episode-placeholder")).toBeVisible();
 await expect(widget).toContainText("The Ice Wall Season 2 · Ep. 12");
 failure=true;await page.reload();
 await expect(widget).toContainText("No se pudo actualizar el calendario.");
 failure=false;malFailure=true;await page.reload();
 await expect(widget).toContainText("No se pudo actualizar el calendario.");
 malFailure=false;empty=true;await page.reload();
 await expect(widget).toContainText("Sin próximos episodios de Watching esta semana.");
});

test("Last Watched includes completed anime across all pages and refreshes without reloading",async({page})=>{
 await page.clock.install({time:new Date("2026-12-29T10:00:00Z")});
 const entry=(id:number,title:string,status:string,watched:number,updated_at:string)=>({node:{id,title,num_episodes:12},list_status:{status,num_episodes_watched:watched,updated_at}});
 const entries=[
  entry(101,"Older Watching","watching",8,"2026-12-27T10:00:00Z"),
  entry(102,"Newer Plan to Watch","plan_to_watch",0,"2026-12-29T09:50:00Z"),
  entry(103,"Zero Episodes","watching",0,"2026-12-29T09:45:00Z")
 ];
 let latest=entry(104,"Recently Completed","completed",12,"2026-12-29T09:30:00Z"),failure=false;
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("**/api/animelist?*",r=>{
  if(failure)return r.fulfill({status:503,body:"unavailable"});
  const offset=Number(new URL(r.request().url()).searchParams.get("offset"));
  return r.fulfill({json:offset===0?{data:entries,paging:{next:"next"}}:{data:[latest],paging:{}}});
 });
 await page.route("**/api/schedule",r=>r.fulfill({json:[]}));
 await page.route("**/api/ask?*",r=>r.fulfill({json:{accepting:false}}));
 await page.route("https://api.listenbrainz.org/**",r=>r.fulfill({json:{payload:{listens:[],playing_now:false}}}));
 await page.goto("/feed/");
 const widget=page.locator(".orbit-card").filter({has:page.getByRole("heading",{name:"In Orbit",exact:true})});
 const last=widget.locator(".orbit-last-watched");
 await expect(last).toContainText("Recently Completed");
 await expect(last).toContainText("Ep. 12/12");
 await expect(last).toHaveAttribute("href","https://myanimelist.net/anime/104");
 latest=entry(105,"Next Watched","watching",5,"2026-12-29T09:55:00Z");
 // The already-open feed refreshes when returning to the window.
 await page.clock.fastForward(31_000);
 await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
 await expect(last).toContainText("Next Watched");
 await expect(last).toContainText("Ep. 5/12");
 // An interrupted refresh should keep the last successful card.
 failure=true;
 await page.clock.fastForward(301_000);
 await expect(widget).toContainText("No se pudo actualizar MAL.");
 await expect(last).toContainText("Next Watched");
 failure=false;latest=entry(105,"Next Watched","completed",12,"2026-12-29T10:05:00Z");
 await page.clock.fastForward(301_000);
 await expect(last).toContainText("Ep. 12/12");
 await expect(widget).not.toContainText("No se pudo actualizar MAL.");
});
