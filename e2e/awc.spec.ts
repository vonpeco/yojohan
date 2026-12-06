import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
import { encryptWorkspace } from "../src/cloudSync.js";

globalThis.crypto ??= webcrypto;

const workspaceKey = "awc2027-vonpeco-workspace-v1";
const malOrigin = "https://mal-awc2027-staging.madcapsoru.workers.dev";
const cloudOrigin = "https://awc2027-sync-staging.madcapsoru.workers.dev";

async function mockMal(page) {
  await page.route(malOrigin + "/api/animelist**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ data: [], paging: {} })
  }));
}

async function openChallenges(page) {
  await page.locator("button.nav").filter({ hasText: "Challenges" }).click();
  if (await page.getByRole("button", { name: /Todos los desafíos/ }).isVisible()) return;
  const openButton = page.locator(".challenge-row .command-actions button").first();
  await expect(openButton).toBeVisible();
  await openButton.click();
}

test.beforeEach(async ({ page }) => {
  await mockMal(page);
});

test("dashboard and navigation load without enabling MAL writes", async ({ page }) => {
  const malMutations = [];
  page.on("request", request => {
    if (request.url().startsWith(malOrigin + "/api/") &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
      malMutations.push({ url: request.url(), method: request.method() });
    }
  });

  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Tu challenge, a tu manera." })).toBeVisible();
  await expect(page.getByText("MAL · SOLO LECTURA")).toBeVisible();
  await openChallenges(page);
  await expect(page.getByRole("heading", { name: "Tus misiones", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByRole("heading", { name: "Respaldo de tu espacio AWC" })).toBeVisible();
  expect(malMutations).toEqual([]);
});

test("local workspace survives reload and exports a valid backup", async ({ page }) => {
  await page.goto("./");
  await openChallenges(page);

  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("QA personal");
  await page.getByRole("button", { name: "Crear categoría" }).click();

  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión de prueba E2E");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("Persistencia local");
  await page.locator(".form-panel select").selectOption({ label: "QA personal" });
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  await expect(page.getByText("Misión de prueba E2E")).toBeVisible();
  await page.reload();
  await openChallenges(page);
  await expect(page.getByText("Misión de prueba E2E")).toBeVisible();

  await page.getByRole("button", { name: "Import" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Descargar respaldo/ }).click();
  const download = await downloadPromise;
  const path = await download.path();
  const backup = JSON.parse(await readFile(path, "utf8"));
  expect(backup.format).toBe("awc2027-backup");
  expect(backup.missions.some(mission => mission.title === "Misión de prueba E2E")).toBe(true);
  expect(backup.categories.some(category => category.name === "QA personal")).toBe(true);

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Import" }).click();
  await page.locator(".import-file input[type=file]").setInputFiles({
    name: "awc2027-test-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup))
  });
  await page.getByRole("button", { name: "Agregar desde el respaldo" }).click();
  await openChallenges(page);
  await expect(page.getByText("Misión de prueba E2E")).toBeVisible();
});

test("corrupt local data is preserved and shown as an emergency recovery copy", async ({ page }) => {
  await page.addInitScript(({ key }) => localStorage.setItem(key, "{not valid json"), { key: workspaceKey });
  await page.goto("./");
  await page.getByRole("button", { name: "Import" }).click();

  await expect(page.getByRole("heading", { name: "Recuperación de emergencia" })).toBeVisible();
  await expect(page.getByText(/guardado automático está pausado/)).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Descargar copia original/ }).click();
  const download = await downloadPromise;
  const raw = await readFile(await download.path(), "utf8");
  expect(raw).toBe("{not valid json");
  expect(await page.evaluate(key => localStorage.getItem(key), workspaceKey)).toBe("{not valid json");
  expect(await page.evaluate(key => localStorage.getItem(key + ".recovery"), workspaceKey)).toBe("{not valid json");
});

test("mobile layout fits a 390px viewport without horizontal page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Tu challenge, a tu manera." })).toBeVisible();
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});


test("custom command bundles export and import without altering MAL", async ({ page }) => {
  const malMutations = [];
  page.on("request", request => {
    if (request.url().startsWith(malOrigin + "/api/") &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
      malMutations.push(request.method());
    }
  });

  await page.goto("./");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Comandos personalizados" })).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Exportar comandos/ }).click();
  const download = await downloadPromise;
  const bundle = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(bundle.format).toBe("awc2027-commands");
  expect(bundle.version).toBe(1);
  expect(bundle.commands.length).toBeGreaterThan(0);

  page.once("dialog", dialog => dialog.accept());
  await page.locator('label.import-file').filter({ hasText: "Importar comandos" })
    .locator('input[type="file"]').setInputFiles({
      name: "awc2027-comandos-test.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(bundle))
    });
  await openChallenges(page);
  await expect(page.getByText("Perfiles y comandos importados.")).toBeVisible();
  expect(malMutations).toEqual([]);
});

test("mission status and text filters narrow the mission list", async ({ page }) => {
  await page.goto("./");
  await openChallenges(page);

  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Filtro QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();

  for (const title of ["Misión filtro alfa", "Misión filtro beta"]) {
    await page.getByRole("button", { name: "Nueva misión" }).click();
    await page.getByPlaceholder("Ej. Ver un anime de...").fill(title);
    await page.getByPlaceholder("Requisitos o notas de la misión").fill("Prueba de filtros");
    await page.locator(".form-panel select").selectOption({ label: "Filtro QA" });
    await page.getByRole("button", { name: "Guardar misión", exact: true }).click();
  }

  const search = page.getByPlaceholder("Buscar misión, anime o MAL ID");
  await search.fill("alfa");
  await expect(page.getByText("Misión filtro alfa")).toBeVisible();
  await expect(page.getByText("Misión filtro beta")).toHaveCount(0);
  await search.clear();

  await page.locator(".mission-filters select").nth(1).selectOption("unassigned");
  await expect(page.getByText("Misión filtro alfa")).toBeVisible();
  await expect(page.getByText("Misión filtro beta")).toBeVisible();
});


test("locally edited anime dates persist after reload and never write to MAL", async ({ page }) => {
  const malMutations = [];
  page.on("request", request => {
    if (request.url().startsWith(malOrigin + "/api/") &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
      malMutations.push(request.method());
    }
  });
  await page.unroute(malOrigin + "/api/animelist**");
  await page.route(malOrigin + "/api/animelist**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      data: [{
        node: { id: 5114, title: "Fullmetal Alchemist: Brotherhood" },
        list_status: {
          status: "completed",
          start_date: "2009-04-05",
          finish_date: "2010-07-04"
        }
      }],
      paging: {}
    })
  }));

  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Fechas QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();

  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión fechas personalizadas");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("Las fechas son locales");
  await page.locator(".form-panel select").selectOption({ label: "Fechas QA" });
  await page.locator(".anime-option").filter({ hasText: "Fullmetal Alchemist: Brotherhood" }).click();
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  const mission = page.locator(".mission-card").filter({ hasText: "Misión fechas personalizadas" });
  await mission.getByRole("button", { name: "Fechas" }).click();
  await expect(mission.locator(".date-editor")).toContainText("2009-04-05");
  await mission.locator(".date-editor input[type=date]").nth(0).fill("2009-04-06");
  await mission.locator(".date-editor input[type=date]").nth(1).fill("2010-07-05");
  await mission.getByRole("button", { name: "Guardar fechas" }).click();

  await page.reload();
  await openChallenges(page);
  const reloadedMission = page.locator(".mission-card").filter({ hasText: "Misión fechas personalizadas" });
  await reloadedMission.getByRole("button", { name: "Fechas" }).click();
  await expect(reloadedMission.locator(".date-editor input[type=date]").nth(0)).toHaveValue("2009-04-06");
  await expect(reloadedMission.locator(".date-editor input[type=date]").nth(1)).toHaveValue("2010-07-05");
  await expect(reloadedMission.locator(".date-editor")).toContainText("Original de MAL: inicio 2009-04-05");
  expect(malMutations).toEqual([]);
});

