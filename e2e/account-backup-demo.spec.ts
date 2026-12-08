import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
const routeBase="/account-backup-demo/";
const allowed=new Set(["backup-demo/index.html","backup-demo/main.mjs","backup-archive.mjs","backup-readers.mjs","backup-manifest.mjs","record-crypto.mjs","media-backup.mjs"]);
test("backup demo generates encrypted download and verifies it without restoring",async({page})=>{
 await page.route("**"+routeBase+"**",async route=>{
  const path=new URL(route.request().url()).pathname.slice(routeBase.length);
  if(!allowed.has(path)){await route.abort();return;}
  const body=readFileSync(new URL("../account-sync/staging/"+path,import.meta.url),"utf8");
  await route.fulfill({body,contentType:path.endsWith(".html")?"text/html":"application/javascript"});
 });
 await page.goto(routeBase+"backup-demo/index.html");
 await expect(page.getByText("Demostración con datos ficticios.",{exact:false})).toBeVisible();
 await page.getByRole("button",{name:"Generar respaldo de prueba"}).click();
 const recovery=page.locator("#recovery");
 await expect(recovery).toHaveText(/^[a-f0-9]{64}$/);
 const key=await recovery.innerText();
 const button=page.getByRole("button",{name:"Descargar respaldo cifrado"});
 await expect(button).toBeDisabled();
 await page.locator("#confirmed").check();
 const [download]=await Promise.all([page.waitForEvent("download"),button.click()]);
 const path=await download.path();
 expect(path).toBeTruthy();
 const data=readFileSync(path!,"utf8");
 expect(data).not.toContain(key);expect(data).not.toContain("Publicación ficticia");
 await page.locator("#file").setInputFiles({name:"backup.json",mimeType:"application/json",buffer:Buffer.from(data)});
 await page.locator("#code").fill(key);
 await page.getByRole("button",{name:"Verificar respaldo"}).click();
 await expect(page.getByRole("status")).toContainText("Respaldo verificado: 16 fuentes");
 await expect(page.locator("#sources li")).toHaveCount(16);
 await page.locator("#code").fill((key[0]==="a"?"b":"a")+key.slice(1));
 await page.getByRole("button",{name:"Verificar respaldo"}).click();
 await expect(page.getByRole("status")).toContainText("No se pudo verificar");
 await expect(page.locator("#preview")).toBeHidden();
 await page.getByRole("button",{name:"Ocultar y descartar copia de memoria"}).click();
 await expect(recovery).toBeEmpty();
});
