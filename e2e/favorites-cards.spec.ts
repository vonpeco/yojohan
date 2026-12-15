import {expect,test} from "@playwright/test";
test("candidate cards group by format and preserve selections",async({page})=>{
 await page.setViewportSize({width:1280,height:900});
 const data=[{node:{id:1,title:"TV anime",media_type:"tv",start_season:{year:1998},main_picture:{medium:"https://example.com/tv.png"}},list_status:{status:"completed",score:9}},{node:{id:2,title:"Movie anime",media_type:"movie",start_date:"1998-01-01"},list_status:{status:"completed",score:8}},{node:{id:3,title:"OVA anime",type:"OVA",start_date:"1998-02-01"},list_status:{status:"completed",score:7}},{node:{id:4,title:"Watching anime",media_type:"ona",start_date:"1998-01-01"},list_status:{status:"watching",score:0}}];
 await page.route("**/api/animelist?**",r=>r.fulfill({json:{data,paging:{}}}));
 await page.route("https://example.com/tv.png",r=>r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"><rect width="100" height="150" fill="purple"/></svg>'}));
 await page.goto("./");
 const nav=page.getByRole("navigation",{name:"Navegación principal"});
 await nav.getByRole("button",{name:"Favorites by Year",exact:true}).click();
 await page.getByRole("button",{name:/1998/}).click();
 const editor=page.getByRole("region",{name:"Favoritos de 1998"});
 const tv=editor.getByRole("region",{name:"TV",exact:true}), movie=editor.getByRole("region",{name:"Movie",exact:true}),ova=editor.getByRole("region",{name:"OVA",exact:true});
 await expect(tv.getByRole("img",{name:"TV anime"})).toBeVisible();
 await expect(movie.getByRole("article",{name:"Movie anime"})).toBeVisible();
 await expect(ova.getByRole("article",{name:"OVA anime"})).toBeVisible();
 await expect(editor.getByText("Watching anime")).toHaveCount(0);
 await tv.getByRole("button",{name:"Agregar candidata: TV anime"}).click();
 await movie.getByRole("button",{name:"Elegir ganador: Movie anime"}).click();
 await expect(tv.getByRole("button",{name:"Quitar candidata: TV anime"})).toHaveAttribute("aria-pressed","true");
 await expect(movie.getByRole("button",{name:"Quitar ganador: Movie anime"})).toHaveAttribute("aria-pressed","true");
 await editor.getByLabel("Mostrar").selectOption("saved");
 await expect(ova).toHaveCount(0);
 await page.reload();
 await nav.getByRole("button",{name:"Favorites by Year",exact:true}).click();
 await page.getByRole("button",{name:/1998/}).click();
 await expect(movie.getByRole("button",{name:"Quitar ganador: Movie anime"})).toHaveAttribute("aria-pressed","true");
 await expect(tv.getByRole("button",{name:"Quitar candidata: TV anime"})).toHaveAttribute("aria-pressed","true");
 await page.setViewportSize({width:390,height:844});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await tv.getByRole("button",{name:"Elegir ganador: TV anime"}).click();
 await expect(movie.getByRole("button",{name:"Elegir ganador: Movie anime"})).toHaveAttribute("aria-pressed","false");
 await expect(movie.getByRole("button",{name:"Quitar candidata: Movie anime"})).toHaveAttribute("aria-pressed","true");
});

test("favorites use the original airing end year, not the personal completion year",async({page})=>{
 await page.setViewportSize({width:1280,height:900});
 const data=[
 {node:{id:101,title:"Cross-year TV",media_type:"tv",start_season:{year:2024},start_date:"2024-10-01",end_date:"2025-03-01"},list_status:{status:"completed",score:10,finish_date:"2026-05-01"}},
 {node:{id:102,title:"2024 movie",media_type:"movie",start_date:"2024-01-01",end_date:"2024-01-01"},list_status:{status:"completed",finish_date:"2025-05-01"}},
 {node:{id:103,title:"Unknown end",media_type:"ova",start_season:{year:2025}},list_status:{status:"completed"}}
 ];
 await page.route("**/api/animelist?**",r=>r.fulfill({json:{data,paging:{}}}));
 await page.goto("./");
 await page.getByRole("navigation",{name:"Navegación principal"}).getByRole("button",{name:"Favorites by Year",exact:true}).click();
 await page.getByRole("button",{name:/2025/}).click();
 const editor=page.getByRole("region",{name:"Favoritos de 2025"});
 await expect(editor.getByRole("article",{name:"Cross-year TV"})).toBeVisible();
 await expect(editor.getByText("TV · 2025 · ★ 10")).toBeVisible();
 await expect(editor.getByRole("article",{name:"Unknown end"})).toBeVisible();
 await expect(editor.getByRole("article",{name:"2024 movie"})).toHaveCount(0);
 await editor.getByRole("button",{name:"Elegir ganador: Cross-year TV"}).click();
 await page.reload();
 await page.getByRole("navigation",{name:"Navegación principal"}).getByRole("button",{name:"Favorites by Year",exact:true}).click();
 await page.getByRole("button",{name:/2025/}).click();
 await expect(editor.getByRole("button",{name:"Quitar ganador: Cross-year TV"})).toHaveAttribute("aria-pressed","true");
 await page.getByRole("button",{name:/2024.*Pending/}).click();
 await expect(page.getByRole("region",{name:"Favoritos de 2024"}).getByRole("article",{name:"Cross-year TV"})).toHaveCount(0);
});

test("mobile year tap brings the editor into view and close returns to the year",async({page})=>{
 await page.setViewportSize({width:1280,height:900});
 const data=Array.from({length:36},(_,i)=>({node:{id:200+i,title:"Anime "+(2025-i),media_type:"tv",start_date:(2025-i)+"-01-01"},list_status:{status:"completed",score:8}}));
 await page.route("**/api/animelist?**",r=>r.fulfill({json:{data,paging:{}}}));
 await page.goto("./");
 await page.getByRole("navigation",{name:"Navegación principal"}).getByRole("button",{name:"Favorites by Year",exact:true}).click();
 await page.setViewportSize({width:390,height:844});
 const year=page.getByRole("button",{name:/2025.*Pending/});
 await year.click();
 const editor=page.getByRole("region",{name:"Favoritos de 2025"});
 await expect(editor.getByRole("heading",{name:"2025",exact:true})).toBeInViewport();
 await expect(editor.getByRole("textbox",{name:"Buscar anime"})).toBeInViewport();
 await editor.getByRole("button",{name:"Cerrar",exact:true}).click();
 await expect(editor).toHaveCount(0);
 await expect(year).toBeInViewport();
 await expect(year).toBeFocused();
 await year.click();
 await expect(editor.getByRole("textbox",{name:"Buscar anime"})).toBeInViewport();
});

test("public favorites share annual tile styling without exposing editing controls",async({page})=>{
 await page.setViewportSize({width:1280,height:900});
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[],favorites:[
 {year:2024,winnerId:101,anime:[{id:101,title:"Winner anime",posterUrl:"https://example.com/winner.png"},{id:102,title:"Other candidate"}]},
 {year:2025,winnerId:null,anime:[{id:103,title:"First candidate"},{id:104,title:"Second candidate"}]}
 ]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("https://example.com/winner.png",r=>r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"><rect width="100" height="150" fill="purple"/></svg>'}));
 await page.goto("/share/vonpeco-challenges");
 await page.getByRole("navigation",{name:"Secciones"}).getByRole("button",{name:"Favorites by Year",exact:true}).click();
 const cards=page.locator(".fy-year-grid > .fy-year-card");
 await expect(cards).toHaveCount(2);
 await expect(cards.first()).toHaveAttribute("aria-label","2025");
 await expect(cards.first().locator(".fy-year-caption")).toHaveText("2 candidates");
 await expect(cards.last().locator(".fy-year-caption")).toHaveText("Winner anime");
 await expect(cards.last().getByRole("link",{name:"Winner anime"})).toHaveAttribute("href","https://myanimelist.net/anime/101");
 await expect(cards.last().getByRole("link",{name:"Other candidate"})).toHaveCount(0);
 await expect(cards.last()).toHaveCSS("background-color","rgb(33, 28, 43)");
 await expect(page.getByRole("button",{name:/Guardar cambios|Publicar \/ actualizar favoritos|PNG ·/})).toHaveCount(0);
 await page.setViewportSize({width:390,height:844});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});


test("manual inclusion by MAL ID supports the same compilation in separate years",async({page})=>{
 const data=[{node:{id:123,title:"Compilation OVA",media_type:"ova",start_date:"1985-01-01",end_date:"1989-01-01"},list_status:{status:"completed",score:9}}];
 await page.route("**/api/animelist?**",r=>r.fulfill({json:{data,paging:{}}}));
 await page.goto("./");
 const nav=page.getByRole("navigation",{name:"Navegación principal"});
 await nav.getByRole("button",{name:"Favorites by Year",exact:true}).click();
 for(const year of [1985,1986]){
  await page.getByRole("textbox",{name:"Año manual",exact:true}).fill(String(year));
  await page.getByRole("button",{name:"Abrir año",exact:true}).click();
  const editor=page.getByRole("region",{name:"Favoritos de "+year});
  await expect(editor.getByRole("article",{name:"Compilation OVA"})).toHaveCount(0);
  const details=editor.locator(".fy-manual-add");
  if(!await details.evaluate(e=>(e as HTMLDetailsElement).open))await details.locator("summary").click();
  await editor.getByRole("textbox",{name:"MAL ID o enlace"}).fill(year===1985?"123":"https://myanimelist.net/anime/123/Compilation");
  await editor.getByRole("button",{name:"Buscar ID",exact:true}).click();
  await editor.getByRole("button",{name:"Agregar candidata",exact:true}).click();
  const card=editor.getByRole("article",{name:"Compilation OVA"});
  await expect(card).toBeVisible();
  await expect(card.getByText("Inclusión manual · MAL: 1989")).toBeVisible();
  await card.getByRole("button",{name:"Elegir ganador: Compilation OVA"}).click();
  await expect(card.getByRole("button",{name:"Quitar ganador: Compilation OVA"})).toHaveAttribute("aria-pressed","true");
  await editor.getByRole("button",{name:"Cerrar",exact:true}).click();
 }
 await page.reload();
 await nav.getByRole("button",{name:"Favorites by Year",exact:true}).click();
 for(const year of [1985,1986]){
  await page.getByRole("button",{name:new RegExp(year+".*Compilation OVA")}).click();
  const editor=page.getByRole("region",{name:"Favoritos de "+year});
  await expect(editor.getByRole("button",{name:"Quitar ganador: Compilation OVA"})).toHaveAttribute("aria-pressed","true");
  await editor.getByRole("button",{name:"Cerrar",exact:true}).click();
 }
 await page.getByRole("button",{name:/1989.*Pending/}).click();
 await expect(page.getByRole("region",{name:"Favoritos de 1989"}).getByRole("button",{name:"Elegir ganador: Compilation OVA"})).toHaveAttribute("aria-pressed","false");
});