test("editing one linked rule detaches it without changing the source rule", async ({ page }) => {
  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Plantillas QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();

  for (const title of ["Misión plantilla origen", "Misión plantilla vinculada"]) {
    await page.getByRole("button", { name: "Nueva misión" }).click();
    await page.getByPlaceholder("Ej. Ver un anime de...").fill(title);
    await page.getByPlaceholder("Requisitos o notas de la misión").fill("Prueba de vínculos");
    await page.locator(".form-panel select").selectOption({ label: "Plantillas QA" });
    await page.getByRole("button", { name: "Guardar misión", exact: true }).click();
  }

  const source = page.locator(".mission-card").filter({ hasText: "Misión plantilla origen" });
  await source.getByRole("button", { name: "＋ Regla automática" }).click();
  await source.locator(".rule-condition-row input").fill("Brotherhood");
  await source.getByRole("button", { name: "Guardar requisito" }).click();
  page.once("dialog", dialog => dialog.accept("Plantilla de prueba"));
  await source.getByRole("button", { name: "Guardar plantilla" }).click();

  const linked = page.locator(".mission-card").filter({ hasText: "Misión plantilla vinculada" });
  await linked.getByRole("button", { name: "＋ Regla automática" }).click();
  await linked.locator(".rule-editor select").first().selectOption({ label: "Plantilla de prueba · automática" });
  await linked.getByRole("button", { name: "Vincular plantilla seleccionada" }).click();
  await linked.getByRole("button", { name: "Guardar requisito" }).click();
  await expect(linked.getByRole("button", { name: "Actualizar plantilla vinculada" })).toBeVisible();

  await linked.getByRole("button", { name: "Editar", exact: true }).click();
  await linked.locator(".rule-condition-row input").fill("Changed locally");
  await linked.getByRole("button", { name: "Guardar requisito" }).click();
  await expect(page.getByText(/desvinculado de su plantilla/)).toBeVisible();
  await expect(source).toContainText("Título contiene Brotherhood");
  await expect(linked).toContainText("Título contiene Changed locally");
  await expect(linked.getByRole("button", { name: "Guardar plantilla" })).toBeVisible();
});


test("PWA keeps the cached workspace and MAL entries available offline", async ({ page, context }) => {
  const malMutations = [];
  page.on("request", request => {
    if (request.url().startsWith(malOrigin + "/api/") &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
      malMutations.push(request.method());
    }
  });
  await page.unroute(malOrigin + "/api/animelist**");
  await page.route(malOrigin + "/api/animelist**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      data: [{
        node: { id: 5114, title: "Fullmetal Alchemist: Brotherhood", main_picture: { medium: "" } },
        list_status: { status: "completed", start_date: "2009-04-05", finish_date: "2010-07-04" }
      }],
      paging: {}
    })
  }));

  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Tu challenge, a tu manera." })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Offline QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión disponible offline");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("Workspace local y caché MAL");
  await page.locator(".form-panel select").selectOption({ label: "Offline QA" });
  await page.locator(".anime-option").filter({ hasText: "Fullmetal Alchemist: Brotherhood" }).click();
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  // Warm the app assets under service-worker control before going offline.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tu challenge, a tu manera." })).toBeVisible();
  const cachedShell = await page.evaluate(async () => {
    const response = await caches.match(new URL("./", location.href).href);
    return response ? response.status : null;
  });
  expect(cachedShell).toBe(200);

  await page.unroute(malOrigin + "/api/animelist**");
  await context.setOffline(true);
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Tu challenge, a tu manera." })).toBeVisible();
  await expect(page.getByText("Conexión pendiente")).toBeVisible();
  await expect(page.getByText(/Sin conexión/)).toBeVisible();
  await openChallenges(page);
  const offlineMission = page.locator(".mission-card").filter({ hasText: "Misión disponible offline" });
  await expect(offlineMission).toContainText("Fullmetal Alchemist: Brotherhood");
  expect(malMutations).toEqual([]);
  await context.setOffline(false);
});


test("updating a linked template propagates the new rule to every linked mission", async ({ page }) => {
  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Propagación QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();

  for (const title of ["Misión plantilla base", "Misión receptora A", "Misión receptora B"]) {
    await page.getByRole("button", { name: "Nueva misión" }).click();
    await page.getByPlaceholder("Ej. Ver un anime de...").fill(title);
    await page.getByPlaceholder("Requisitos o notas de la misión").fill("Prueba de propagación");
    await page.locator(".form-panel select").selectOption({ label: "Propagación QA" });
    await page.getByRole("button", { name: "Guardar misión", exact: true }).click();
  }

  const source = page.locator(".mission-card").filter({ hasText: "Misión plantilla base" });
  await source.getByRole("button", { name: "＋ Regla automática" }).click();
  await source.locator(".rule-condition-row input").fill("Original");
  await source.getByRole("button", { name: "Guardar requisito" }).click();
  page.once("dialog", dialog => dialog.accept("Plantilla propagable"));
  await source.getByRole("button", { name: "Guardar plantilla" }).click();

  for (const title of ["Misión receptora A", "Misión receptora B"]) {
    const target = page.locator(".mission-card").filter({ hasText: title });
    await target.getByRole("button", { name: "＋ Regla automática" }).click();
    await target.locator(".rule-editor select").first().selectOption({ label: "Plantilla propagable · automática" });
    await target.getByRole("button", { name: "Vincular plantilla seleccionada" }).click();
    await target.getByRole("button", { name: "Guardar requisito" }).click();
  }

  const first = page.locator(".mission-card").filter({ hasText: "Misión receptora A" });
  await first.getByRole("button", { name: "Editar", exact: true }).click();
  await first.getByRole("button", { name: "Vincular plantilla seleccionada" }).click();
  await first.locator(".rule-condition-row input").fill("Actualizada");
  await first.getByRole("button", { name: "Guardar requisito" }).click();
  page.once("dialog", dialog => dialog.accept("Plantilla propagable actualizada"));
  await expect(first.getByRole("button", { name: "Actualizar plantilla vinculada" })).toHaveCount(1);
  await first.getByRole("button", { name: "Actualizar plantilla vinculada" }).click();

  const second = page.locator(".mission-card").filter({ hasText: "Misión receptora B" });
  await expect(first).toContainText("Título contiene Actualizada");
  await expect(second).toContainText("Título contiene Actualizada");
  await expect(source).toContainText("Título contiene Original");
});


