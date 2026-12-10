import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const file=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
test("private workspace sits outside collapsible recovery tools and remains under authenticated panel",()=>{
 const html=file("account-sync/destination/login/index.html");
 const owner=html.indexOf('<section id="owner-panel" hidden>');
 const tools=html.indexOf('<details id="account-tools" open>');
 const end=html.indexOf("</details>",tools);
 const workspace=html.indexOf('<div id="account-order-view"></div>');
 assert.ok(owner>=0&&owner<tools&&tools<end&&end<workspace&&workspace<html.indexOf("</section>",workspace));
 assert.equal(html.match(/id="account-order-view"/g).length,1);
 assert.ok(html.includes('id="read-account-order"'));
});
test("unlock reads verified account without mounting the legacy application",()=>{
 const panel=file("account-sync/destination/login/owner-panel.js");
 assert.ok(panel.includes("unlocked(k);if(!closed)await readAccountWorkspace();"));
 assert.ok(panel.includes('bind("read-account-order",readAccountWorkspace)'));
 assert.ok(panel.includes('el("account-tools").open=false;'));
 assert.ok(panel.includes('el("account-tools").open=true;'));
 assert.ok(panel.includes("const result=await readAccountWithOrder(records)"));
 assert.ok(!panel.includes("localStorage.setItem("));
});
