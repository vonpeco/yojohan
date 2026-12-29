import {test,expect,chromium} from "@playwright/test";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {resolve,join} from "node:path";

test("unpacked Chrome extension shares the outer post through an existing owner tab without closing it",async()=>{
 const profile=await mkdtemp(join(tmpdir(),"yojohan-chrome-test-"));
 const extension=resolve("extensions/yojohan-x");
 const context=await chromium.launchPersistentContext(profile,{
  channel:"chromium",headless:true,ignoreDefaultArgs:["--disable-extensions"],
  args:["--disable-extensions-except="+extension,"--load-extension="+extension]
 });
 try{
  await context.route("https://x.com/**",r=>r.fulfill({contentType:"text/html",body:`<!doctype html><article data-testid="tweet"><a href="/main/status/123"><time>now</time></a><div data-testid="quoteTweet"><a href="/quoted/status/999"><time>then</time></a><div role="group"><button data-testid="like">Quoted</button></div></div><div role="group" id="outer"><button data-testid="reply">Reply</button></div></article>`}));
  await context.route("https://yojohan.net/**",r=>r.fulfill({contentType:"text/html",body:`<!doctype html><span hidden data-yojohan-share-bridge="2" data-share-ready="true" data-share-token="old-receipt" data-share-state="success" data-share-pending="false"></span><script>
   const marker=document.querySelector('[data-yojohan-share-bridge]');
   async function receive(){const u=new URL(location.href),token=u.searchParams.get('share-x');if(!token)return;
    const cache=await caches.open('yojohan-share-v1'),key=location.origin+'/receive-x/'+token,res=await cache.match(key);
    if(!res)return;const value=await res.json();document.body.dataset.received=value.id;
    marker.dataset.shareToken=token;marker.dataset.shareState='success';
    await cache.delete(key);u.searchParams.delete('share-x');history.replaceState(null,'',u.href);
   }window.addEventListener('popstate',receive);receive();
   </script>`}));
  const owner=await context.newPage();await owner.goto("https://yojohan.net/stacks");
  const x=await context.newPage();await x.goto("https://x.com/home");
  const button=x.locator("#outer [data-yojohan]");
  await expect(button).toHaveAttribute("data-yojohan","123",{timeout:15000});
  await expect(x.locator("[data-testid=quoteTweet] [data-yojohan]")).toHaveCount(0);
  await button.click();
  await expect(button).toHaveText("✓",{timeout:20000});
  await expect(owner.locator("body")).toHaveAttribute("data-received","123");
  expect(owner.url()).toBe("https://yojohan.net/stacks");expect(owner.isClosed()).toBe(false);
  await owner.close();await button.click();await expect(button).toHaveText("✓",{timeout:20000});
  await expect.poll(()=>context.pages().filter(p=>p.url().startsWith("https://yojohan.net")).length).toBe(0);
 }finally{await context.close();await rm(profile,{recursive:true,force:true});}
});

test("injects with a header-only permalink, handles quoted posts, alternative hosts and recycled cards",async()=>{
 const profile=await mkdtemp(join(tmpdir(),"yojohan-chrome-dom-"));
 const extension=resolve("extensions/yojohan-x");
 const context=await chromium.launchPersistentContext(profile,{
  channel:"chromium",headless:true,ignoreDefaultArgs:["--disable-extensions"],
  args:["--disable-extensions-except="+extension,"--load-extension="+extension]
 });
 try{
  await context.route("https://www.x.com/**",r=>r.fulfill({contentType:"text/html",body:`<!doctype html>
  <article role="article" id="first"><div data-testid="User-Name"><a href="/main/status/123">2h</a></div><div role="link"><div data-testid="User-Name"><a href="/quoted/status/999"><time>then</time></a></div><div role="group"><button data-testid="like">Quoted</button></div></div><div id="new-actions"><button data-testid="reply">Reply</button></div></article>
  <article data-testid="tweet" id="second"><div data-testid="User-Name"><a href="/other/status/456">3h</a></div><div role="group" id="real-actions"><button data-testid="bookmark">Bookmark</button></div><div role="group">A different group</div></article>
  <article data-testid="tweet" id="ambiguous"><a href="/a/status/10"><time>now</time></a><a href="/b/status/20"><time>then</time></a></article>
  `}));
  const x=await context.newPage();await x.goto("https://www.x.com/home");
  const first=x.locator("#first > [data-yojohan]");
  await expect(first).toHaveAttribute("data-yojohan","123",{timeout:15000});
  await expect(x.locator('[role="link"] [data-yojohan]')).toHaveCount(0);
  await expect(x.locator("#real-actions [data-yojohan]")).toHaveAttribute("data-yojohan","456");
  await expect(x.locator("#ambiguous [data-yojohan]")).toHaveCount(0);
  await x.locator("#first [data-testid=User-Name] a").first().evaluate(a=>a.setAttribute("href","/main/status/789"));
  await expect(first).toHaveAttribute("data-yojohan","789");
  await x.locator("#first [data-testid=User-Name] a").first().evaluate(a=>a.setAttribute("href","/main"));
  await expect(first).toHaveCount(0);
  await x.locator("#first [data-testid=User-Name] a").first().evaluate(a=>a.setAttribute("href","/main/status/321"));
  await expect(first).toHaveAttribute("data-yojohan","321");
 }finally{await context.close();await rm(profile,{recursive:true,force:true});}
});