test("command profiles, favorites and mobile quick access work at narrow width", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("./");
  await page.getByRole("button",{name:"More",exact:true}).click();
  await page.getByRole("button",{name:"Settings",exact:true}).click();

  const profiles = page.locator(".panel").filter({ hasText: "Perfiles de comandos" });
  await profiles.getByPlaceholder("Nombre de un nuevo perfil").fill("Perfil QA móvil");
  await profiles.getByRole("button", { name: /Crear perfil/ }).click();
  await profiles.locator("select").first().selectOption({ label: "Perfil QA móvil" });

  const commandPanel = page.locator(".panel").filter({ hasText: "Comandos personalizados" });
  await commandPanel.getByRole("button", { name: "＋ Nuevo comando" }).click();
  await commandPanel.getByPlaceholder("Ej. Abrir misiones").fill("Acceso QA móvil");
  await commandPanel.getByRole("button", { name: "Guardar comando" }).click();

  let command = commandPanel.locator(".command-row").filter({ hasText: "Acceso QA móvil" });
  await command.getByRole("button", { name: "Editar", exact: true }).click();
  await commandPanel.getByPlaceholder("Ej. Abrir misiones").fill("Acceso QA móvil editado");
  await commandPanel.getByRole("button", { name: "Guardar comando" }).click();
  command = commandPanel.locator(".command-row").filter({ hasText: "Acceso QA móvil editado" });
  await command.getByRole("button", { name: "Duplicar", exact: true }).click();
  const duplicate = commandPanel.locator(".command-row").filter({ hasText: "Acceso QA móvil editado (copia)" });
  await expect(duplicate).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await duplicate.getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(commandPanel.locator(".command-row").filter({ hasText: "Acceso QA móvil editado" })).toHaveCount(1);
  command = commandPanel.locator(".command-row").filter({ hasText: "Acceso QA móvil editado" });
  await command.getByRole("button", { name: "☆" }).click();
  await openChallenges(page);
  await page.getByRole("button", { name: "Abrir acceso rápido" }).click();
  await expect(page.locator(".quick-menu")).toContainText("Acceso QA móvil");
  const widths = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);
});


test("manual validation, comments, statistics and activity filters stay consistent", async ({ page }) => {
  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Validación QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión validación manual");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("Prueba de validación y estadísticas");
  await page.locator(".form-panel select").selectOption({ label: "Validación QA" });
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  const mission = page.locator(".mission-card").filter({ hasText: "Misión validación manual" });
  await mission.getByRole("button", { name: "＋ Requisito manual" }).click();
  await mission.getByPlaceholder("Ej. El anime tiene más de 12 episodios").fill("Confirmar visualización");
  await mission.getByRole("button", { name: "Guardar requisito" }).click();

  const rule = mission.locator(".validation-item").filter({ hasText: "Confirmar visualización" });
  await rule.locator('input[type="checkbox"]').check();
  await expect(rule).toContainText("CUMPLIDA");
  await rule.getByRole("button", { name: "＋ Comentario" }).click();
  await rule.getByPlaceholder("Comentario opcional").fill("Revisado en QA");
  await rule.getByRole("button", { name: "Guardar comentario" }).click();
  await expect(rule).toContainText("Revisado en QA");

  await page.locator("button.nav").filter({ hasText: "Stats" }).click();
  const completeStat = page.locator(".stat").filter({ hasText: "MISIONES COMPLETAS" }).locator("strong");
  await expect(completeStat).toHaveText("1");
  await page.locator(".activity-filters select").nth(0).selectOption("validation");
  await page.locator(".activity-filters select").nth(1).selectOption({ label: "Misión validación manual" });
  const today = new Date().toISOString().slice(0, 10);
  await page.locator('.activity-filters input[aria-label="Desde"]').fill(today);
  await page.locator('.activity-filters input[aria-label="Hasta"]').fill(today);
  await expect(page.locator(".activity-feed")).toContainText("Validación confirmada");
  await expect(page.locator(".activity-feed")).toContainText("Comentario actualizado");
});

test("custom missions and categories can be edited and deleted", async ({ page }) => {
  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("CRUD QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión original QA");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("Edición y eliminación");
  await page.locator(".form-panel select").selectOption({ label: "CRUD QA" });
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  const mission = page.locator(".mission-card").filter({ hasText: "Misión original QA" });
  await mission.getByRole("button", { name: "Editar misión" }).click();
  await page.locator(".mission-edit-form input").fill("Misión editada QA");
  await page.locator(".mission-edit-form").getByRole("button", { name: "Guardar cambios" }).click();
  const edited = page.locator(".mission-card").filter({ hasText: "Misión editada QA" });
  await expect(edited).toBeVisible();

  page.once("dialog", dialog => dialog.accept());
  await edited.getByRole("button", { name: "Eliminar misión", exact: true }).click();
  await expect(page.getByText("Misión editada QA")).toHaveCount(0);
  const category = page.locator(".category-block").filter({ hasText: "CRUD QA" });
  page.once("dialog", dialog => dialog.accept());
  await category.getByRole("button", { name: "Eliminar categoría" }).click();
  await expect(page.getByText("CRUD QA")).toHaveCount(0);
});


test("invalid backup import is rejected without replacing the current workspace", async ({ page }) => {
  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Backup seguro QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión que debe conservarse");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("No reemplazar ante un archivo inválido");
  await page.locator(".form-panel select").selectOption({ label: "Backup seguro QA" });
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  await page.locator("button.nav").filter({ hasText: "Import" }).click();
  await page.locator(".import-file input[type=file]").setInputFiles({
    name: "respaldo-invalido.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "wrong-format", version: 99 }))
  });
  await openChallenges(page);
  await expect(page.getByText("Misión que debe conservarse")).toBeVisible();
  await expect(page.locator(".category-block").filter({ hasText: "Backup seguro QA" })).toBeVisible();
});


test("reusing an anime across missions requires confirmation and records assignment history", async ({ page }) => {
  await page.unroute(malOrigin + "/api/animelist**");
  await page.route(malOrigin + "/api/animelist**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      data: [{
        node: { id: 5114, title: "Fullmetal Alchemist: Brotherhood", main_picture: { medium: "" } },
        list_status: { status: "completed" }
      }],
      paging: {}
    })
  }));

  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Asignación QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();

  for (const title of ["Primera misión QA", "Segunda misión QA"]) {
    await page.getByRole("button", { name: "Nueva misión" }).click();
    await page.getByPlaceholder("Ej. Ver un anime de...").fill(title);
    await page.getByPlaceholder("Requisitos o notas de la misión").fill("Reutilización con confirmación");
    await page.locator(".form-panel select").selectOption({ label: "Asignación QA" });
    await page.locator(".anime-option").filter({ hasText: "Fullmetal Alchemist: Brotherhood" }).click();
    if (title === "Segunda misión QA") {
      page.once("dialog", dialog => {
        expect(dialog.message()).toContain("ya están asignados");
        dialog.accept();
      });
    }
    await page.getByRole("button", { name: "Guardar misión", exact: true }).click();
  }

  const second = page.locator(".mission-card").filter({ hasText: "Segunda misión QA" });
  await expect(second).toContainText("Fullmetal Alchemist: Brotherhood");
  await expect(second).toContainText("Historial de asignaciones: 1 movimientos");
  await second.getByRole("button", { name: "Quitar anime" }).click();
  await expect(second).toContainText("Historial de asignaciones: 2 movimientos");
  expect(await page.evaluate(() => JSON.stringify(Object.keys(localStorage)))).toContain(workspaceKey);
});


