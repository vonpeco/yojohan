import {test,expect} from "@playwright/test";

test("detect a shared X link when the Feed is already open without publishing as a visitor",async({page})=>{
  await page.route("**/api/publication?**",route=>route.fulfill({
    json:{publication:{challenges:[],feedPosts:[]}},
    headers:{"Access-Control-Allow-Origin":"*"}
  }));
  await page.goto("/share/vonpeco-challenges");
  await expect(page.getByRole("heading",{name:"Feed",exact:true})).toBeVisible();
  await expect(page.getByText("Iniciá sesión con Google y volvé a compartir el post desde X.")).toHaveCount(0);
  await page.evaluate(()=>{window.location.hash="share-x=12345678-1234-4123-8123-123456789abc";});
  await expect(page.getByText("Iniciá sesión con Google y volvé a compartir el post desde X.")).toBeVisible();
  await expect(page.getByRole("button",{name:"Reintentar publicación"})).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe("#share-x=12345678-1234-4123-8123-123456789abc");
  const bridge=page.locator('[data-yojohan-share-bridge="2"]');
  await expect(bridge).toHaveAttribute("data-share-token","12345678-1234-4123-8123-123456789abc");
  await expect(bridge).toHaveAttribute("data-share-state","error");
  await expect(bridge).toHaveAttribute("data-share-ready","false");
});

test("recognize a query-based share at startup without authorizing a visitor",async({page})=>{
  await page.route("**/api/publication?**",route=>route.fulfill({
    json:{publication:{challenges:[],feedPosts:[]}},
    headers:{"Access-Control-Allow-Origin":"*"}
  }));
  await page.goto("/share/vonpeco-challenges?share-x=12345678-1234-4123-8123-123456789abc");
  await expect(page.getByText("Iniciá sesión con Google y volvé a compartir el post desde X.")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("share-x")).toBe("12345678-1234-4123-8123-123456789abc");
});
