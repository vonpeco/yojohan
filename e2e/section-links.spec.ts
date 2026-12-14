import {test,expect} from "@playwright/test";
test.use({serviceWorkers:"block"});
test("section links survive direct visit, reload and browser history",async({page})=>{
 await page.route("**/api/publication?slug=*",route=>route.fulfill({json:{publication:{challenges:[{id:"a",name:"AWC",categories:[]}],feedPosts:[],favorites:[]}}}));
 await page.goto("/challenges/");
 await expect(page.getByRole("heading",{name:"Challenges",exact:true})).toBeVisible();
 const nav=page.getByRole("navigation",{name:"Secciones"});
 await nav.getByRole("button",{name:"Favorites by Year",exact:true}).click();
 await expect(page).toHaveURL(/\/favorites-by-year\/$/);
 await expect(page.getByRole("heading",{name:"Favorites by Year",exact:true})).toBeVisible();
 await page.reload();
 await expect(page.getByRole("heading",{name:"Favorites by Year",exact:true})).toBeVisible();
 await page.goBack();
 await expect(page).toHaveURL(/\/challenges\/$/);
 await expect(page.getByRole("heading",{name:"Challenges",exact:true})).toBeVisible();
 await page.goForward();
 await expect(page.getByRole("heading",{name:"Favorites by Year",exact:true})).toBeVisible();
});