test("an anime found by MAL ID outside the personal list is added only to the local mission", async ({ page }) => {
  const malMutations = [];
  page.on("request", request => {
    if (request.url().startsWith(malOrigin + "/api/") &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
      malMutations.push(request.method());
    }
  });
  await page.route(malOrigin + "/api/anime/999999", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ id: 999999, title: "Anime externo QA", main_picture: { medium: "" } })
  }));

  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("MAL ID QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión con anime externo");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("El anime no está en la lista personal");
  await page.locator(".form-panel select").selectOption({ label: "MAL ID QA" });
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  const mission = page.locator(".mission-card").filter({ hasText: "Misión con anime externo" });
  await mission.getByRole("button", { name: "＋ Asignar por MAL ID" }).click();
  await mission.getByPlaceholder("Ej. 5114").fill("999999");
  await mission.getByRole("button", { name: "Buscar y asignar" }).click();
  await expect(mission).toContainText("Anime externo QA");
  await expect(mission).toContainText("Historial de asignaciones: 1 movimientos");
  expect(malMutations).toEqual([]);
});


test("global and profile-specific commands stay in their intended profiles", async ({ page }) => {
  await page.goto("./");
  await page.locator("button.nav").filter({ hasText: "Settings" }).click();
  const profiles = page.locator(".panel").filter({ hasText: "Perfiles de comandos" });
  await profiles.getByPlaceholder("Nombre de un nuevo perfil").fill("Perfil exclusivo QA");
  await profiles.getByRole("button", { name: /Crear perfil/ }).click();
  await profiles.locator("select").first().selectOption({ label: "Perfil exclusivo QA" });

  const commandPanel = page.locator(".panel").filter({ hasText: "Comandos personalizados" });
  await commandPanel.getByRole("button", { name: "＋ Nuevo comando" }).click();
  await commandPanel.getByPlaceholder("Ej. Abrir misiones").fill("Solo Perfil QA");
  await commandPanel.getByRole("button", { name: "Guardar comando" }).click();

  await commandPanel.getByRole("button", { name: "＋ Nuevo comando" }).click();
  await commandPanel.getByPlaceholder("Ej. Abrir misiones").fill("Comando global QA");
  await commandPanel.locator(".form-panel select").last().selectOption("global");
  await commandPanel.getByRole("button", { name: "Guardar comando" }).click();

  await openChallenges(page);
  await page.getByRole("button", { name: "Abrir acceso rápido" }).click();
  await expect(page.locator(".quick-menu")).toContainText("Solo Perfil QA");
  await expect(page.locator(".quick-menu")).toContainText("Comando global QA");
  await page.getByRole("button", { name: "Abrir acceso rápido" }).click();

  await page.locator("button.nav").filter({ hasText: "Settings" }).click();
  await profiles.locator("select").first().selectOption({ label: "General" });
  await openChallenges(page);
  await page.getByRole("button", { name: "Abrir acceso rápido" }).click();
  await expect(page.locator(".quick-menu")).not.toContainText("Solo Perfil QA");
  await expect(page.locator(".quick-menu")).toContainText("Comando global QA");
});


test("a valid official pack preserves personal content and protects/restores official missions", async ({ page }) => {
  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Categoría personal preservada");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión personal preservada");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("No se debe borrar al importar");
  await page.locator(".form-panel select").selectOption({ label: "Categoría personal preservada" });
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  const pack = {
    format: "awc2027-official-pack",
    version: 1,
    categories: [{ id: "official-qa-category", name: "Categoría oficial QA" }],
    missions: [{
      id: "official-qa-mission",
      categoryId: "official-qa-category",
      title: "Misión oficial original QA",
      description: "Paquete sintético para probar la importación",
      requirements: [{
        id: "official-qa-rule",
        name: "Título contiene Alpha",
        mode: "automatic",
        logic: {
          id: "official-qa-group",
          combinator: "AND",
          conditions: [{ id: "official-qa-condition", field: "title", operator: "contains", value: "Alpha" }]
        }
      }]
    }]
  };

  await page.locator("button.nav").filter({ hasText: "Config" }).click();
  page.once("dialog", dialog => dialog.accept());
  await page.locator(".import-file input[type=file]").first().setInputFiles({
    name: "awc2027-official-qa.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(pack))
  });

  await openChallenges(page);
  await expect(page.getByText("Misión personal preservada")).toBeVisible();
  const officialCategory = page.locator(".category-block").filter({ hasText: "Categoría oficial QA" });
  await expect(officialCategory).toContainText("OFICIAL · PROTEGIDA");
  await expect(officialCategory.getByRole("button", { name: "Renombrar" })).toHaveCount(0);
  await expect(officialCategory.getByRole("button", { name: "Eliminar categoría" })).toHaveCount(0);
  const officialMission = page.locator(".mission-card").filter({ hasText: "Misión oficial original QA" });
  await expect(officialMission.getByRole("button", { name: "Eliminar misión" })).toHaveCount(0);

  await officialMission.getByRole("button", { name: "Editar misión" }).click();
  await page.locator(".mission-edit-form input").fill("Misión oficial editada QA");
  await page.locator(".mission-edit-form").getByRole("button", { name: "Guardar cambios" }).click();
  const editedOfficial = page.locator(".mission-card").filter({ hasText: "Misión oficial editada QA" });
  page.once("dialog", dialog => dialog.accept());
  await editedOfficial.getByRole("button", { name: "Restaurar versión oficial" }).click();
  await expect(page.getByText("Misión oficial original QA")).toBeVisible();
  await expect(page.getByText("Misión personal preservada")).toBeVisible();
});


test("mixed validation requires both the automatic match and manual confirmation", async ({ page }) => {
  await page.unroute(malOrigin + "/api/animelist**");
  await page.route(malOrigin + "/api/animelist**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      data: [{
        node: { id: 5114, title: "Alpha Test Anime", main_picture: { medium: "" } },
        list_status: { status: "completed" }
      }],
      paging: {}
    })
  }));

  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Mixto QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión mixta QA");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("Validación automática y manual");
  await page.locator(".form-panel select").selectOption({ label: "Mixto QA" });
  await page.locator(".anime-option").filter({ hasText: "Alpha Test Anime" }).click();
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  const mission = page.locator(".mission-card").filter({ hasText: "Misión mixta QA" });
  await mission.getByRole("button", { name: "＋ Requisito mixto" }).click();
  await mission.getByPlaceholder("Qué vas a comprobar manualmente").fill("Revisión humana");
  await mission.locator(".rule-condition-row input").fill("Alpha");
  await mission.getByRole("button", { name: "Guardar requisito" }).click();

  const mixedRule = mission.locator(".validation-item").filter({ hasText: "Revisión humana" });
  await expect(mixedRule).toContainText("PENDIENTE");
  await mixedRule.locator('input[type="checkbox"]').check();
  await expect(mixedRule).toContainText("CUMPLIDA");
  await expect(mixedRule).toContainText("Validación automática y confirmación manual completas.");
});


