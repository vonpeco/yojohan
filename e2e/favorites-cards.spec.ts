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
 await expect(editor.getByText("TV · 2024–2025 · ★ 10")).toBeVisible();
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
