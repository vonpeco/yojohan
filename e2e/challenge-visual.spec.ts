import {test,expect} from "@playwright/test";
const names=["Darts","Bingo","Plinko","Whack-a-Mole","Tarot Cards","Extra category","Final category"];
test.use({serviceWorkers:"block"});
for(const viewport of [{width:1280,height:850},{width:390,height:844}]){
 test("challenge visual refresh preserves navigation and filters at "+viewport.width,async({page})=>{
  await page.setViewportSize(viewport);
  await page.route("**/api/publication?slug=*",route=>route.fulfill({json:{publication:{title:"Test",feedPosts:[],challenges:["AWC 2025","AWC 2026","80s Decade"].map((challengeName,index)=>({id:"challenge-"+index,name:challengeName,year:2025+index,description:"7 consignas",categories:names.map((name,i)=>({id:"cat-"+i,name,criteria:[{id:"c-"+i,order:i+1,title:"Watch "+name,status:i===0?"completed":"not_started",anime:[]}]}))}))}}}));
  await page.goto("/share/vonpeco-challenges");
  await page.getByRole("navigation",{name:"Secciones"}).getByRole("button",{name:"Challenges",exact:true}).click();
  await expect(page.getByRole("heading",{name:"AWC 2025",exact:true})).toBeVisible();
  await expect(page.locator(".challenge-hero-art")).toHaveCount(0);
  const challenges=page.getByRole("navigation",{name:"Challenges",exact:true});
  for(const name of ["AWC 2026","80s Decade","AWC 2025","AWC 2026","AWC 2025"]){
   await challenges.getByRole("button",{name,exact:true}).click();
   await expect(page.locator(".challenge-visual")).toHaveCount(1);
   await expect(page.locator(".challenge-visual").getByRole("heading",{name,exact:true})).toBeVisible();
   await expect(page.getByRole("navigation",{name:"Categorías"})).toHaveCount(1);
   await expect(page.locator(".challenge-hero-art")).toHaveCount(0);
  }

  const nav=page.getByRole("navigation",{name:"Categorías"});
  const rail=nav.locator(".challenge-category-rail");
  await expect(nav.getByRole("button",{name:/Darts/})).toHaveAttribute("aria-pressed","true");
  await expect(rail).toHaveCSS("scrollbar-width","none");
  const next=nav.getByRole("button",{name:"Más categorías"});
  await expect(next).toBeEnabled();
  await next.click();
  await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
  await nav.getByRole("button",{name:/Final category/}).click();
  await expect(nav.getByRole("button",{name:/Final category/})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByText("Watch Final category",{exact:false})).toBeVisible();
  await page.getByRole("button",{name:"Finalizadas",exact:true}).click();
  await expect(page.getByText("No hay consignas para este estado.")).toBeVisible();
  await page.getByRole("button",{name:"Pendientes",exact:true}).click();
  await expect(page.getByText("Watch Final category",{exact:false})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(2);
 });
}
