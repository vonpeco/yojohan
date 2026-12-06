import { expect, test } from "@playwright/test";

test("Stats switches years, separates recorded data from estimates, and only reads MAL", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const malRequests: string[] = [];
  await page.route("https://mal-awc2027-staging.madcapsoru.workers.dev/api/**", route => {
    malRequests.push(route.request().method());
    return route.fulfill({ json: { data: [
      {
        node: { id: 1, title: "Title A", start_date: "1998-01-01", average_episode_duration: 1440, studios: [{ name: "Studio A" }], genres: [{ name: "Sci-Fi" }] },
        list_status: { status: "completed", start_date: "2024-12-30", finish_date: "2025-01-03", score: 9, num_episodes_watched: 3 }
      },
      {
        node: { id: 2, title: "Title B" },
        list_status: { status: "completed", finish_date: "2025-01-05", score: 0, num_episodes_watched: 2 }
      },
      {
        node: { id: 3, title: "Title C" },
        list_status: { status: "completed", finish_date: "2026-02-05", num_episodes_watched: 1 }
      },
      { node: { id: 4, title: "Title D" }, list_status: { status: "completed", num_episodes_watched: 12 } }
    ], paging: {} } });
  });
  await page.addInitScript(() => {
    const now = "2026-01-01T00:00:00Z";
    const challenges = [
      { id: "awc-2025", name: "AWC histórico", kind: "annual", year: 2025, status: "completed", createdAt: now, updatedAt: now },
      { id: "nineties", name: "90’s Decade", kind: "permanent", status: "active", createdAt: now, updatedAt: now }
    ];
    const criterion = {
      id: "criterion", title: "Anime de los 90", sourceText: "Anime de los 90", group: "",
      difficulty: ["easy"], validationMode: "manual", status: "completed", assignedAnimeIds: [], evidenceIds: []
    };
    const criteriaPacks = [{
      id: "90s-easy", challengeId: "nineties", title: "90's Decade — Easy", source: "official_90s_catalog",
      originalText: criterion.title, criteria: [criterion, { ...criterion, id: "retired", retired: true }], createdAt: now, updatedAt: now
    }];
    localStorage.setItem("awc2027-vonpeco-workspace-v1", JSON.stringify({ challenges, criteriaPacks }));
  });
  await page.goto("./");
  await expect(page.getByText("MAL · SOLO LECTURA")).toBeVisible();
  await page.getByRole("button",{name:"More",exact:true}).click();
  await page.getByRole("dialog",{name:"More sections"}).getByRole("button",{name:"Stats",exact:true}).click();

  const year = page.getByRole("combobox", { name: "Año", exact: true });
  await year.selectOption("2025");
  const january = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "enero" }) });
  await expect(january.getByRole("cell")).toHaveText(["0", "2", "9,0", "5", "1 h 12 min (parcial)"]);
  await expect(page.getByText("Studio A", { exact: true })).toBeVisible();
  await expect(page.getByText("Sci-Fi", { exact: true })).toBeVisible();
  await expect(page.getByText("1990–1999", { exact: true })).toBeVisible();
  await expect(page.getByText(/Completados sin año de finalización/)).toContainText("(1)");
  const challenges = page.getByRole("region", { name: "Progreso de challenges" });
  await expect(challenges.getByRole("heading", { name: "AWC histórico" })).toBeVisible();
  await expect(challenges.getByText("1/15", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await year.selectOption("2024");
  const december = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "diciembre" }) });
  await expect(december.getByRole("cell")).toHaveText(["1", "0", "—", "0", "—"]);
  await expect(page.getByText("Studio A", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Desafíos anuales de 2024" })).toBeVisible();
  await expect(challenges.getByRole("heading", { name: "AWC histórico" })).toHaveCount(0);
  await expect(challenges.getByText("1/15", { exact: true })).toBeVisible();
  expect(malRequests).toEqual(["GET"]);
});
