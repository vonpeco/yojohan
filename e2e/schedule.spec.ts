import { test, expect } from "@playwright/test";

test("Schedule displays Argentina times, delays and filters", async ({page})=>{
 await page.clock.setFixedTime(new Date("2026-12-05T12:00:00Z"));
 await page.route("**/api/schedule?*",route=>route.fulfill({json:[
 {title:"PSYREN",route:"psyren",episodeDate:"2026-11-30T11:30:00-03:00",episodeNumber:7,airingStatus:"delayed-air",delayedUntil:"2026-12-07T00:00:00Z",airType:"sub"},
 {title:"Paw & Palaces",route:"paw",episodeDate:"2026-12-02T11:30:00-03:00",episodeNumber:12,donghua:true,airType:"sub"}
 ]}));
 await page.goto("./");
 await page.getByRole("button",{name:"Schedule",exact:false}).first().click();
 await expect(page.getByLabel("Filtrar por lista MAL")).toHaveValue("watching");
 await page.getByLabel("Filtrar por lista MAL").selectOption("all");
 await expect(page.getByRole("link",{name:/PSYREN/})).toBeVisible();
 await expect(page.getByRole("link",{name:/PSYREN/})).toContainText("11:30");
 await expect(page.getByRole("link",{name:/PSYREN/})).toContainText("RETRASADO");
 await expect(page.getByRole("link",{name:/PSYREN/})).toContainText("2026-12-07");
 await page.getByLabel("Ocultar donghua").check();
 await expect(page.getByRole("link",{name:/Paw & Palaces/})).toHaveCount(0);
 await page.getByRole("textbox",{name:"Buscar anime"}).fill("no match");
 await expect(page.getByRole("link",{name:/PSYREN/})).toHaveCount(0);
});
test("Schedule reports Worker failure",async ({page})=>{
 await page.route("**/api/schedule?*",route=>route.fulfill({status:503,body:"Unavailable"}));
 await page.goto("./");
 await page.getByRole("button",{name:"Schedule",exact:false}).first().click();
 await expect(page.getByRole("alert").filter({hasText:"HTTP 503"})).toBeVisible();
});

 test("Mobile Schedule switches days without horizontal calendar scrolling",async ({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.clock.setFixedTime(new Date("2026-12-05T12:00:00Z"));
 await page.route("**/api/schedule?*",route=>route.fulfill({json:[{title:"Monday anime",route:"monday",episodeDate:"2026-11-30T12:00:00Z",episodeNumber:1}]}));
 await page.goto("./");
 await page.getByRole("button",{name:"Schedule",exact:false}).first().click();
 await page.getByLabel("Filtrar por lista MAL").selectOption("all");
 const picker=page.locator(".schedule-day-picker");
 await expect(picker).toBeVisible();
 await expect(picker.locator("button")).toHaveCount(7);
 await picker.locator("button").first().click();
 await expect(page.getByRole("link",{name:/Monday anime/})).toBeVisible();
 await expect(picker.locator("button").first()).toHaveAttribute("aria-pressed","true");
 });

test("Schedule filters existing MAL list by ID and rejects ambiguous titles",async ({page})=>{
 await page.clock.setFixedTime(new Date("2026-12-05T12:00:00Z"));
 await page.route("**/api/animelist?*",route=>route.fulfill({json:{data:[{node:{id:101,title:"Different title"},list_status:{status:"watching"}},{node:{id:102,title:"Pending anime"},list_status:{status:"plan_to_watch"}},{node:{id:103,title:"Ambiguous"},list_status:{status:"watching"}},{node:{id:104,title:"Ambiguous"},list_status:{status:"plan_to_watch"}}],paging:{}}}));
 await page.route("**/api/schedule?*",route=>route.fulfill({json:[{title:"ID match",malId:101,route:"id-match",episodeDate:"2026-12-05T12:00:00Z",episodeNumber:1},{title:"Pending anime",route:"pending",episodeDate:"2026-12-05T12:00:00Z",episodeNumber:1},{title:"Ambiguous",route:"ambiguous",episodeDate:"2026-12-05T12:00:00Z",episodeNumber:1}]}));
 await page.goto("./");
 await page.getByRole("button",{name:"Schedule",exact:false}).first().click();
 const filter=page.getByLabel("Filtrar por lista MAL");
 await expect(filter).toHaveValue("watching");
 await expect(page.getByRole("link",{name:/ID match/})).toBeVisible();
 await expect(page.getByRole("link",{name:/Ambiguous/})).toHaveCount(0);
 await filter.selectOption("plan_to_watch");
 await expect(page.getByRole("link",{name:/Pending anime/})).toBeVisible();
 await expect(page.getByRole("link",{name:/ID match/})).toHaveCount(0);
});

test("Schedule navigates four weeks across ISO year boundary and keeps Watching",async ({page})=>{
 await page.clock.setFixedTime(new Date("2026-12-26T12:00:00Z"));
 await page.route("**/api/animelist?*",route=>route.fulfill({json:{data:[{node:{id:101,title:"Future anime"},list_status:{status:"watching"}}],paging:{}}}));
 await page.route("**/api/schedule*",route=>{
  const url=new URL(route.request().url());
  const key=url.searchParams.has("week")?url.searchParams.get("year")+"-"+url.searchParams.get("week"):"current";
  const dates:Record<string,string>={"2026-52":"2026-12-26","2026-53":"2026-12-28","2027-1":"2027-01-04","2027-2":"2027-01-11"};
  return route.fulfill({json:dates[key]?[{title:"Future anime",malId:101,route:"future",episodeDate:dates[key]+"T12:00:00Z",episodeNumber:1}]:[]});
 });
 await page.goto("./");
 await page.getByRole("button",{name:"Schedule",exact:false}).first().click();
 const next=page.getByRole("button",{name:"Semana siguiente"});
 const prev=page.getByRole("button",{name:"Semana anterior"});
 await expect(prev).toBeDisabled();
 await expect(page.getByLabel("Filtrar por lista MAL")).toHaveValue("watching");
 await expect(page.getByRole("link",{name:/Future anime/})).toBeVisible();
 for(const label of ["Próxima semana","En 2 semanas","En 3 semanas"]){
  await next.click();
  await expect(page.getByText(label,{exact:true})).toBeVisible();
  await expect(page.getByRole("link",{name:/Future anime/})).toBeVisible();
  await expect(page.getByLabel("Filtrar por lista MAL")).toHaveValue("watching");
 }
 await expect(next).toBeDisabled();
 await prev.click();
 await expect(page.getByText("En 2 semanas",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Hoy",exact:true}).click();
 await expect(prev).toBeDisabled();
 await expect(page.getByText("Semana actual",{exact:true})).toBeVisible();
});


test("Schedule requests the Argentina current week even after UTC rolls over to Monday",async ({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.clock.setFixedTime(new Date("2026-12-07T01:17:00Z"));
 const requested:string[]=[];
 await page.route("**/api/schedule*",route=>{
  const url=new URL(route.request().url());
  const key=url.searchParams.get("year")+"-"+url.searchParams.get("week");
  requested.push(key);
  const date=key==="2026-49"?"2026-12-06T20:00:00Z":"2026-12-07T12:00:00Z";
  return route.fulfill({json:[{title:"Boundary anime",route:"boundary",episodeDate:date,episodeNumber:1}]});
 });
 await page.goto("./");
 await page.getByRole("button",{name:"Schedule",exact:false}).first().click();
 await page.getByLabel("Filtrar por lista MAL").selectOption("all");
 await expect(page.getByRole("link",{name:/Boundary anime/})).toBeVisible();
 expect(requested.at(-1)).toBe("2026-49");
 await page.getByRole("button",{name:"Semana siguiente"}).click();
 await expect(page.getByRole("link",{name:/Boundary anime/})).toBeVisible();
 expect(requested.at(-1)).toBe("2026-50");
 await page.getByRole("button",{name:"Hoy",exact:true}).click();
 await expect(page.getByRole("link",{name:/Boundary anime/})).toBeVisible();
 expect(requested.at(-1)).toBe("2026-49");
});