test("nested AND/OR rule groups evaluate their own combinators in the browser", async ({ page }) => {
  await page.unroute(malOrigin + "/api/animelist**");
  await page.route(malOrigin + "/api/animelist**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      data: [{
        node: { id: 5114, title: "Alpha Test Anime", main_picture: { medium: "" } },
        list_status: { status: "completed" }
      }],
      paging: {}
    })
  }));

  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Grupos lógicos QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión AND OR QA");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("Combinadores anidados");
  await page.locator(".form-panel select").selectOption({ label: "Grupos lógicos QA" });
  await page.locator(".anime-option").filter({ hasText: "Alpha Test Anime" }).click();
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  const mission = page.locator(".mission-card").filter({ hasText: "Misión AND OR QA" });
  await mission.getByRole("button", { name: "＋ Regla automática" }).click();
  const root = mission.locator(".rule-tree-group").first();
  await root.locator(".rule-condition-row input").fill("Alpha");
  await root.locator(".rule-tree-actions button").nth(1).click();

  const nested = root.locator(".rule-tree-nested").first();
  await nested.locator(".rule-tree-heading select").selectOption("OR");
  const idCondition = nested.locator(".rule-condition-row").first();
  await idCondition.locator("select").first().selectOption("malId");
  await idCondition.locator("input").fill("5114");
  await nested.locator(".rule-tree-actions button").first().click();
  const titleCondition = nested.locator(".rule-condition-row").nth(1);
  await titleCondition.locator("input").fill("Beta");

  await mission.getByRole("button", { name: "Guardar requisito" }).click();
  const rule = mission.locator(".validation-item").filter({ hasText: "Título contiene Alpha" });
  await expect(rule).toContainText("CUMPLIDA");
});


test("malformed backup import is rejected without replacing the current workspace", async ({ page }) => {
  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Backup intacto QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("No reemplazar esta misión");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("Debe sobrevivir a un import inválido");
  await page.locator(".form-panel select").selectOption({ label: "Backup intacto QA" });
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  await page.locator("button.nav").filter({ hasText: "Import" }).click();
  await page.locator(".import-file input[type=file]").first().setInputFiles({
    name: "backup-invalido.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      format: "awc2027-backup",
      version: 1,
      categories: [{ id: "bad-category", name: "Inválida" }],
      missions: [{ id: "bad-mission", categoryId: "missing-category", requirements: [] }]
    }))
  });
  await expect(page.locator(".notice")).toBeVisible();
  await openChallenges(page);
  await expect(page.getByText("No reemplazar esta misión")).toBeVisible();
  await expect(page.getByText("Inválida")).toHaveCount(0);
});

test("unknown MAL data keeps an automatic requirement pending after refresh", async ({ page }) => {
  let response = {
    data: [{
      node: { id: 5114, title: "Alpha Test Anime" },
      list_status: { status: "completed" }
    }],
    paging: {}
  };
  await page.unroute(malOrigin + "/api/animelist**");
  await page.route(malOrigin + "/api/animelist**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(response)
  }));

  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Datos pendientes QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión sin datos QA");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("No convertir ausencia de datos en fallo");
  await page.locator(".form-panel select").selectOption({ label: "Datos pendientes QA" });
  await page.locator(".anime-option").filter({ hasText: "Alpha Test Anime" }).click();
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  const mission = page.locator(".mission-card").filter({ hasText: "Misión sin datos QA" });
  await mission.getByRole("button", { name: "＋ Regla automática" }).click();
  await mission.locator(".rule-condition-row input").fill("Alpha");
  await mission.getByRole("button", { name: "Guardar requisito" }).click();
  const validation = mission.locator(".validation-item").filter({ hasText: "Título contiene Alpha" });
  await expect(validation).toContainText("CUMPLIDA");

  response = { data: [], paging: {} };
  await page.getByRole("button", { name: "Actualizar datos desde MAL en modo de solo lectura" }).click();
  await expect(validation).toContainText("PENDIENTE");
  await expect(validation).toContainText("Faltan datos de MAL");
});

test("keyboard navigation and responsive layouts remain usable at 320px, 768px and desktop", async ({ page }) => {
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("./");
    await expect(page.getByRole("heading", { name: "Tu challenge, a tu manera." })).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth
    }));
    expect(dimensions.content, "horizontal overflow at " + width + "px").toBeLessThanOrEqual(dimensions.viewport);
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./");
  await page.keyboard.press("Tab");
  const firstFocus = await page.evaluate(() => ({
    tag: document.activeElement?.tagName,
    text: document.activeElement?.textContent?.trim(),
    visible: !!document.activeElement && document.activeElement.getClientRects().length > 0
  }));
  expect(firstFocus.visible).toBe(true);
  await page.keyboard.press("Tab");
  const secondFocus = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement);
    return {
      tag: document.activeElement?.tagName,
      label: document.activeElement?.getAttribute("aria-label"),
      text: document.activeElement?.textContent?.trim(),
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth
    };
  });
  expect(secondFocus.tag).toBe("BUTTON");
  expect(secondFocus.label || secondFocus.text).toBeTruthy();
  expect(secondFocus.outlineStyle).toBe("solid");
  expect(Number.parseFloat(secondFocus.outlineWidth)).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole("navigation").getByRole("button", { name: "Challenges" })).toBeVisible();
});


test("MAL list pagination loads every page into the local anime picker", async ({ page }) => {
  const offsets = [];
  await page.unroute(malOrigin + "/api/animelist**");
  await page.route(malOrigin + "/api/animelist**", route => {
    const url = new URL(route.request().url());
    const offset = Number(url.searchParams.get("offset") || 0);
    offsets.push(offset);
    const data = offset === 0
      ? [{ node: { id: 101, title: "Anime página uno" }, list_status: { status: "completed" } }]
      : [{ node: { id: 202, title: "Anime página dos" }, list_status: { status: "watching" } }];
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data, paging: offset === 0 ? { next: "https://example.test/next" } : {} })
    });
  });

  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Paginación MAL QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión paginación QA");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("Lista completa");
  await page.locator(".form-panel select").selectOption({ label: "Paginación MAL QA" });
  await expect(page.locator(".anime-option").filter({ hasText: "Anime página uno" })).toBeVisible();
  await expect(page.locator(".anime-option").filter({ hasText: "Anime página dos" })).toBeVisible();
  expect(offsets).toContain(0);
  expect(offsets).toContain(1);
});


test("section select controls expose accessible names for assistive technology", async ({ page }) => {
  await page.goto("./");
  for (const section of ["Challenges", "Stats", "Settings"]) {
    await page.locator("button.nav").filter({ hasText: section }).click();
    const unnamed = await page.locator("select").evaluateAll(elements =>
      elements.filter(element =>
        !element.getAttribute("aria-label") &&
        !element.getAttribute("aria-labelledby") &&
        !(element.labels && element.labels.length)
      ).map(element => element.outerHTML)
    );
    expect(unnamed, "unnamed selects in " + section).toEqual([]);
  }

  await page.getByRole("button", { name: "Abrir acceso rápido" }).click();
  await expect(page.getByRole("combobox", { name: "Perfil activo del acceso rápido" })).toBeVisible();
});


