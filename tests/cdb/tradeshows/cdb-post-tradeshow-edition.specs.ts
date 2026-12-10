import { randomUUID } from "node:crypto";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph";
const YEAR = 2026;
const NOTES = "TEst";
test.use({ trace: "off", video: "off" });

// Capture the UI request and read its body before any later navigation.
async function submitPost(page: Page, info: TestInfo, path: string, action: () => Promise<void>) {
  const pending = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.origin === APP_URL && url.pathname === path && response.request().method() === "POST";
  }).then(async response => ({ response, bytes: await response.body() }));
  const [, { response, bytes }] = await Promise.all([action(), pending]);
  const request = response.request();
  const contentType = response.headers()["content-type"] ?? "";
  const payload = request.postDataJSON();
  const body = /application\/json/i.test(contentType) && bytes.length ? JSON.parse(bytes.toString()) : null;
  const evidence = {
    method: request.method(), endpoint: path, payload, status: response.status(),
    requestContentType: request.headers()["content-type"], responseContentType: contentType, body,
  };
  // These endpoints contain only this test's generated tradeshow and edition data.
  console.info("[Edition POST]", JSON.stringify(evidence));
  await info.attach(path.endsWith("editions") ? "edition-post" : "tradeshow-post", {
    body: JSON.stringify(evidence, null, 2), contentType: "application/json",
  });
  expect(response.status(), "Creation must match the previously observed HTTP 201 baseline").toBe(201);
  expect(request.headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
  expect(contentType).toMatch(/^application\/json(?:;|$)/i);
  expect(body).toBeTruthy();
  expect(["number", "string"]).toContain(typeof body.id);
  expect(String(body.id).trim()).not.toBe("");
  return { payload, body };
}

