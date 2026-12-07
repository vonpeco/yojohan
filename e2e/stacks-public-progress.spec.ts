import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const id = "11111111-1111-4111-8111-111111111111";
const items = [
  {id: 1, title: "Fixture watched", image: "", note: "", completed: true},
  {id: 2, title: "Fixture pending", image: "", note: "", completed: false}
];
for (const legacy of [false, true]) {
  test("public Stack " + (legacy ? "legacy snapshot" : "completion progress"), async ({page}) => {
    await page.route("**/api/publication?slug=*", async route => {
      const slug = new URL(route.request().url()).searchParams.get("slug") || "";
      const publication = {title:"Fixture", updatedAt:"2026-12-07T00:00:00Z", challenges:[], stacks: slug.startsWith("stacks-") ? [{id,title:"Fixture public Stack",description:"",items:legacy ? items.map(({completed,...item})=>item) : items}] : []};
      await route.fulfill({json:{publication},headers:{"Access-Control-Allow-Origin":"*"}});
    });
    await page.goto("/share/vonpeco-challenges?stack="+id);
    await expect(page.getByRole("heading",{name:"Stacks",exact:true})).toBeVisible();
    await expect(page.getByRole("heading",{name:"Fixture public Stack"})).toBeVisible();
    if (legacy) {
      await expect(page.getByText("Progreso disponible después de actualizar la publicación.")).toBeVisible();
      await expect(page.getByText("✓ Completed",{exact:true})).toHaveCount(0);
    } else {
      await expect(page.getByText("1/2 completados · 50%")).toBeVisible();
      await expect(page.getByRole("progressbar",{name:"Progreso del Stack"})).toHaveAttribute("value","1");
      await expect(page.getByText("✓ Completed",{exact:true})).toHaveCount(1);
      await expect(page.locator("article").filter({hasText:"Fixture watched"}).getByText("✓ Completed")).toBeVisible();
      await expect(page.locator("article").filter({hasText:"Fixture pending"}).getByText("✓ Completed")).toHaveCount(0);
    }
  });
}