test("quick commands execute copy-text, backup and navigation actions without MAL writes", async ({ page }) => {
  const malMutations = [];
  page.on("request", request => {
    if (request.url().startsWith(malOrigin + "/api/") &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
      malMutations.push(request.method());
    }
  });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("./");
  await page.locator("button.nav").filter({ hasText: "Settings" }).click();
  const panel = page.locator(".panel").filter({ hasText: "Comandos personalizados" });

  await panel.getByRole("button", { name: "＋ Nuevo comando" }).click();
  await panel.getByPlaceholder("Ej. Abrir misiones").fill("Copiar texto QA");
  await panel.locator('select[aria-label="Acción del comando"]').selectOption("copy-text");
  await panel.getByPlaceholder("Escribí el texto que querés copiar al ejecutar el comando").fill("AWC 2027 clipboard QA");
  await panel.locator('select[aria-label="Disponibilidad del comando"]').selectOption("global");
  await panel.getByRole("button", { name: "Guardar comando" }).click();

  await panel.getByRole("button", { name: "＋ Nuevo comando" }).click();
  await panel.getByPlaceholder("Ej. Abrir misiones").fill("Abrir respaldos QA");
  await panel.locator('select[aria-label="Acción del comando"]').selectOption("backup");
  await panel.locator('select[aria-label="Disponibilidad del comando"]').selectOption("global");
  await panel.getByRole("button", { name: "Guardar comando" }).click();

  await panel.getByRole("button", { name: "＋ Nuevo comando" }).click();
  await panel.getByPlaceholder("Ej. Abrir misiones").fill("Abrir estadísticas QA");
  await panel.locator('select[aria-label="Acción del comando"]').selectOption("navigate");
  await panel.locator('select[aria-label="Destino del comando"]').selectOption("Stats");
  await panel.locator('select[aria-label="Disponibilidad del comando"]').selectOption("global");
  await panel.getByRole("button", { name: "Guardar comando" }).click();

  await page.getByRole("button", { name: "Abrir acceso rápido" }).click();
  await page.locator(".quick-menu").getByRole("button", { name: "Copiar texto QA" }).click();
  await expect(page.locator(".notice")).toContainText("Texto copiado al portapapeles");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("AWC 2027 clipboard QA");

  await page.getByRole("button", { name: "Abrir acceso rápido" }).click();
  await page.locator(".quick-menu").getByRole("button", { name: "Abrir respaldos QA" }).click();
  await expect(page.getByRole("heading", { name: "Respaldo de tu espacio AWC" })).toBeVisible();

  await page.getByRole("button", { name: "Abrir acceso rápido" }).click();
  await page.locator(".quick-menu").getByRole("button", { name: "Abrir estadísticas QA" }).click();
  await expect(page.getByRole("heading", { name: "Estadísticas", exact: true })).toBeVisible();
  expect(malMutations).toEqual([]);
});


test("cloud sync UI uploads only encrypted workspace data", async ({ page }) => {
  const malMutations = [];
  let uploadBody = null;
  page.on("request", request => {
    if (request.url().startsWith(malOrigin + "/api/") &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
      malMutations.push(request.method());
    }
  });
  await page.route(cloudOrigin + "/api/workspace**", route => {
    if (route.request().method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ version: 0, record: null })
      });
    }
    if (route.request().method() === "PUT") {
      uploadBody = route.request().postDataJSON();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ version: 1, updatedAt: uploadBody.updatedAt })
      });
    }
    return route.fulfill({ status: 405, body: "Method not allowed" });
  });

  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Cifrado QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Título privado QA");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("Contenido que no debe viajar en claro");
  await page.locator(".form-panel select").selectOption({ label: "Cifrado QA" });
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  await page.locator("button.nav").filter({ hasText: "Settings" }).click();
  await page.getByRole("button", { name: "Generar código nuevo" }).click();
  await expect(page.locator(".cloud-status")).toContainText("Sincronizado · versión 1");

  expect(uploadBody).not.toBeNull();
  expect(uploadBody.baseVersion).toBe(0);
  expect(uploadBody.authKey).toMatch(/^[a-f0-9]{64}$/);
  expect(uploadBody.iv).toBeTruthy();
  expect(uploadBody.ciphertext).toBeTruthy();
  expect(JSON.stringify(uploadBody)).not.toContain("Título privado QA");
  expect(JSON.stringify(uploadBody)).not.toContain("Contenido que no debe viajar en claro");
  expect(malMutations).toEqual([]);
});


test("cloud sync surfaces local/remote conflicts and requires a choice before upload", async ({ page }) => {
  const secret="d".repeat(64);
  const remoteRecord=await encryptWorkspace({categories:[],missions:[],externalEntries:[],cachedEntries:[]},secret);
  let uploadBody = null;
  await page.route(cloudOrigin + "/api/workspace**", route => {
    if (route.request().method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          version: 1,
          record: {
            version: 1,
            updatedAt: "2026-12-01T00:00:00.000Z",
            iv: remoteRecord.iv,
            ciphertext: remoteRecord.ciphertext
          }
        })
      });
    }
    if (route.request().method() === "PUT") {
      uploadBody = route.request().postDataJSON();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ version: 2, updatedAt: uploadBody.updatedAt })
      });
    }
    return route.fulfill({ status: 405, body: "Method not allowed" });
  });

  await page.goto("./");
  await openChallenges(page);
  await page.getByRole("button", { name: /Categoría/ }).click();
  await page.getByPlaceholder("Nombre de la categoría").fill("Conflicto local QA");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByPlaceholder("Ej. Ver un anime de...").fill("Misión local en conflicto");
  await page.getByPlaceholder("Requisitos o notas de la misión").fill("No sobrescribir sin elección");
  await page.locator(".form-panel select").selectOption({ label: "Conflicto local QA" });
  await page.getByRole("button", { name: "Guardar misión", exact: true }).click();

  await page.locator("button.nav").filter({ hasText: "Settings" }).click();
  await page.getByPlaceholder("ID.secreto · pegá tu código en otro dispositivo").fill("a".repeat(32)+"."+secret);
  await page.getByRole("button", { name: "Guardar código" }).click();
  await expect(page.locator(".cloud-conflict")).toContainText("Hay dos versiones diferentes");
  await expect(page.getByRole("button", { name: "Usar versión de la nube" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Conservar este dispositivo" })).toBeVisible();

  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Conservar este dispositivo" }).click();
  await expect(page.locator(".cloud-status")).toContainText("Sincronizado · versión 2");
  expect(uploadBody.baseVersion).toBe(1);
  expect(uploadBody.auth).toMatch(/^[a-f0-9]{64}$/);
  expect(uploadBody.authKey).toBeUndefined();
});


test("cloud sync restores and decrypts a newer remote workspace on a clean device", async ({ page }) => {
  const secret = "c".repeat(64);
  const id = "d".repeat(32);
  const payload = {
    categories: [{ id: "remote-category", name: "Categoría recuperada", kind: "custom", order: 0 }],
    missions: [{
      id: "remote-mission",
      categoryId: "remote-category",
      title: "Misión recuperada desde la nube",
      description: "Restauración cifrada",
      requirements: [],
      assignedAnimeIds: [],
      status: "unassigned",
      validationResults: [],
      assignmentHistory: []
    }],
    externalEntries: [],
    cachedEntries: [],
    ruleTemplates: [],
    activityLog: [],
    dateOverrides: {},
    profiles: [{ id: "general", name: "General" }],
    activeProfileId: "general",
    commands: []
  };
  const encrypted = await encryptWorkspace(payload, secret);
  const methods = [];
  await page.route(cloudOrigin + "/api/workspace**", route => {
    methods.push(route.request().method());
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        version: 2,
        record: { version: 2, ...encrypted }
      })
    });
  });

  await page.goto("./");
  await page.locator("button.nav").filter({ hasText: "Settings" }).click();
  await page.getByPlaceholder("ID.secreto · pegá tu código en otro dispositivo").fill(id + "." + secret);
  await page.getByRole("button", { name: "Guardar código" }).click();
  await expect(page.locator(".cloud-status")).toContainText("Espacio restaurado desde la nube · versión 2");
  await openChallenges(page);
  await expect(page.getByText("Misión recuperada desde la nube")).toBeVisible();
  expect(methods).toEqual(["GET"]);
});

