import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page, type Request, type TestInfo } from "@playwright/test";

const APP = "https://cdb.dev.ckt.ph";
const TRADE_ID = "8";
const EDITION_ID = "11";
const TRADE_PATH = `/api/tradeshows/${TRADE_ID}`;
const EDITION_PATH = `${TRADE_PATH}/editions/${EDITION_ID}`;
type Data = Record<string, unknown>;
const isRecord = (value: unknown): value is Data => !!value && typeof value === "object" && !Array.isArray(value);
const labels = { year: "Edition year", location: "Location (optional)", start_date: "Start date (optional)", end_date: "End date (optional)", notes: "Notes (optional)" };
test.use({ trace: "off", video: "off", screenshot: "off" });

function field(dialog: Locator, key: keyof typeof labels) {
  return dialog.getByRole(key === "year" ? "spinbutton" : "textbox", { name: labels[key], exact: true });
}
async function readEdition(dialog: Locator): Promise<Data> {
  const result: Data = {};
  for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
    const input = field(dialog, key);
    await expect(input).toBeVisible();
    await expect(input).toBeEnabled();
    const value = await input.inputValue();
    result[key] = key === "year" ? Number(value) : value || null;
  }
  return result;
}
async function compareEdition(dialog: Locator, values: Data) {
  for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
    await expect(field(dialog, key)).toHaveValue(values[key] == null ? "" : String(values[key]));
  }
}

// Capture only the actual UI update; do not issue another API request.
async function save(page: Page, info: TestInfo, dialog: Locator, path: string, original: Data, expected: Data, preserved: Data) {
  const pending = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.origin === APP && url.pathname === path && ["PUT", "PATCH"].includes(response.request().method());
  }).then(async response => ({ response, bytes: await response.body() }));
  const [, { response, bytes }] = await Promise.all([
    dialog.getByRole("button", { name: "Save changes", exact: true }).click(), pending,
  ]);
  const request = response.request();
  const contentType = response.headers()["content-type"] ?? "";
  const payload: unknown = request.postDataJSON();
  const body: unknown = bytes.length && /application\/json/i.test(contentType) ? JSON.parse(bytes.toString("utf8")) : null;
  const evidence = { method: request.method(), endpoint: path, original, expected, payload, status: response.status(), requestContentType: request.headers()["content-type"], responseContentType: contentType, body };
  // Only the QA record fields and selected content-type headers are included.
  console.info("[Tradeshow PUT]", JSON.stringify(evidence));
  await info.attach(`update-${path.endsWith(EDITION_ID) ? "edition" : "tradeshow"}`, { body: JSON.stringify(evidence, null, 2), contentType: "application/json" });
  expect(request.method(), "Method must match the MCP baseline").toBe("PUT");
  expect(response.status(), "Status must match the MCP baseline").toBe(200);
  expect(request.headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
  expect(contentType).toMatch(/^application\/json(?:;|$)/i);
  expect(payload, "Payload must match all values submitted in the form").toEqual(expected);
  expect(isRecord(body), "The observed update contract returns a JSON record").toBe(true);
  if (!isRecord(body)) throw new Error("Update response record is missing.");
  expect(body).toMatchObject({ ...expected, ...preserved });
  for (const [key, value] of Object.entries({ ...expected, ...preserved })) expect(typeof body[key], `Response type for ${key}`).toBe(typeof value);
  await expect(dialog).toBeHidden();
  const comparison = Object.entries({ ...expected, ...preserved }).map(([key, value]) => ({ field: key, original: original[key] ?? preserved[key] ?? null, expected: value, actual: body[key], status: "PASS" }));
  await info.attach("before-and-after", { body: JSON.stringify(comparison, null, 2), contentType: "application/json" });
  console.info("[Tradeshow PUT validation]", JSON.stringify({ endpoint: path, payload: "PASS", response: "PASS", preservedFields: "PASS" }));
  return body;
}

async function blockedRequired(dialog: Locator, input: Locator) {
  await input.fill("");
  await expect(input).toHaveAttribute("required", "");
  await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(dialog).toBeVisible();
  const validation = await input.evaluate((element: HTMLInputElement) => ({ missing: element.validity.valueMissing, message: element.validationMessage }));
  expect(validation.missing).toBe(true);
  expect(validation.message.length).toBeGreaterThan(0);
}

