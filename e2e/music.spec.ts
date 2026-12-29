import {test,expect} from "@playwright/test";
import {featuredPlaylists} from "../src/musicPlaylists.mjs";
test.use({serviceWorkers:"block"});
const playlist=featuredPlaylists[0];
const seed=async(page:import("@playwright/test").Page)=>{
 await page.route("**/api/publication?*",r=>r.fulfill({json:{publication:{challenges:[],feedPosts:[]}}}));
 await page.route("https://www.youtube-nocookie.com/**",r=>r.fulfill({contentType:"text/html",body:"<title>Mock YouTube player</title>"}));
 await page.route("https://i.ytimg.com/**",r=>r.abort());
};
test("Music opens from the menu and selects playlist tracks on desktop and phones",async({page})=>{
 await seed(page);
 await page.route("**/api/music/playlist?*",r=>r.fulfill({json:{id:playlist.id,title:playlist.title,cover:"",total:2,partial:false,items:[
  {id:"a1b2c3d4e5F",position:0,title:"Opening One",channel:"Channel One",cover:"",duration:"1:31",playable:true},
  {id:"b1b2c3d4e5F",position:1,title:"Opening Two",channel:"Channel Two",cover:"",duration:"1:35",playable:true},
 ]}}));
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/challenges/");
 const nav=page.getByRole("navigation",{name:"Secciones"});
 await nav.getByRole("button",{name:"Music",exact:true}).click();
 await expect(page).toHaveURL(/\/music\/$/);
 await expect(page.getByRole("heading",{name:"Music",exact:true})).toBeVisible();
 await expect(page.getByText(playlist.title,{exact:true})).toBeVisible();
 await expect(page.locator(".music-track")).toHaveCount(2);
 await expect(page.getByText("Channel One",{exact:true})).toBeVisible();
 await expect(page.getByRole("link",{name:"YouTube",exact:true})).toHaveAttribute("href",playlist.url);
 const playAll=page.getByRole("button",{name:"Play all",exact:true});
 await expect(playAll).toHaveCSS("background-color","rgb(40, 33, 53)");
 await expect(playAll).toHaveCSS("color","rgb(200, 166, 245)");
 let src=new URL((await page.locator(".music-video-frame iframe").getAttribute("src"))!);
 expect(src.searchParams.get("list")).toBe(playlist.id);expect(src.searchParams.get("autoplay")).toBeNull();
 const [player,queue]=await Promise.all([page.locator(".music-player-card").boundingBox(),page.locator(".music-queue").boundingBox()]);
 expect(queue!.x).toBeGreaterThan(player!.x);
 await page.getByRole("button",{name:/Opening Two/}).click();
 await expect(page.getByRole("button",{name:/Opening Two/})).toHaveAttribute("aria-pressed","true");
 src=new URL((await page.locator(".music-video-frame iframe").getAttribute("src"))!);
 expect(src.pathname).toBe("/embed/b1b2c3d4e5F");expect(src.searchParams.get("autoplay")).toBe("1");
 await page.setViewportSize({width:390,height:844});
 await expect(nav.getByRole("button",{name:"More",exact:true})).toHaveClass(/active/);
 await nav.getByRole("button",{name:"More",exact:true}).click();
 await expect(nav.getByRole("button",{name:"Music",exact:true})).toBeVisible();
 await nav.getByRole("button",{name:"Close More",exact:true}).click();
 await expect.poll(async()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 const [mobilePlayer,mobileQueue]=await Promise.all([page.locator(".music-player-card").boundingBox(),page.locator(".music-queue").boundingBox()]);
 expect(mobileQueue!.y).toBeGreaterThanOrEqual(mobilePlayer!.y+mobilePlayer!.height);
 await page.reload();
 await expect(page.locator(".music-track")).toHaveCount(2);
});
test("Music never displays playlist owner from older cached metadata",async({page})=>{
 await seed(page);
 await page.route("**/api/music/playlist?*",r=>r.fulfill({json:{id:playlist.id,title:"Private owner test",channel:"Private Playlist Owner",cover:"",total:1,partial:false,items:[{id:"a1b2c3d4e5F",position:0,title:"Opening One",channel:"Channel One",cover:"",duration:"1:31",playable:true}]}}));
 await page.goto("/music/");
 await expect(page.getByRole("heading",{name:"Private owner test"})).toBeVisible();
 await expect(page.getByText("Private Playlist Owner",{exact:true})).toHaveCount(0);
 await expect(page.getByText("Channel One",{exact:true})).toBeVisible();
});
test("Music retains official playlist player and link without metadata",async({page})=>{
 await seed(page);
 await page.route("**/api/music/playlist?*",r=>r.fulfill({status:503,json:{error:"Unavailable"}}));
 await page.goto("/music/");
 await expect(page.locator(".music-video-frame iframe")).toBeVisible();
 await expect(page.getByText("Use the playlist menu in the YouTube player to choose a video.")).toBeVisible();
 await expect(page.getByRole("link",{name:"YouTube",exact:true})).toHaveAttribute("href",playlist.url);
 await expect(page.locator(".music-track")).toHaveCount(0);
});