test("Feed image attaches to a draft and displays behind the public spoiler control", async ({page})=>{
  const id="a".repeat(32);
  const syncCode=id+"."+"b".repeat(64);
  const base64="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9yoAAAAASUVORK5CYII=";
  const bytes=Buffer.from(base64,"base64");
  const media={kind:"cloudinary",mediaId:"feed/"+id+"/1d291448-1362-49ca-87b5-62442da632cf",format:"png"};
  const second={...media,mediaId:media.mediaId.replace("1d291448","2d291448")};
  const files=["one.png","two.png"].map(name=>({name,mimeType:"image/png",buffer:bytes}));
  let uploads=0;
  await page.addInitScript(({workspaceKey,syncCode})=>{
    if(!localStorage.getItem(workspaceKey))localStorage.setItem(workspaceKey,JSON.stringify({syncCode}));
  },{workspaceKey,syncCode});
  await page.route(cloudOrigin+"/api/workspace**",route=>route.fulfill({json:{version:0,record:null}}));
  let publicRequests=0;
  await page.route(cloudOrigin+"/api/media?**",async route=>{
    const request=route.request();
    if(request.method()==="GET"){
      const query=new URL(request.url()).searchParams;
      expect(query.get("slug")).toBe("test-feed");
      expect([media.mediaId,second.mediaId]).toContain(query.get("media"));
      publicRequests++;
      return route.fulfill({contentType:"image/png",body:bytes});
    }
    const payload=request.postDataJSON();
    expect(payload.auth).toMatch(/^[a-f0-9]{64}$/);
    if(payload.action==="upload"){
      expect(payload.nonce).toMatch(/^[a-f0-9]{32}$/);
      expect(payload.data).toBe(base64);
      return route.fulfill({status:201,json:[media,second][uploads++]});
    }
    expect(payload.action).toBe("read");
    expect([media,second]).toContainEqual(payload.data);
    return route.fulfill({contentType:"image/png",body:bytes});
  });
  await page.goto("./");
  await page.getByRole("button",{name:/Anime Feed/}).click();
  await page.getByRole("button",{name:"Multimedia"}).click();
  await page.getByLabel("Subir imágenes").setInputFiles(files);
  const preview=page.getByRole("img",{name:"Vista previa del adjunto"});
  await expect(preview).toHaveCount(2);
  await expect.poll(()=>preview.first().evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole("button",{name:/Etiquetas/}).click();
  await page.getByLabel("Nueva etiqueta").fill("Cloudinary");
  await page.getByRole("button",{name:"Guardar borrador"}).click();
  await expect(page.getByText("Borradores (1)")).toBeVisible();
  const draft=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).feedPosts[0],workspaceKey);
  expect(draft).toMatchObject({draft:true,visibility:"private",media,cloudGallery:[second],tags:["Cloudinary"]});

  const gallery=["https://images.example/one.png","https://images.example/two.png"];
  await page.route("https://images.example/**",route=>route.fulfill({contentType:"image/png",body:bytes}));
  await page.route(cloudOrigin+"/api/publication?slug=test-feed",route=>route.fulfill({json:{
    publication:{challenges:[],feedPosts:[draft,{...draft,id:"published",draft:false,visibility:"public",spoiler:true},{...draft,id:"gallery",draft:false,visibility:"public",media:undefined,cloudGallery:undefined,gallery}]}
  }}));
  await page.goto("./share/test-feed");
  await expect(page.getByText("Mostrar spoiler")).toBeVisible();
  await expect(page.locator(".feed-post")).toHaveCount(2);
  await expect(page.getByRole("button",{name:"#Cloudinary"}).first()).toBeVisible();
  await expect(page.getByRole("link",{name:"Abrir imagen 2"})).toHaveAttribute("href",gallery[1]);
  expect(publicRequests).toBe(0);
  await page.getByText("Mostrar spoiler").click();
  const image=page.getByRole("img",{name:"Imagen adjunta",exact:true});
  await expect(image).toHaveCount(2);
  await expect.poll(()=>image.last().evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
  expect(publicRequests).toBe(2);
});

test("90s candidates persist and count as assignments only when selected", async ({page})=>{
  const now="2026-01-01T00:00:00Z";
  await page.addInitScript(({workspaceKey,now})=>{
    if(!localStorage.getItem(workspaceKey))localStorage.setItem(workspaceKey,JSON.stringify({
      challenges:[{id:"90s-decade",name:"90's Decade",kind:"permanent",status:"active"}],
      criteriaPacks:[{id:"test-90s",challengeId:"90s-decade",title:"Test 90s",originalText:"TV",createdAt:now,updatedAt:now,
        criteria:[{id:"test-tv",order:0,title:"TV de prueba",sourceText:"TV",group:"TV",difficulty:["medium"],
          validationMode:"manual",automaticRule:null,status:"not_started",assignedAnimeIds:[],notes:"",evidenceIds:[]},
          {id:"test-ova",order:1,title:"OVA de prueba",sourceText:"OVA",group:"OVA",difficulty:["medium"],
           validationMode:"manual",automaticRule:null,status:"completed",assignedAnimeIds:[789],notes:"Progreso anterior",evidenceIds:[]}]}]
    }));
  },{workspaceKey,now});
  await page.route(malOrigin+"/api/anime/**",route=>route.fulfill({status:404,json:{}}));
  const open90s=async()=>{
    await page.locator("button.nav").filter({hasText:"Challenges"}).click();
    await page.locator(".challenge-row").filter({hasText:"90's Decade"}).locator(".command-actions button").first().click();

  };
  await page.goto("./");
  await open90s();
  await page.getByRole("button",{name:/Medium 25/}).click();
  const medium=page.locator(".criteria-saved-item").filter({hasText:"Test 90s"});
  const first=medium.locator(".criteria-saved-row").first();
  const second=medium.locator(".criteria-saved-row").last();
  await first.getByText("Candidatos (0)").click();
  const input=page.getByRole("spinbutton",{name:"ID MAL del candidato para TV de prueba"});
  const summary=await first.getByText("Candidatos (0)").boundingBox();
  const field=await input.boundingBox();
  expect(summary).not.toBeNull();
  expect(field).not.toBeNull();
  expect(Math.abs(field!.x-summary!.x)).toBeLessThan(2);
  expect(field!.y).toBeGreaterThan(summary!.y+summary!.height);
  for(const id of ["123","456"]){
    await input.fill(id);
    await page.getByRole("button",{name:"Guardar candidato",exact:true}).click();
  }
  await expect(first.getByLabel(/IDs MAL asignados/)).toHaveValue("");
  await expect(second.getByLabel(/IDs MAL asignados/)).toHaveValue("789");
  await expect(second.getByLabel(/Estado de consigna/)).toHaveValue("completed");
  await page.reload();
  await open90s();
  await expect(medium).toBeVisible();
  await expect(second.getByLabel(/IDs MAL asignados/)).toHaveValue("789");
  await first.getByText("Candidatos (2)").click();
  await page.getByRole("button",{name:"Asignar MAL #456"}).click();
  await expect(first.getByLabel(/IDs MAL asignados/)).toHaveValue("456");
  await expect(page.getByText("Candidatos (1)")).toBeVisible();
  await page.getByRole("button",{name:"Quitar candidato MAL #123"}).click();
  await expect(first.getByText("Candidatos (0)")).toBeVisible();
});

