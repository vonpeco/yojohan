import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("PWA manifest uses relative paths across GitHub Pages and Vercel",async()=>{
  const manifest=JSON.parse(await readFile(new URL("../public/manifest.webmanifest",import.meta.url),"utf8"));
  assert.equal(manifest.start_url,"./");
  assert.equal(manifest.scope,"./");
  assert.equal(manifest.display,"standalone");
  assert.ok(manifest.icons.some(icon=>icon.src==="./icon.svg"));
  await readFile(new URL("../public/icon.svg",import.meta.url),"utf8");
});

test("service worker registration is limited to production and local preview hosts and follows the app base path",async()=>{
  const entry=await readFile(new URL("../src/main.tsx",import.meta.url),"utf8");
  assert.match(entry,/\["vonpeco\.github\.io", "127\.0\.0\.1", "localhost"\]\.includes\(window\.location\.hostname\)/);
  assert.match(entry,/const workerPath = import\.meta\.env\.BASE_URL \+ "sw\.js"/);
  assert.match(entry,/navigator\.serviceWorker\.register\(workerPath\)/);
});

test("service worker scopes caching to the app and excludes API requests",async()=>{
  const worker=await readFile(new URL("../public/sw.js",import.meta.url),"utf8");
  assert.match(worker,/const BASE = new URL\(self\.registration\.scope\)\.pathname/);
  assert.match(worker,/url\.pathname\.startsWith\(BASE\)/);
  assert.match(worker,/url\.pathname\.startsWith\(BASE \+ "api\/"\)/);
  assert.match(worker,/if \(request\.method !== "GET"\) return/);
});

test("service worker refreshes cached assets from network before offline fallback",async()=>{
  const worker=await readFile(new URL("../public/sw.js",import.meta.url),"utf8");
  assert.match(worker,/const CACHE_NAME = "vonpeco-challenges-shell-v5"/);
  assert.match(worker,/const response = await fetch\(request, \{ cache: "no-store" \}\)/);
  assert.match(worker,/await cache\.put\(cacheKey, response\.clone\(\)\)/);
  assert.match(worker,/const fallback = await cache\.match\(request\)/);
  assert.match(worker,/if \(request\.mode === "navigate"\)/);
  assert.match(worker,/cache\.match\(new URL\(BASE, self\.location\.origin\)\.href\)/);
  assert.match(worker,/event\.respondWith\(networkFirst\(request\)\)/);
});

test("service worker only deletes older caches owned by this app",async()=>{
  const worker=await readFile(new URL("../public/sw.js",import.meta.url),"utf8");
  assert.match(worker,/key\.startsWith\(CACHE_PREFIX\) && key !== CACHE_NAME/);
  assert.doesNotMatch(worker,/keys\.filter\(key => key !== CACHE_NAME\)/);
});
