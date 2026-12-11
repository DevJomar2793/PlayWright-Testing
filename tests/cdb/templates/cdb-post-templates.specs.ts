import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Response } from "@playwright/test";

const APP = "https://cdb.dev.ckt.ph";
const NAME = process.env.QA_TEMPLATE_NAME!;
const CONTENT = "QA template POST validation.";
// Observed during the single authorized staging creation.
const EXPECTED_CREATE_STATUS = 201;
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
type ReportRow = { "Test Procedure": string; "Expected Result": string; "Actual Result": string; Status: string };

test.use({ trace: "off", video: "off", screenshot: "off" });

test.describe("Templates POST API and UI consistency", () => {
  test("create one unique Blank Template and verify its saved content", async ({ page }, info) => {
    if (info.retry || info.repeatEachIndex) throw new Error("Do not retry or repeat template creation automatically.");
    const report: ReportRow[] = [];
    const writes: { method: string; path: string }[] = [];
    let response: Response;
    let payload: unknown;
    let body: unknown;
    let createdId: string | undefined;
    let createdStatus: number | undefined;
    let submitted = false;
    let responseContentType = "";
    const canvas = page.frameLocator('iframe[title="Editor canvas"]:visible');
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.origin === APP && /^\/api\/(templates|media|send-mail)(?:\/|$)/.test(url.pathname) && ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writes.push({ method: request.method(), path: url.pathname });
    });
    const step = async (procedure: string, expected: string, action: () => Promise<string>) => {
      const row: ReportRow = { "Test Procedure": procedure, "Expected Result": expected, "Actual Result": "Not completed", Status: "FAIL" };
      report.push(row);
      await test.step(`${report.length}. ${procedure}`, async () => {
        row["Actual Result"] = await action();
        row.Status = "PASS";
      });
    };

    try {
      // Procedure 1: Authenticate and confirm the QA name is not already listed.
      await step("Navigation and test data", "Authenticated Templates page; unique QA name absent", async () => {
        const username = process.env.QACDB_USERNAME, password = process.env.QACDB_PASSWORD;
        if (!username || !password) throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in the root .env file.");
        await page.goto(APP + "/login", { waitUntil: "load" });
        await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
        await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
        await page.getByRole("button", { name: "Log in", exact: true }).click();
        await expect.poll(() => new URL(page.url()).pathname).toBe("/dashboard");
        await page.getByRole("navigation", { name: "Main navigation", exact: true }).getByRole("link", { name: "Templates", exact: true }).click();
        await expect(page.getByRole("heading", { name: "Templates", exact: true })).toBeVisible();
        const search = page.getByRole("textbox", { name: "Search templates", exact: true });
        await expect(search).toBeEnabled();
        await search.fill(NAME);
        await expect(page.getByRole("heading", { name: NAME, exact: true }), "Test-data precondition: do not overwrite an existing QA template").toHaveCount(0);
        return "Authenticated; the generated name is absent";
      });

      // Procedure 2: Follow the inspected Blank Template workflow and commit editor text.
      await step("Form Validation", "QA name and email text are entered correctly", async () => {
        await page.getByRole("button", { name: "Create New Template", exact: true }).click();
        await page.getByRole("dialog", { name: "Create a new template", exact: true }).getByRole("button", { name: /Blank Template/ }).click();
        await expect(page).toHaveURL(APP + "/templates/new");
        const save = page.getByRole("button", { name: "Save template", exact: true });
        await expect(save).toBeEnabled();
        const name = page.getByRole("textbox", { name: "Template name", exact: true });
        await name.fill(NAME);
        await expect(name).toHaveValue(NAME);
        await page.getByRole("button", { name: "Start typing your email", exact: true }).click();
        const text = canvas.getByRole("textbox", { name: "Email text", exact: true });
        await expect(text).toBeEditable();
        await text.fill(CONTENT);
        await expect(text).toHaveText(CONTENT);
        await name.click();
        return "The QA name and text match the intended values";
      });

      // Procedure 3: Save once and read the response body before UI navigation can discard it.
      await step("POST API Request", "One UI-triggered POST /api/templates", async () => {
        const pending = page.waitForResponse(candidate => {
          const request = candidate.request();
          const url = new URL(candidate.url());
          if (request.method() !== "POST" || url.origin !== APP || url.pathname !== "/api/templates") return false;
          try { const data: unknown = request.postDataJSON(); return isRecord(data) && data.name === NAME; } catch { return false; }
        }).then(async candidate => ({ response: candidate, bytes: await candidate.body() }));
        submitted = true;
        const [, captured] = await Promise.all([page.getByRole("button", { name: "Save template", exact: true }).click(), pending]);
        response = captured.response;
        createdStatus = response.status();
        payload = response.request().postDataJSON();
        responseContentType = response.headers()["content-type"] ?? "";
        body = captured.bytes.length && /application\/json/i.test(responseContentType) ? JSON.parse(captured.bytes.toString("utf8")) : null;
        if (response.ok() && isRecord(body) && typeof body.id === "string" && body.id) createdId = body.id;
        // Retain a safe receipt even if a later assertion fails; never submit again to recover it.
        const output = resolve(__dirname, "../../..", "test-results");
        mkdirSync(output, { recursive: true });
        writeFileSync(resolve(output, "cdb-templates-post-created.json"), JSON.stringify({ name: NAME, id: createdId ?? null, status: createdStatus, text: CONTENT, endpoint: "/api/templates", method: "POST", responseKeys: isRecord(body) ? Object.keys(body) : [], responseTypes: isRecord(body) ? Object.fromEntries(Object.entries(body).map(([key, value]) => [key, Array.isArray(value) ? "array" : typeof value])) : {}, observedNameMatches: isRecord(body) && body.name === NAME }, null, 2), { mode: 0o600 });
        await info.attach("sanitized-post-evidence", { body: JSON.stringify({ scenario: info.title, endpoint: APP + "/api/templates", method: response.request().method(), requestContentType: response.request().headers()["content-type"], request: isRecord(payload) ? { keys: Object.keys(payload), name: NAME, designContainsQaText: JSON.stringify(payload.design).includes(CONTENT), htmlContainsQaText: typeof payload.html === "string" && payload.html.includes(CONTENT), mjmlContainsQaText: typeof payload.mjml === "string" && payload.mjml.includes(CONTENT) } : null, status: createdStatus, responseContentType, response: isRecord(body) ? { keys: Object.keys(body), id: createdId, nameMatches: body.name === NAME } : null }, null, 2), contentType: "application/json" });
        expect(response.request().method()).toBe("POST");
        expect(new URL(response.url()).origin + new URL(response.url()).pathname).toBe(APP + "/api/templates");
        expect(writes.filter(write => write.method === "POST" && write.path === "/api/templates")).toHaveLength(1);
        return `One POST captured; HTTP ${createdStatus}; ID ${createdId ?? "not returned"}`;
      });

      // Procedure 4: Compare only submitted synthetic QA data; never log authentication headers.
      await step("Request Payload", "JSON name, design, HTML, and MJML match the editor", async () => {
        expect(response.request().headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
        if (!isRecord(payload)) throw new Error("The POST payload must be a JSON object.");
        expect(Object.keys(payload).sort()).toEqual(["design", "html", "mjml", "name"]);
        expect(payload.name).toBe(NAME);
        expect(isRecord(payload.design), "Design is structured project data").toBe(true);
        expect(isRecord(payload.design) && Array.isArray(payload.design.pages) && payload.design.pages.length > 0, "Design contains editor pages").toBe(true);
        expect(JSON.stringify(payload.design).includes(CONTENT), "Project data contains the QA text").toBe(true);
        for (const key of ["html", "mjml"] as const) expect(typeof payload[key] === "string" && payload[key].includes(CONTENT), `${key} contains the entered QA text`).toBe(true);
        return "All four observed fields and their values are valid";
      });

      // Procedure 5: Match the observed staging creation status.
      await step("HTTP Status", "Successful status agrees with the captured creation baseline", async () => {
        expect(response.ok(), "Template creation must succeed; do not resubmit a rejected save").toBe(true);
        expect(createdStatus).toBe(EXPECTED_CREATE_STATUS);
        return `HTTP ${createdStatus}`;
      });

      // Procedure 6: Check the response fields consumed by the inspected save handler.
      await step("Response Structure", "JSON object with a nonempty ID and template name", async () => {
        expect(responseContentType).toMatch(/^application\/json(?:;|$)/i);
        if (!isRecord(body)) throw new Error("The save handler requires a JSON record.");
        expect(typeof body.id === "string" && !!body.id).toBe(true);
        expect(typeof body.name === "string" && !!body.name).toBe(true);
        for (const key of ["html", "mjml", "created_at", "updated_at"]) expect(typeof body[key], `Observed response field ${key} is a string`).toBe("string");
        expect(isRecord(body.design), "Observed response design is an object").toBe(true);
        return "JSON record includes the ID, name, design, HTML, MJML, and timestamp strings";
      });

      // Procedure 7: Validate any additional saved-content fields returned by the backend.
      await step("Response Data", "Returned name and available saved content match the request", async () => {
        if (!isRecord(body) || !isRecord(payload)) throw new Error("Cannot compare missing response or request records.");
        expect(body.name).toBe(NAME);
        for (const key of ["html", "mjml"] as const) if (Object.hasOwn(body, key)) expect(typeof body[key] === "string" && body[key].includes(CONTENT), `Returned ${key} includes the saved QA text`).toBe(true);
        if (Object.hasOwn(body, "design")) expect(JSON.stringify(body.design).includes(CONTENT), "Returned design includes the saved QA text").toBe(true);
        return `Created template ${createdId}; returned content matches`;
      });

      // Procedure 8: Use the actual saved status rather than inventing a success toast.
      await step("UI Notification", "All changes saved and the created editor URL", async () => {
        await expect(page).toHaveURL(APP + `/templates/${createdId}/edit`);
        await expect(page.getByRole("status")).toHaveText("All changes saved");
        await expect(page.getByRole("textbox", { name: "Template name", exact: true })).toHaveValue(NAME);
        return "All changes saved; editor URL contains the returned ID";
      });

      // Procedure 9: Reopen through the UI to verify persistence without GET API assertions.
      await step("UI and API Consistency", "One listing and reopened editor retain the saved name and text", async () => {
        await page.getByRole("button", { name: "Back to templates", exact: true }).click();
        await expect(page).toHaveURL(APP + "/templates");
        await page.getByRole("textbox", { name: "Search templates", exact: true }).fill(NAME);
        const heading = page.getByRole("heading", { name: NAME, exact: true });
        await expect(heading, "Exactly one listing exists for this QA template").toHaveCount(1);
        const link = page.getByRole("link").filter({ has: heading });
        await expect(link).toHaveCount(1);
        await expect(link).toHaveAttribute("href", `/templates/${createdId}/edit`);
        await link.click();
        await expect(page.getByRole("button", { name: "Save template", exact: true })).toBeEnabled();
        await expect(page.getByRole("textbox", { name: "Template name", exact: true })).toHaveValue(NAME);
        await expect(canvas.getByText(CONTENT, { exact: true })).toBeVisible();
        expect(writes).toEqual([{ method: "POST", path: "/api/templates" }]);
        return "Exactly one saved listing; reopened editor matches; no additional writes";
      });
    } finally {
      const evidence = { scenario: info.title, name: NAME, id: createdId ?? null, submitted, status: createdStatus ?? null, writes, procedures: report };
      console.info("========== POST API VALIDATION ==========\n" + JSON.stringify(evidence, null, 2) + "\n=========================================");
      console.table(report);
      await info.attach("post-procedure-results", { body: JSON.stringify(evidence, null, 2), contentType: "application/json" });
      if (info.errors.length && !page.isClosed()) {
        try { await info.attach("masked-failure-screenshot", { body: await page.screenshot({ fullPage: true, animations: "disabled", timeout: 5000, mask: [page.locator("input"), page.getByRole("menu")] }), contentType: "image/png" }); }
        catch { console.info("Failure screenshot unavailable; preserving the original error."); }
      }
    }
  });
});
