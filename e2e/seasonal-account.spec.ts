import {test,expect} from "@playwright/test";
import {createServer} from "vite";

test("account planner accepts rapid selections, batches pending edits and retries safely",async({page})=>{
 const server=await createServer({logLevel:"silent",server:{host:"127.0.0.1",port:0,hmr:false}});
 try{
  await server.listen();
  const address=server.httpServer?.address();
  if(!address||typeof address==="string")throw Error("Missing fixture server");
  const origin="http://127.0.0.1:"+address.port;
  await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>r.fulfill({json:{data:[{malId:11,title:"First anime",type:"TV"},{malId:12,title:"Second anime",type:"TV"},{malId:13,title:"Third anime",type:"TV"}],meta:{}}}));
  await page.route("https://jikan.lucashdo.com/v1/anime/**",r=>r.fulfill({json:{data:{malId:Number(new URL(r.request().url()).pathname.split("/").pop()),studios:[],genres:[],synopsis:"Anime synopsis",trailer:{youtubeId:"gY5nDXOtv_o"}},meta:{}}}));
  await page.route("https://i.ytimg.com/**",r=>r.fulfill({status:404,body:""}));
  await page.route("https://www.youtube-nocookie.com/**",r=>r.fulfill({contentType:"text/html",body:"Mock trailer"}));
  let confirmed:Record<string,unknown>={};
  type Batch=Record<string,{choice:string}|null>;
  const received:{batch:Batch;release:(status:number)=>void}[]=[];
  await page.route(origin+"/__test_seasonal_save",async r=>{
   const batch=r.request().postDataJSON() as Batch;
   const status=await new Promise<number>(resolve=>received.push({batch,release:resolve}));
   if(status===200)for(const [id,value] of Object.entries(batch)){if(value===null)delete confirmed[id];else confirmed[id]=value}
   await r.fulfill({status,body:""});
  });
  await page.route(origin+"/__test_seasonal_refresh",r=>r.fulfill({json:confirmed}));
  await page.goto(origin+"/e2e/seasonal-account-fixture.html");
  const first=page.getByRole("combobox",{name:"Selection for First anime"}),second=page.getByRole("combobox",{name:"Selection for Second anime"}),third=page.getByRole("combobox",{name:"Selection for Third anime"});
  await expect(first).toHaveValue("");
  await first.selectOption("planning");
  await expect(first).toHaveValue("planning");
  await expect.poll(()=>received.length).toBe(1);
  expect(Object.values(received[0].batch).map(v=>v?.choice)).toEqual(["planning"]);
  // No save has completed. Every selector remains available, including the first.
  await expect(first).toBeEnabled();await expect(second).toBeEnabled();await expect(third).toBeEnabled();
  await second.selectOption("skipping");await third.selectOption("considering");await first.selectOption("");
  await expect(second).toHaveValue("skipping");await expect(third).toHaveValue("considering");await expect(first).toHaveValue("");
  await expect(page.getByRole("button",{name:"My selection (2)"})).toBeVisible();
  const card=page.locator(".seasonal-card").filter({hasText:"Second anime"});
  await card.hover();await card.getByRole("button",{name:"Play trailer for Second anime"}).click();
  const dialog=page.getByRole("dialog",{name:"Trailer for Second anime"});await expect(dialog).toBeVisible();
  await dialog.getByRole("button",{name:"Close",exact:true}).click();
  await expect(third).toBeEnabled();
  expect(received.length).toBe(1);
  received[0].release(200);
  await expect.poll(()=>received.length).toBe(2);
  const batch2=received[1].batch;
  expect(Object.keys(batch2)).toHaveLength(3);
  expect(Object.entries(batch2).find(([id])=>id.endsWith("-11"))?.[1]).toBe(null);
  expect(Object.entries(batch2).find(([id])=>id.endsWith("-12"))?.[1]?.choice).toBe("skipping");
  expect(Object.entries(batch2).find(([id])=>id.endsWith("-13"))?.[1]?.choice).toBe("considering");
  received[1].release(200);
  await expect(page.getByText("Saving choice…")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"My selection (2)"})).toBeVisible();
  expect(Object.keys(confirmed)).toHaveLength(2);
  await second.selectOption("planning");
  await expect.poll(()=>received.length).toBe(3);
  received[2].release(409);
  await expect(card.getByRole("alert")).toContainText("Save not confirmed.");
  await expect(second).toHaveValue("planning");await expect(third).toBeEnabled();
  await third.selectOption("skipping");
  await expect(third).toHaveValue("skipping");
  await card.getByRole("button",{name:"Sync choices"}).click();
  await expect.poll(()=>received.length).toBe(4);
  expect(Object.values(received[3].batch).map(v=>v?.choice).sort()).toEqual(["planning","skipping"]);
  received[3].release(200);
  await expect(page.getByText("Saving choice…")).toHaveCount(0);
  await expect(card.getByRole("alert")).toHaveCount(0);
  await expect(first).toHaveValue("");await expect(second).toHaveValue("planning");await expect(third).toHaveValue("skipping");
  expect(Object.keys(confirmed)).toHaveLength(2);
 }finally{await server.close()}
});
