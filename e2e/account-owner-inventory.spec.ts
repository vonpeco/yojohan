import {test,expect} from "@playwright/test";
const ownerOrigin="https://vonpeco.github.io";
const localOrigin="http://127.0.0.1:4173";
const legacy="https://vonpeco-challenges-sync.madcapsoru.workers.dev";
test("inventory route opens without mounting the legacy app and requires a local workspace",async({page})=>{
 await page.route(ownerOrigin+"/**",async route=>{
  const url=new URL(route.request().url());
  const path=url.pathname==="/yojohan/"?"/":url.pathname.replace(/^\/yojohan\//,"/");
  const response=await route.fetch({url:localOrigin+path+url.search});
  await route.fulfill({response});
 });
 await page.route(legacy+"/**",route=>{throw Error("Unexpected legacy request "+route.request().method());});
 await page.goto(ownerOrigin+"/yojohan/?backup-inventory=1");
 await expect(page.getByRole("heading",{name:"Respaldo y migración"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Espacio local no disponible"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Consultar inventario"})).toHaveCount(0);
});
test("inventory exposes source counts but not secrets and makes only GET requests",async({page})=>{
 const code="a".repeat(32)+"."+"b".repeat(64);
 await page.addInitScript(({code,origin})=>{if(location.origin===origin)localStorage.setItem("awc2027-vonpeco-workspace-v1",JSON.stringify({syncCode:code,categories:[],missions:[],challenges:[{id:"fixture"}]}));},{code,origin:ownerOrigin});
 await page.route(ownerOrigin+"/**",async route=>{
  const url=new URL(route.request().url());
  const path=url.pathname==="/yojohan/"?"/":url.pathname.replace(/^\/yojohan\//,"/");
  await route.fulfill({response:await route.fetch({url:localOrigin+path+url.search})});
 });
 const requests:string[]=[];
 await page.route(legacy+"/**",async route=>{
  requests.push(route.request().method());
  await route.fulfill({status:404,headers:{"Access-Control-Allow-Origin":ownerOrigin},body:"{}"});
 });
 await page.goto(ownerOrigin+"/yojohan/?backup-inventory=1");
 await page.getByRole("button",{name:"Consultar inventario"}).click();
 await expect(page.getByRole("heading",{name:"Resultado del inventario"})).toBeVisible();
 await expect(page.getByText("El respaldo completo todavía no está verificado.",{exact:false})).toBeVisible();
 await expect(page.getByText("Challenges, Feed y datos locales",{exact:true})).toBeVisible();
 await expect(page.getByText("Coincidente · 1 registros",{exact:true})).toHaveCount(1);
 await expect(page.getByText(code,{exact:false})).toHaveCount(0);
 expect(requests).toEqual(Array(8).fill("GET"));
});