test.describe("Tradeshow and edition PUT edits", () => {
  test("validate both Edit dialogs, required fields, saves, cancellation, and persistence", async ({ page }, info) => {
    test.setTimeout(120_000);
    const suffix = `${new Date().toISOString().replace(/[-:.]/g, "")}-${randomUUID().slice(0, 8)}`;
    const updatedName = `QA Tradeshow Edited ${suffix}`;
    let currentName = "";
    let originalTrade: Data = {};
    let originalEdition: Data = {};
    let currentEdition: Data = {};
    let tradeBaseline: Data = {};
    let editionBaseline: Data = {};
    let editionsMetadata: Data[] = [];
    const results: { procedure: string; status: string }[] = [];
    const updates: string[] = [];
    const observe = (request: Request) => {
      const url = new URL(request.url());
      if (url.origin === APP && ["PUT", "PATCH"].includes(request.method()) && url.pathname.startsWith("/api/tradeshows")) updates.push(url.pathname);
    };
    page.on("request", observe);
    const search = page.getByRole("textbox", { name: "Search tradeshows", exact: true });
    const card = () => page.getByRole("article", { name: "Tradeshow " + currentName, exact: true });
    const openTrade = async () => {
      await card().getByRole("button", { name: "Edit " + currentName, exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Edit tradeshow", exact: true });
      await expect(dialog.getByRole("textbox", { name: "Tradeshow name", exact: true })).toHaveValue(currentName);
      return dialog;
    };
    const openEditions = async () => {
      const pending = page.waitForResponse(r => r.request().method() === "GET" && new URL(r.url()).pathname === `${TRADE_PATH}/editions`).then(r => r.json());
      await card().getByRole("button", { name: "View editions for " + currentName, exact: true }).click();
      const data: unknown = await pending;
      if (!Array.isArray(data) || !data.every(isRecord)) throw new Error("Cannot identify the target edition safely.");
      editionsMetadata = data;
      const retained = data.find(item => String(item.id) === EDITION_ID);
      if (!retained || String(retained.tradeshow_id) !== TRADE_ID) throw new Error("QA edition ID 11 must belong to tradeshow ID 8.");
      currentEdition = Object.fromEntries(Object.keys(labels).map(key => [key, retained[key]]));
      await expect(page.getByRole("button", { name: `Edit ${currentEdition.year} edition`, exact: true })).toBeEnabled();
      return retained;
    };
    const openEdition = async () => {
      await page.getByRole("button", { name: `Edit ${currentEdition.year} edition`, exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Edit edition", exact: true });
      await compareEdition(dialog, currentEdition);
      return dialog;
    };
    const step = async (name: string, action: () => Promise<void>) => {
      const row = { procedure: name, status: "FAIL" };
      results.push(row);
      await test.step(name, action);
      row.status = "PASS";
    };

    try {
      // Procedure 1: Identify the authorized QA IDs and capture existing UI values.
      await step("1. Authenticate and verify QA tradeshow ID 8", async () => {
        const username = process.env.QACDB_USERNAME, password = process.env.QACDB_PASSWORD;
        if (!username || !password) throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in .env.");
        await page.goto(APP + "/login", { waitUntil: "load" });
        await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
        await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
        await page.getByRole("button", { name: "Log in", exact: true }).click();
        await expect(page).toHaveURL(APP + "/dashboard");
        // Existing navigation metadata identifies records; no GET API validation is added.
        const pending = page.waitForResponse(r => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/tradeshows").then(r => r.json());
        await page.getByRole("navigation", { name: "Main navigation", exact: true }).getByRole("link", { name: "Tradeshows", exact: true }).click();
        const data = await pending;
        const record = data.tradeshows?.find((item: Data) => String(item.id) === TRADE_ID);
        if (!isRecord(record) || typeof record.name !== "string" || !record.name.startsWith("QA Tradeshow")) throw new Error("The authorized QA tradeshow ID 8 is missing from the directory metadata.");
        currentName = record.name;
        originalTrade = { name: currentName };
        tradeBaseline = { id: TRADE_ID, attendees: record.attendees };
        await search.fill(currentName);
        const dialog = await openTrade();
        await expect(dialog.getByRole("textbox", { name: "Tradeshow name", exact: true })).toBeEnabled();
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      });

      // Procedure 2: Cancel a changed name and verify no update request or saved change.
      await step("2. Cancel tradeshow edits", async () => {
        const before = updates.length;
        let dialog = await openTrade();
        await dialog.getByRole("textbox", { name: "Tradeshow name", exact: true }).fill(updatedName + " cancelled");
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
        dialog = await openTrade();
        expect(updates.length).toBe(before);
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      });

      // Procedure 3: Missing name triggers native validation without an update request.
      await step("3. Validate required tradeshow name", async () => {
        const before = updates.length;
        const dialog = await openTrade();
        await blockedRequired(dialog, dialog.getByRole("textbox", { name: "Tradeshow name", exact: true }));
        expect(updates.length).toBe(before);
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
        const reopened = await openTrade();
        await reopened.getByRole("button", { name: "Cancel", exact: true }).click();
      });

      // Procedure 4: Save the unique name while preserving the same ID and attendee count.
      await step("4. Update tradeshow name", async () => {
        const dialog = await openTrade();
        await dialog.getByRole("textbox", { name: "Tradeshow name", exact: true }).fill(updatedName);
        await expect(dialog.getByRole("textbox", { name: "Tradeshow name", exact: true })).toHaveValue(updatedName);
        await save(page, info, dialog, TRADE_PATH, originalTrade, { name: updatedName }, tradeBaseline);
        currentName = updatedName;
        await search.fill(currentName);
        await expect(card().getByRole("heading", { name: currentName, exact: true })).toBeVisible();
      });

      // Procedure 5: Unchanged save follows the MCP-observed PUT behavior.
      await step("5. Save unchanged tradeshow", async () => {
        const dialog = await openTrade();
        await save(page, info, dialog, TRADE_PATH, { name: currentName }, { name: currentName }, tradeBaseline);
      });

      // Procedure 6: Capture all edition fields and confirm cancellation preserves them.
      await step("6. Capture edition ID 11 and cancel edits", async () => {
        const retained = await openEditions();
        editionBaseline = { id: EDITION_ID, tradeshow_id: TRADE_ID, attendees: retained.attendees };
        let dialog = await openEdition();
        originalEdition = await readEdition(dialog);
        const before = updates.length;
        await field(dialog, "year").fill("2028");
        await field(dialog, "location").fill("Cancelled QA location");
        await field(dialog, "start_date").fill("2028-01-01");
        await field(dialog, "end_date").fill("2028-01-02");
        await field(dialog, "notes").fill("Cancelled QA notes");
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
        dialog = await openEdition();
        await compareEdition(dialog, originalEdition);
        expect(updates.length).toBe(before);
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      });

      // Procedure 7: Missing year cannot change the saved edition.
      await step("7. Validate required edition year", async () => {
        const before = updates.length;
        const dialog = await openEdition();
        await blockedRequired(dialog, field(dialog, "year"));
        expect(updates.length).toBe(before);
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
        const reopened = await openEdition();
        await compareEdition(reopened, originalEdition);
        await reopened.getByRole("button", { name: "Cancel", exact: true }).click();
      });

      // Procedure 8: Change only notes and assert every other value is preserved.
      await step("8. Update edition notes only", async () => {
        const dialog = await openEdition();
        const expected = { ...currentEdition, notes: `QA edition notes ${suffix}` };
        await field(dialog, "notes").fill(expected.notes);
        await save(page, info, dialog, EDITION_PATH, currentEdition, expected, editionBaseline);
        currentEdition = expected;
        const reopened = await openEdition();
        await compareEdition(reopened, expected);
        await reopened.getByRole("button", { name: "Cancel", exact: true }).click();
      });

      // Procedure 9: Update all edition fields with the explicitly approved values.
      await step("9. Update all edition fields", async () => {
        if (editionsMetadata.some(item => String(item.id) !== EDITION_ID && item.year === 2027)) throw new Error("Precondition failed: another edition already uses 2027.");
        const dialog = await openEdition();
        const expected = { year: 2027, location: "QA Manila Convention Center", start_date: "2027-06-15", end_date: "2027-06-17", notes: `QA edition updated ${suffix}` };
        for (const key of Object.keys(labels) as (keyof typeof labels)[]) await field(dialog, key).fill(String(expected[key]));
        await compareEdition(dialog, expected);
        await save(page, info, dialog, EDITION_PATH, currentEdition, expected, editionBaseline);
        currentEdition = expected;
        const reopened = await openEdition();
        await compareEdition(reopened, expected);
        await reopened.getByRole("button", { name: "Cancel", exact: true }).click();
      });

      // Procedure 10: Preserve the observed behavior for an unchanged edition save.
      await step("10. Save unchanged edition", async () => {
        const dialog = await openEdition();
        await save(page, info, dialog, EDITION_PATH, currentEdition, currentEdition, editionBaseline);
        await page.getByRole("dialog", { name: "Tradeshow editions", exact: true }).getByRole("button", { name: "Close dialog", exact: true }).click();
      });

      // Procedure 11: Reload and reopen both forms to prove saved UI persistence.
      await step("11. Verify persistence and preserved identifiers", async () => {
        await page.reload();
        await search.fill(currentName);
        await expect(card()).toHaveCount(1);
        const dialog = await openTrade();
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
        const expected = { ...currentEdition };
        const retained = await openEditions();
        expect(retained).toMatchObject({ ...expected, ...editionBaseline });
        const editionDialog = await openEdition();
        await compareEdition(editionDialog, expected);
        await editionDialog.getByRole("button", { name: "Cancel", exact: true }).click();
        const result = { tradeshowId: TRADE_ID, editionId: EDITION_ID, originalTrade, originalEdition, currentName, finalEdition: currentEdition, updates, cleanupPerformed: false, dedicatedToastAssertion: "N/A; saved UI and dialog closure verified" };
        console.info("[Tradeshow edit result]", JSON.stringify(result));
        await info.attach("final-edit-result", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
      });
    } finally {
      page.off("request", observe);
      console.table(results);
      await info.attach("procedure-results", { body: JSON.stringify(results, null, 2), contentType: "application/json" });
      if (results.some(row => row.status === "FAIL") && !page.isClosed()) {
        await info.attach("failure-screenshot", { body: await page.screenshot({ fullPage: true, mask: [page.locator("input,textarea,article")] }), contentType: "image/png" }).catch(() => console.info("Failure screenshot unavailable."));
      }
    }
  });
});