test.describe("Tradeshow edition button and POST creation", () => {
  test("create a unique QA tradeshow and its 2026 edition", async ({ page }, testInfo) => {
    const name = `QA Tradeshow ${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomUUID().slice(0, 8)}`;
    const directory = page.getByRole("region", { name: "Tradeshow directory", exact: true });
    const card = directory.getByRole("article", { name: "Tradeshow " + name, exact: true });
    let tradeshowId: string;
    let editionId: string;

    // Procedure 1: Authenticate with environment credentials and open Tradeshows.
    await test.step("1. Sign in and open Tradeshows", async () => {
      const username = process.env.QACDB_USERNAME;
      const password = process.env.QACDB_PASSWORD;
      if (!username || !password) throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in .env.");
      await page.goto(APP_URL + "/login", { waitUntil: "load" });
      await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
      await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
      await page.getByRole("button", { name: "Log in", exact: true }).click();
      await expect(page).toHaveURL(APP_URL + "/dashboard");
      await page.getByRole("navigation", { name: "Main navigation", exact: true })
        .getByRole("link", { name: "Tradeshows", exact: true }).click();
      await expect(page).toHaveURL(APP_URL + "/tradeshows");
      await expect(page.getByText("Loading your tradeshows…", { exact: true })).toBeHidden();
      // Search isolates the generated name even when the directory is paginated.
      await directory.getByRole("textbox", { name: "Search tradeshows", exact: true }).fill(name);
      await expect(card).toHaveCount(0);
    });

    // Procedure 2: Create exactly one tradeshow with the authorized unique QA name.
    await test.step("2. Create the unique QA tradeshow", async () => {
      await page.getByRole("button", { name: "New tradeshow", exact: true }).click();
      const form = page.getByRole("dialog", { name: "New tradeshow", exact: true });
      const input = form.getByRole("textbox", { name: "Tradeshow name" });
      await input.fill(name);
      await expect(input).toHaveValue(name);
      const { payload, body } = await submitPost(page, testInfo, "/api/tradeshows",
        () => form.getByRole("button", { name: "Add tradeshow", exact: true }).click());
      expect(payload).toEqual({ name });
      expect(body.name).toBe(name);
      tradeshowId = String(body.id);
      await expect(form).toBeHidden();
      await expect(card).toHaveCount(1);
      await expect(card.getByRole("heading", { name, exact: true })).toBeVisible();
    });

    // Procedure 3: Verify Editions opens the correct record and Add edition opens its form.
    await test.step("3. Open Editions and Add edition", async () => {
      await card.getByRole("button", { name: "View editions for " + name, exact: true }).click();
      const editions = page.getByRole("dialog", { name: "Tradeshow editions", exact: true });
      await expect(editions).toBeVisible();
      await expect(editions.getByText(name, { exact: true })).toBeVisible();
      await expect(editions.getByRole("article", { name: "2026 edition", exact: true })).toHaveCount(0);
      await editions.getByRole("button", { name: "Add edition", exact: true }).click();
      const form = page.getByRole("dialog", { name: "Add edition", exact: true });
      await expect(form).toBeVisible();
      const year = form.getByRole("spinbutton", { name: "Edition year", exact: true });
      await expect(year).toHaveAttribute("required", "");
      await year.fill(String(YEAR));
      await form.getByRole("textbox", { name: "Location (optional)", exact: true }).click();
      await form.getByRole("textbox", { name: "Notes (optional)", exact: true }).fill(NOTES);
      await expect(year).toHaveValue(String(YEAR));
      await expect(form.getByRole("textbox", { name: "Notes (optional)", exact: true })).toHaveValue(NOTES);
      for (const label of ["Location (optional)", "Start date (optional)", "End date (optional)"]) {
        await expect(form.getByRole("textbox", { name: label, exact: true })).toHaveValue("");
      }
    });

    // Procedure 4: Submit once and compare the actual POST payload and returned edition.
    await test.step("4. Submit and validate the edition POST", async () => {
      const form = page.getByRole("dialog", { name: "Add edition", exact: true });
      const { payload, body } = await submitPost(page, testInfo, `/api/tradeshows/${tradeshowId}/editions`,
        () => form.getByRole("button", { name: "Add edition", exact: true }).click());
      expect(payload).toEqual({ year: YEAR, location: null, start_date: null, end_date: null, notes: NOTES });
      expect(body).toMatchObject({
        tradeshow_id: tradeshowId, year: YEAR, location: null,
        start_date: null, end_date: null, notes: NOTES, attendees: 0,
      });
      editionId = String(body.id);
      await expect(form).toBeHidden();
    });

    // Procedure 5: Verify saved details, close, and reopen Editions through its button.
    await test.step("5. Verify the saved 2026 edition in the UI", async () => {
      const editions = page.getByRole("dialog", { name: "Tradeshow editions", exact: true });
      const edition = editions.getByRole("article", { name: "2026 edition", exact: true });
      await expect(edition).toHaveCount(1);
      await expect(edition.getByRole("heading", { name: "2026", exact: true })).toBeVisible();
      await expect(edition.getByText(NOTES, { exact: true })).toBeVisible();
      await expect(edition.getByText("Dates not set", { exact: true })).toBeVisible();
      await expect(edition.getByRole("button", { name: "View attendees for 2026 edition", exact: true })).toBeEnabled();
      await editions.getByRole("button", { name: "Close dialog", exact: true }).click();
      await expect(editions).toBeHidden();
      await expect(card.getByRole("button", { name: "View 2026 attendees for " + name, exact: true })).toBeVisible();
      await card.getByRole("button", { name: "View editions for " + name, exact: true }).click();
      await expect(edition).toBeVisible();
      await expect(edition.getByText(NOTES, { exact: true })).toBeVisible();
      const result = { name, tradeshowId, editionId, year: YEAR, payloadValidation: "PASS", responseValidation: "PASS", uiConsistency: "PASS", cleanupPerformed: false };
      console.info("[Edition result]", JSON.stringify(result));
      await testInfo.attach("edition-result", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
    });
  });

  test.afterEach(async ({ page }, info) => {
    if (info.status === info.expectedStatus || page.isClosed()) return;
    await info.attach("failure-screenshot", {
      body: await page.screenshot({ fullPage: true, mask: [page.locator("input"), page.locator("article")] }),
      contentType: "image/png",
    }).catch(() => console.info("Failure screenshot unavailable."));
  });
});