test("exact detail URL supplies a standalone fallback without mislabeling replies or quotes",async()=>{
 const profile=await mkdtemp(join(tmpdir(),"yojohan-chrome-detail-"));
 const extension=resolve("extensions/yojohan-x");
 const context=await chromium.launchPersistentContext(profile,{
  channel:"chromium",headless:true,ignoreDefaultArgs:["--disable-extensions"],
  args:["--disable-extensions-except="+extension,"--load-extension="+extension]
 });
 try{
  await context.route("https://x.com/**",r=>r.fulfill({contentType:"text/html",body:`<!doctype html>
   <main role="main"><article data-testid="tweet" id="parent"><a href="/a/status/111"><time>parent</time></a><div role="group"><button data-testid="reply">Reply</button></div></article>
   <article data-testid="tweet" id="detail"><div data-testid="User-Name"><a href="/saga_ce">Saga</a></div><time>now</time>
    <div data-testid="quoteTweet"><a href="/a/status/999"><time>quoted</time></a></div>
    <div role="group"><button data-testid="reply">Reply</button></div></article>
   <article data-testid="tweet" id="reply"><a href="/r/status/222"><time>reply</time></a><div role="group"><button data-testid="reply">Reply</button></div></article></main>`}));
  await context.route("https://yojohan.net/**",r=>r.fulfill({contentType:"text/html",body:`<!doctype html><span hidden data-yojohan-share-bridge="2" data-share-ready="true" data-share-token="old-receipt" data-share-state="success" data-share-pending="false"></span><script>
   const marker=document.querySelector('[data-yojohan-share-bridge]');
   async function receive(){const u=new URL(location.href),token=u.searchParams.get('share-x');if(!token)return;const cache=await caches.open('yojohan-share-v1'),key=location.origin+'/receive-x/'+token,res=await cache.match(key);if(!res)return;
    const value=await res.json();document.body.dataset.received=value.id;marker.dataset.shareToken=token;marker.dataset.shareState='success';await cache.delete(key);u.searchParams.delete('share-x');history.replaceState(null,'',u.href);
   }window.addEventListener('popstate',receive);receive();</script>`}));
  const owner=await context.newPage();await owner.goto("https://yojohan.net/feed/");
  const x=await context.newPage();await x.goto("https://x.com/saga_ce/status/2137684860772704559");
  const fallback=x.getByRole("button",{name:"Compartir post abierto en yojohan"});
  await expect(fallback).toHaveAttribute("data-yojohan-route","2137684860772704559",{timeout:15000});
  await expect(x.locator("#detail [data-yojohan]")).toHaveCount(0);
  await expect(x.locator("#parent [data-yojohan]")).toHaveAttribute("data-yojohan","111");
  await expect(x.locator("#reply [data-yojohan]")).toHaveAttribute("data-yojohan","222");
  await fallback.click();
  await expect(owner.locator("body")).toHaveAttribute("data-received","2137684860772704559",{timeout:20000});
  await expect(x.locator("[data-yojohan-route]")).toHaveText("✓",{timeout:20000});
  // The real inline button replaces the fallback when the permalink appears.
  await x.locator("#detail [data-testid=User-Name] a").evaluate(a=>a.setAttribute("href","/saga_ce/status/2137684860772704559"));
  await expect(x.locator("[data-yojohan-route]")).toHaveCount(0);
  await expect(x.locator("#detail [data-yojohan]")).toHaveAttribute("data-yojohan","2137684860772704559");
  // Moving in the SPA does not retain the previous URL's fallback.
  await x.evaluate(()=>history.pushState(null,"","/saga_ce/status/333"));
  await expect(x.locator("[data-yojohan-route]")).toHaveAttribute("data-yojohan-route","333");
  await x.evaluate(()=>history.pushState(null,"","/home"));
  await expect(x.locator("[data-yojohan-route]")).toHaveCount(0);
 }finally{await context.close();await rm(profile,{recursive:true,force:true});}
});