test("backup preview protects historical challenges and restores them from the local history", async ({page})=>{
  const current={id:"awc-2025",name:"AWC 2025",kind:"annual",status:"completed",year:2025};
  const incoming={id:"awc-2026",name:"AWC 2026",kind:"annual",status:"completed",year:2026};
  const feedPost={id:"keep-post",createdAt:"2026-01-01T00:00:00.000Z",text:"Conservar este post",visibility:"public",spoiler:false};
  await page.addInitScript(({workspaceKey,current,feedPost})=>{
    if(!localStorage.getItem(workspaceKey))localStorage.setItem(workspaceKey,JSON.stringify({
      challenges:[current],feedPosts:[feedPost]
    }));
  },{workspaceKey,current,feedPost});
  await page.goto("./");
  async function openImport() {
    await page.locator("button.nav").filter({hasText:"Import"}).click();
  }
  const importFile=()=>page.locator(".import-file input[type=file]").setInputFiles({
    name:"anterior.json",mimeType:"application/json",
    buffer:Buffer.from(JSON.stringify({format:"awc2027-backup",version:1,challenges:[incoming],categories:[],missions:[],externalEntries:[]}))
  });
  const stored=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),workspaceKey);
  await openImport();
  await importFile();
  await expect(page.getByRole("heading",{name:"Vista previa del respaldo"})).toBeVisible();
  await expect(page.getByRole("row",{name:/Publicaciones y borradores/})).toHaveText(/Publicaciones y borradores001/);
  expect((await stored()).feedPosts).toEqual([feedPost]);
  await page.getByRole("button",{name:"Agregar desde el respaldo"}).click();
  await expect(page.getByRole("heading",{name:"Vista previa del respaldo"})).toBeHidden();
  expect((await stored()).challenges.map(item=>item.id)).toEqual(expect.arrayContaining([current.id,incoming.id]));
  expect((await stored()).feedPosts).toEqual([feedPost]);

  await importFile();
  page.once("dialog",dialog=>dialog.accept());
  await page.getByRole("button",{name:"Reemplazar todo",exact:true}).click();
  await expect(page.getByText("Antes de reemplazar el espacio", {exact:true})).toBeVisible();
  expect((await stored()).feedPosts).toEqual([]);
  await page.reload();
  await openImport();
  const checkpoint=page.getByText("Antes de reemplazar el espacio",{exact:true});
  await expect(checkpoint).toBeVisible();
  const review=checkpoint.locator("xpath=ancestor::div[contains(@class,'detail')]").getByRole("button",{name:"Revisar copia"});
  await review.click();
  await page.getByLabel("Qué agregar").selectOption("post/"+feedPost.id);
  await expect(page.getByRole("button",{name:"Reemplazar todo",exact:true})).toBeDisabled();
  await page.getByRole("button",{name:"Agregar desde el respaldo"}).click();
  await expect(page.getByRole("heading",{name:"Vista previa del respaldo"})).toBeHidden();
  expect((await stored()).feedPosts).toEqual([feedPost]);
  expect((await stored()).challenges.map(item=>item.id)).not.toContain(current.id);
  await review.click();
  await page.getByLabel("Qué agregar").selectOption("challenge/"+current.id);
  await page.getByRole("button",{name:"Agregar desde el respaldo"}).click();
  await expect(page.getByRole("heading",{name:"Vista previa del respaldo"})).toBeHidden();
  expect((await stored()).feedPosts).toEqual([feedPost]);
  expect((await stored()).challenges.map(item=>item.id)).toEqual(expect.arrayContaining([current.id,incoming.id]));
});

test("challenge order persists and is sent in the public snapshot", async ({page})=>{
  const challenges=[
    {id:"awc-2027",name:"AWC 2027",kind:"annual",status:"active",year:2027},
    {id:"90s-decade",name:"90's Decade",kind:"permanent",status:"active"},
    {id:"awc-2025",name:"AWC 2025",kind:"annual",status:"completed",year:2025}
  ];
  await page.addInitScript(({workspaceKey,challenges})=>{
    if(!localStorage.getItem(workspaceKey))localStorage.setItem(workspaceKey,JSON.stringify({
      challenges,syncCode:"a".repeat(32)+"."+"b".repeat(64)
    }));
  },{workspaceKey,challenges});
  await page.route(cloudOrigin+"/api/workspace**",route=>route.fulfill({json:{version:0,record:null}}));
  let published;
  await page.route(cloudOrigin+"/api/publication**",async route=>{
    published=route.request().postDataJSON().publication;
    await route.fulfill({json:{ok:true}});
  });
  async function openOrder() {
    await page.locator("button.nav").filter({hasText:"Challenges"}).click();
    await page.getByText("Orden de los challenges",{exact:true}).click();
  }
  await page.goto("./");
  await openOrder();
  await page.getByRole("button",{name:"Subir AWC 2025"}).click();
  await page.getByRole("button",{name:"Subir AWC 2025"}).click();
  await expect(page.getByRole("button",{name:"Subir AWC 2025"})).toBeDisabled();
  await page.reload();
  await openOrder();
  const ordered=page.getByRole("list",{name:"Orden de los challenges"});
  await expect(ordered.getByRole("listitem").first()).toContainText("AWC 2025");
  await page.locator("button.nav").filter({hasText:"Settings"}).click();
  await page.getByRole("button",{name:"Publicar / actualizar"}).click();
  await expect(page.getByText(/Publicado correctamente/)).toBeVisible();
  expect(published.challenges.map(challenge=>challenge.id)).toEqual(["awc-2025","awc-2027","90s-decade"]);
});
