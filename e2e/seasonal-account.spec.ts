import {test,expect} from "@playwright/test";
import {createServer} from "vite";

test("account planner keeps requested choices visible until confirmed and rolls back failures with recovery",async({page})=>{
 const server=await createServer({logLevel:"silent",server:{host:"127.0.0.1",port:0,hmr:false}});
 try{
  await server.listen();
  const address=server.httpServer?.address();
  if(!address||typeof address==="string")throw Error("Missing fixture server");
  const origin="http://127.0.0.1:"+address.port;
  await page.route("https://jikan.lucashdo.com/v1/seasons/**",r=>r.fulfill({json:{data:[{malId:11,title:"Account anime",type:"TV"}],meta:{}}}));
  await page.route("https://jikan.lucashdo.com/v1/anime/**",r=>r.fulfill({json:{data:{malId:11,studios:[],genres:[],synopsis:"Anime synopsis"},meta:{}}}));
  let answer:(()=>void)|undefined;
  let confirmed:Record<string,unknown>={};
  let responseStatus=200;
  let received:Array<{id:string;value:{choice:string}|null}>=[];
  await page.route(origin+"/__test_seasonal_save",async r=>{
   const payload=r.request().postDataJSON() as {id:string;value:{choice:string}|null};
   received.push(payload);
   await new Promise<void>(resolve=>{answer=resolve});
   if(responseStatus===200){if(payload.value===null)delete confirmed[payload.id];else confirmed[payload.id]=payload.value}
   await r.fulfill({status:responseStatus,body:""});
  });
  await page.route(origin+"/__test_seasonal_refresh",r=>r.fulfill({json:confirmed}));
  await page.goto(origin+"/e2e/seasonal-account-fixture.html");
  const card=page.locator(".seasonal-card").filter({hasText:"Account anime"}),choice=card.getByRole("combobox",{name:"Selection for Account anime"});
  await expect(choice).toHaveValue("");
  async function change(value:string,status=200){
   responseStatus=status;answer=undefined;
   await choice.selectOption(value);
   await expect(choice).toHaveValue(value);
   await expect(choice).toBeDisabled();
   await expect(card.getByText("Saving choice…")).toBeVisible();
   await expect.poll(()=>!!answer).toBe(true);
   expect(received.at(-1)?.value?.choice??"").toBe(value);
   answer!();
  }
  await change("planning");
  await expect(choice).toBeEnabled();
  await expect(choice).toHaveValue("planning");
  await change("skipping");
  await expect(choice).toBeEnabled();
  await expect(choice).toHaveValue("skipping");
  await change("");
  await expect(choice).toBeEnabled();
  await expect(choice).toHaveValue("");
  expect(received.at(-1)?.value).toBe(null);
  await expect(page.getByRole("button",{name:"My selection (0)"})).toBeVisible();
  await change("considering",409);
  await expect(card.getByRole("alert")).toContainText("Save not confirmed.");
  await expect(choice).toHaveValue("");
  await expect(choice).toBeDisabled();
  await card.getByRole("button",{name:"Sync choices"}).click();
  await expect(choice).toBeEnabled();
  await expect(card.getByRole("alert")).toHaveCount(0);
  await change("skipping");
  await expect(choice).toBeEnabled();
  await expect(choice).toHaveValue("skipping");
  await expect(page.getByRole("button",{name:"My selection (1)"})).toBeVisible();
 }finally{await server.close()}
});
