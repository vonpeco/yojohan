import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
const ui="https://yojohan-auth-staging.vercel.app";
const worker="https://yojohan-account-staging.madcapsoru.workers.dev";
test("isolated storage UI confirms recovery, encrypts writes and unlocks after reload",async({page})=>{
 let wrapped:unknown=null;
 let current:any=null;
 const history:any[]=[],bodies:string[]=[];
 await page.route("**/*",async route=>{
  const u=new URL(route.request().url());
  if(u.origin===ui){
   if(u.pathname==="/main.js"){
    await route.fulfill({contentType:"application/javascript",body:'import {mountFixturePanel} from "./fixture-panel.js"; mountFixturePanel({owner:"00000000-0000-4000-8000-000000000001",getAccessToken:async()=>"a.b.c"});'});return;
   }
   const file=u.pathname==="/"? "index.html":u.pathname.slice(1);
   if(!["index.html","login.css","fixture-panel.js","fixture-client-bundle.mjs"].includes(file)){await route.abort();return;}
   await route.fulfill({body:readFileSync(new URL("../account-sync/staging/login/"+file,import.meta.url),"utf8"),contentType:file.endsWith(".html")?"text/html":file.endsWith(".css")?"text/css":"application/javascript"});return;
  }
  if(u.origin!==worker){await route.abort();return;}
  const headers={"Access-Control-Allow-Origin":ui,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type"};
  if(route.request().method()==="OPTIONS"){await route.fulfill({status:204,headers});return;}
  const raw=route.request().postData()!;bodies.push(raw);const b=JSON.parse(raw);
  const reply=(body:unknown,status=200)=>route.fulfill({status,headers,json:body});
  if(b.accountId!=="00000000-0000-4000-8000-000000000001"){await reply({},403);return;}
  if(u.pathname==="/api/keys/fixture"){
   if(b.action==="read"){await reply({wrappedKey:wrapped});return;}
   if(b.action==="initialize"&&!wrapped){wrapped=b.wrappedKey;await reply({initialized:true},201);return;}
   await reply({},409);return;
  }
  if(b.collection!=="feedPosts"){await reply({},400);return;}
  if(b.action==="list"){await reply({records:current&&Boolean(current.deleted_at)===(b.view==="trash")?[current]:[],nextCursor:null});return;}
  if(b.action==="history"){await reply({record:current,history:history.filter(r=>r.revision<(b.beforeRevision??Infinity))});return;}
  if(b.action==="save"&&b.expectedRevision===(current?.revision??0)&&!current?.deleted_at){
   if(current)history.unshift(current);
   current={record_id:b.recordId,revision:b.expectedRevision+1,payload:JSON.stringify(b.payload),updated_at:"2026-12-08",deleted_at:null};
   await reply({ok:true,revision:current.revision});return;
  }
  if(["delete","restore"].includes(b.action)&&current&&b.expectedRevision===current.revision){
   const payload=b.action==="restore"?history.find(r=>r.revision===b.sourceRevision)?.payload:current.payload;
   if(!payload){await reply({},409);return;}
   history.unshift(current);current={...current,revision:current.revision+1,payload,deleted_at:b.action==="delete"?"2026-12-08":null};
   await reply({ok:true,revision:current.revision});return;
  }
  await reply({},409);
 });
 await page.goto(ui+"/");
 await page.getByRole("button",{name:"Consultar estado de la clave"}).click();
 await page.getByRole("button",{name:"Generar clave de prueba"}).click();
 const code=page.locator("#fixture-code");await expect(code).toHaveText(/^[a-f0-9]{64}$/);
 const secret=await code.innerText();
 const enroll=page.getByRole("button",{name:"Confirmar y guardar clave cifrada"});
 await expect(enroll).toBeDisabled();await page.locator("#fixture-confirm").fill("incorrecto");await expect(enroll).toBeDisabled();
 await page.locator("#fixture-confirm").fill(secret);await enroll.click();
 await expect(page.locator("#fixture-current")).toContainText("Todavía no hay");
 await page.getByRole("button",{name:"Guardar nueva versión ficticia"}).click();
 await expect(page.locator("#fixture-current")).toContainText("Versión 1");
 await page.getByRole("button",{name:"Guardar nueva versión ficticia"}).click();
 await expect(page.locator("#fixture-current")).toContainText("Versión 2");
 expect(bodies.join("")).not.toContain(secret);expect(bodies.join("")).not.toContain("Publicación ficticia");
 await page.reload();await page.getByRole("button",{name:"Consultar estado de la clave"}).click();
 await page.locator("#fixture-recovery").fill(secret);
 await page.getByRole("button",{name:"Desbloquear clave"}).click();
 await expect(page.locator("#fixture-current")).toContainText("Versión 2");
 await expect(page.locator("#fixture-history")).toContainText("Versión 1");
 page.on("dialog",d=>d.accept());
 await page.getByRole("button",{name:"Enviar a papelera"}).click();
 await expect(page.locator("#fixture-current")).toContainText("Papelera");
 await page.getByRole("button",{name:"Recuperar versión anterior"}).click();
 await expect(page.locator("#fixture-current")).toContainText("Versión 4 · Activa");
 await page.getByRole("button",{name:"Bloquear clave de prueba"}).click();
 await expect(page.locator("#fixture-records")).toBeHidden();
 await expect(page.locator("#fixture-code")).toBeEmpty();
});
