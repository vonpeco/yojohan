import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
const routeBase="/account-backup-demo/";
const allowed=new Set(["backup-demo/index.html","backup-demo/main.mjs","backup-demo/history.mjs","backup-demo/sync.mjs","backup-demo/conflicts.mjs","conflict-resolution.mjs","offline-outbox.mjs","sync-coordinator.mjs","sync-status.mjs","backup-archive.mjs","backup-readers.mjs","backup-manifest.mjs","record-crypto.mjs","record-client.mjs","media-backup.mjs"]);
test.beforeEach(async({page})=>{
 await page.route("**"+routeBase+"**",async route=>{
  const path=new URL(route.request().url()).pathname.slice(routeBase.length);
  if(!allowed.has(path)){await route.abort();return;}
  const body=readFileSync(new URL("../account-sync/staging/"+path,import.meta.url),"utf8");
  await route.fulfill({body,contentType:path.endsWith(".html")?"text/html":"application/javascript"});
 });
 await page.goto(routeBase+"backup-demo/index.html");
});
test("backup demo generates encrypted download and verifies it without restoring",async({page})=>{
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
 await expect(page.locator("#status")).toContainText("Respaldo verificado: 16 fuentes");
 await expect(page.locator("#sources li")).toHaveCount(16);
 await page.locator("#code").fill((key[0]==="a"?"b":"a")+key.slice(1));
 await page.getByRole("button",{name:"Verificar respaldo"}).click();
 await expect(page.locator("#status")).toContainText("No se pudo verificar");
 await expect(page.locator("#preview")).toBeHidden();
 await page.getByRole("button",{name:"Ocultar y descartar copia de memoria"}).click();
 await expect(recovery).toBeEmpty();
});

test("encrypted client trash recovery requires confirmation and preserves every previous revision",async({page})=>{
 const external:string[]=[];
 page.on("request",r=>{if(r.url().startsWith("https://yojohan-auth-staging.vercel.app"))external.push(r.url());});
 await page.getByRole("button",{name:"Papelera",exact:true}).click();
 await expect(page.locator("#history-records")).toContainText("Lista de prueba");
 await expect(page.locator("#history-records")).not.toContainText("Publicación de prueba");
 await page.getByRole("button",{name:"Ver historial de Lista de prueba"}).click();
 await expect(page.locator("#history-details")).toContainText("Versión actual: 3 · En papelera");
 await page.getByRole("button",{name:"Recuperar versión 2",exact:true}).click();
 await page.getByRole("button",{name:"Cancelar recuperación"}).click();
 await expect(page.locator("#history-details")).toContainText("Versión actual: 3");
 await page.getByRole("button",{name:"Recuperar versión 2",exact:true}).click();
 await page.getByRole("button",{name:"Confirmar recuperación"}).click();
 await expect(page.locator("#history-status")).toContainText("Registro recuperado como versión 4");
 await expect(page.locator("#history-details")).toContainText("Versión actual: 4 · Activa");
 await expect(page.locator("#history-details li")).toHaveCount(4);
 await expect(page.locator("#history-details li").first()).toContainText("Lista ampliada: 5 animes");
 await page.getByRole("button",{name:"Papelera",exact:true}).click();
 await expect(page.locator("#history-records")).toContainText("No hay registros");
 await page.reload();
 await page.getByRole("button",{name:"Papelera",exact:true}).click();
 await expect(page.locator("#history-records")).toContainText("Lista de prueba");
 expect(external).toEqual([]);
});

test("automatic sync demo shows offline, reconnect and retained conflicts",async({page})=>{
 const status=page.locator("#sync-status"),count=page.locator("#sync-count");
 await expect(status).toHaveAttribute("data-state","synced");
 await page.getByRole("button",{name:"Simular desconexión"}).click();
 await expect(status).toHaveAttribute("data-state","offline");
 await page.getByRole("button",{name:"Crear cambio de prueba"}).click();
 await expect(count).toContainText("1 cambios conservados");
 await page.getByRole("button",{name:"Simular reconexión"}).click();
 await expect(status).toHaveAttribute("data-state","synced");
 await expect(count).toContainText("0 cambios conservados");
 await page.getByLabel("Simular conflicto de versiones").check();
 await page.getByRole("button",{name:"Crear cambio de prueba"}).click();
 await expect(status).toHaveAttribute("data-state","conflict");
 await expect(count).toContainText("1 cambios conservados");
 await page.getByLabel("Simular conflicto de versiones").uncheck();
 await page.getByRole("button",{name:"Reintentar envío"}).click();
 await expect(status).toHaveAttribute("data-state","synced");
 await expect(count).toContainText("0 cambios conservados");
});

test("conflict comparison preserves drafts and rejects a stale choice",async({page})=>{
 await page.getByRole("button",{name:"Crear conflicto de prueba"}).click();
 await expect(page.locator("#conflict-local-text")).toContainText("celular");
 await expect(page.locator("#conflict-remote-version")).toContainText("Versión 2");
 await page.getByRole("button",{name:"Conservar mi edición"}).click();
 await page.getByRole("button",{name:"Cancelar decisión"}).click();
 await expect(page.locator("#conflict-confirmation")).toBeHidden();
 await page.getByRole("button",{name:"Conservar mi edición"}).click();
 await page.getByRole("button",{name:"Simular nueva edición remota"}).click();
 await page.getByRole("button",{name:"Confirmar decisión"}).click();
 await expect(page.locator("#conflict-status")).toContainText("La versión cambió");
 await expect(page.locator("#conflict-archive")).toContainText("0 ediciones");
 await page.getByRole("button",{name:"Actualizar comparación"}).click();
 await expect(page.locator("#conflict-remote-version")).toContainText("Versión 3");
 await page.getByRole("button",{name:"Simular eliminación remota"}).click();
 await expect(page.getByRole("button",{name:"Conservar mi edición"})).toBeDisabled();
 await page.getByRole("button",{name:"Conservar versión de la nube"}).click();
 await page.getByRole("button",{name:"Confirmar decisión"}).click();
 await expect(page.locator("#conflict-archive")).toContainText("1 ediciones");
 await expect(page.locator("#conflict-status")).toContainText("Edición local archivada");
 await expect(page.locator("#conflict-comparison")).toBeHidden();
});
