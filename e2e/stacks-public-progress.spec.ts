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

for (const width of [390, 1280]) {
  test("Stack card metadata stays aligned at "+width+"px", async ({page}) => {
    await page.setViewportSize({width,height:900});
    const cards = [
      {...items[0],title:"Short title",format:"TV",year:1979},
      {...items[1],title:"A substantially longer anime title that wraps across several lines",format:"OVA",year:1989},
      {...items[1],id:3,title:"Another title",format:"Movie",year:2022}
    ];
    await page.route("**/api/publication?slug=*", async route => {
      const slug=new URL(route.request().url()).searchParams.get("slug")||"";
      await route.fulfill({json:{publication:{title:"Fixture",updatedAt:"2026-12-07T00:00:00Z",challenges:[],stacks:slug.startsWith("stacks-")?[{id,title:"Fixture public Stack",description:"",items:cards}]:[]}},headers:{"Access-Control-Allow-Origin":"*"}});
    });
    await page.goto("/share/vonpeco-challenges?stack="+id);
    const meta=page.locator(".stack-item-meta");
    await expect(meta).toHaveCount(3);
    await expect(meta.nth(0)).toHaveText("TV · 1979");
    await expect(meta.nth(1)).toHaveText("OVA · 1989");
    await expect(meta.nth(2)).toHaveText("Movie · 2022");
    const bounds=await meta.evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().top));
    expect(Math.max(...bounds)-Math.min(...bounds)).toBeLessThan(1);
    const grid=page.locator(".stacks-grid");
    if(width===390) expect(await grid.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(" ").length)).toBe(3);
    await expect(page.locator(".stack-item-completed")).toHaveCount(1);
  });
}
