import {test,expect} from "@playwright/test";

for(const width of [390,1440]){
 test("Stacks batch import preserves existing items and retries failures at "+width,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.route("**/api/animelist?**",r=>r.fulfill({json:{data:[],paging:{}}}));
  const requests:number[]=[];let recover=false;
  await page.route("https://jikan.lucashdo.com/v1/anime/*",r=>{
   const id=Number(new URL(r.request().url()).pathname.split("/").at(-1));requests.push(id);
   if(id===33&&!recover)return r.fulfill({status:503,body:"Unavailable"});
   return r.fulfill({json:{data:{malId:id,title:"Anime "+id,imageUrl:"",type:"TV",aired:{from:"1999-01-01"}}}});
  });
  await page.goto("./");
  const nav=page.getByRole("navigation",{name:"Navegación principal"});
  if(width===390)await nav.getByRole("button",{name:"More",exact:true}).click();
  await nav.getByRole("button",{name:"Stacks",exact:true}).click();
  await page.getByRole("button",{name:"+ New Stack",exact:true}).click();
  await page.getByLabel("Título",{exact:true}).fill("Batch test");
  await page.getByRole("button",{name:"Importar enlaces",exact:true}).click();
  const input=page.getByRole("textbox",{name:"Enlaces de MyAnimeList"});
  await input.fill("https://myanimelist.net/anime/11");
  await page.getByRole("button",{name:"Importar 1 anime",exact:true}).click();
  await expect(page.getByRole("link",{name:"Anime 11",exact:true})).toBeVisible();
  await page.getByRole("textbox",{name:"Nota Anime 11"}).fill("Keep this note");
  await page.getByRole("button",{name:"Portada",exact:true}).click();
  await page.getByRole("button",{name:"Importar enlaces",exact:true}).click();
  await input.fill("Not a MAL anime https://example.com/anime/55");
  await expect(page.getByRole("button",{name:"Importar 0 anime",exact:true})).toBeDisabled();
  await input.fill("https://myanimelist.net/anime/11\n[anime](https://myanimelist.net/anime/22/Foo)\nhttps://myanimelist.net/anime/22\nhttps://myanimelist.net/anime/33");
  await expect(page.getByText("3 anime detectados · 2 duplicados · 2 nuevos")).toBeVisible();
  await page.getByRole("button",{name:"Importar 2 anime",exact:true}).click();
  await expect(page.getByRole("status").filter({hasText:"Importados: 1 · Duplicados: 2 · No importados (MAL ID): 33"})).toBeVisible();
  await expect(input).toHaveValue("https://myanimelist.net/anime/33");
  await expect(page.getByRole("link",{name:"Anime 22",exact:true})).toHaveCount(1);
  recover=true;
  await page.getByRole("button",{name:"Importar 1 anime",exact:true}).click();
  await expect(page.getByRole("link",{name:"Anime 33",exact:true})).toBeVisible();
  await expect(input).toHaveCount(0);
  expect(requests).toEqual([11,22,33,33]);
  await page.reload();
  if(width===390)await nav.getByRole("button",{name:"More",exact:true}).click();
  await nav.getByRole("button",{name:"Stacks",exact:true}).click();
  await page.getByRole("button",{name:/Batch test/}).click();
  await expect(page.getByRole("textbox",{name:"Nota Anime 11"})).toHaveValue("Keep this note");
  await expect(page.getByRole("button",{name:"Portada ✓",exact:true})).toHaveCount(1);
  await expect(page.locator(".stacks-grid article")).toHaveCount(3);
  expect(await page.locator(".stacks-panel").evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
 });
}
