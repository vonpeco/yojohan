import {test,expect} from "@playwright/test";

// Serve the locally built UI at the exact production origin to exercise the
// real trusted-host authentication gate without accessing a real account.
test("public header hides owner login on desktop and mobile; direct /login works",async({page})=>{
 await page.route("https://yojohan.net/**",async route=>{
  const url=new URL(route.request().url());
  const response=await route.fetch({url:"http://127.0.0.1:4173"+url.pathname+url.search});
  await route.fulfill({response});
 });
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("**/api/animelist?*",r=>r.fulfill({json:{data:[],paging:{}}}));
 await page.route("**/api/schedule",r=>r.fulfill({json:[]}));
 await page.route("**/api/ask?*",r=>r.fulfill({json:{accepting:false,questions:[]}}));
 const login=page.getByRole("button",{name:"Iniciar sesión con Google"});
 const remember=page.getByLabel("Mantener sesión en este dispositivo");
 await page.goto("https://yojohan.net/");
 await expect(page.getByRole("heading",{name:"Feed",exact:true})).toBeVisible();
 await expect(login).toHaveCount(0);
 await expect(remember).toHaveCount(0);
 await page.setViewportSize({width:390,height:844});
 await page.getByRole("button",{name:"Perfil y cuenta"}).click();
 await expect(page.locator(".mobile-profile-info a")).toBeVisible();
 await expect(login).toHaveCount(0);
 await expect(remember).toHaveCount(0);
 await page.goto("https://yojohan.net/login/");
 await expect(page.getByRole("heading",{name:"Acceso privado"})).toBeVisible();
 await expect(login).toBeVisible();
 await expect(login).toBeEnabled();
 await expect(remember).toBeChecked();
 await remember.uncheck();
 await expect(remember).not.toBeChecked();
 await page.getByRole("button",{name:"Volver a yojohan"}).click();
 await expect(page).toHaveURL("https://yojohan.net/feed/");
 await expect(page.getByRole("heading",{name:"Feed",exact:true})).toBeVisible();
 await expect(login).toHaveCount(0);
 await expect(remember).toHaveCount(0);
});
