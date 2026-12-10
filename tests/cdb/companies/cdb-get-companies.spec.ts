import { test, expect } from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
const COMPANIES_API_URL = new URL("/api/companies", APP_URL);
const UI_TIMEOUT = 15000;

type CompaniesResponse = {
  companies: { id: string; name: string; attendees: number; logo_filename: string | null; logo_url: string | null }[];
  total: number;
  attendees: number;
  unassigned: number;
};

// The existing login flow can put credentials in navigation URLs.
test.use({ trace: "off", video: "off" });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Preserve the response structure without logging personal data or signed URLs.
function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redact(item)]),
    );
  }
  return value === null ? null : "[redacted]";
}

function expectCount(value: unknown, label: string) {
  expect(
    typeof value === "number" && Number.isInteger(value) && value >= 0,
    `${label} should be a nonnegative integer`,
  ).toBe(true);
}

function validateBody(body: unknown): asserts body is CompaniesResponse {
  if (!isRecord(body)) throw new Error("Companies response must be an object.");
  if (!Array.isArray(body.companies)) {
    throw new Error("Companies response must contain a companies array.");
  }
  expectCount(body.attendees, "Linked attendees");
  expectCount(body.unassigned, "Unassigned attendees");
  expectCount(body.total, "Total companies");
  expect(body.total, "Total must match the returned companies").toBe(body.companies.length);
  expect(typeof body.source, "Data source must be a string").toBe("string");
  const ids = new Set<string>();
  for (const company of body.companies) {
    if (!isRecord(company)) throw new Error("Each company must be an object.");
    expect(typeof company.id === "string" && company.id.length > 0, "Company ID must be a nonempty string").toBe(true);
    expect(ids.has(company.id as string), "Company IDs must not be duplicated").toBe(false);
    ids.add(company.id as string);
    for (const key of ["logo_filename", "logo_url"]) {
      expect(company[key] === null || typeof company[key] === "string", key + " must be null or a string").toBe(true);
    }
    expect(
      typeof company.name === "string" && company.name.trim().length > 0,
      "Each company must have a nonempty name",
    ).toBe(true);
    expectCount(company.attendees, "Company attendees");
  }
}

test.describe("Companies GET API and UI consistency", () => {
test("validate the Companies GET response and recorded directory workflow", async ({
  page,
}) => {
  try {
    // Procedure 1: Sign in before starting the recorded Companies workflow.
    await test.step("1. Sign in to the CDB workspace", async () => {
      const username = process.env.QACDB_USERNAME;
      const password = process.env.QACDB_PASSWORD;
      if (!username || !password) {
        throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in the root .env file.");
      }
      await page.goto(new URL("/login", APP_URL).href, {
        waitUntil: "load",
      });
      await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
      await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
      await page.getByRole("button", { name: "Log in", exact: true }).click();
      // Assert only the path: a failed native form submission can include credentials.
      await expect.poll(() => new URL(page.url()).pathname, {
        message: "Login should open the dashboard",
        timeout: UI_TIMEOUT,
      }).toBe("/dashboard");
    });

    const main = page.getByRole("main");
    const directory = main.getByRole("region", {
      name: "Company directory",
      exact: true,
    });

    // Procedure 2: Opening Companies triggers GET; the recorded passive clicks do not.
    const data = await test.step("2. Open Companies and validate its GET response", async () => {
      const responsePromise = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return response.request().method() === "GET" &&
          url.origin === COMPANIES_API_URL.origin &&
          url.pathname === COMPANIES_API_URL.pathname &&
          url.searchParams.get("q") === "" && [...url.searchParams].length === 1;
      }, { timeout: UI_TIMEOUT }).then(async response => ({ response, body: await response.json() as unknown }));
      await page.getByRole("navigation", { name: "Main navigation", exact: true })
        .getByRole("link", { name: "Companies", exact: true }).click();
      const { response, body } = await responsePromise;
      const url = new URL(response.url());
      console.log("[Companies GET]", JSON.stringify({
        method: response.request().method(),
        endpoint: `${url.origin}${url.pathname}`,
        query: [...url.searchParams].map(([key, value]) => [key, key === "q" && value === "" ? "" : "[redacted]"]),
        status: response.status(),
        body: redact(body),
      }, null, 2));

      expect(response.request().method()).toBe("GET");
      expect(`${url.origin}${url.pathname}`).toBe(COMPANIES_API_URL.href);
      expect([...url.searchParams]).toEqual([["q", ""]]);
      await expect(page).toHaveURL(/\/companies\/?$/);
      if (!response.ok()) {
        // The shared API client renders detail, or its verified fallback, in an alert.
        const message = isRecord(body) && typeof body.detail === "string"
          ? body.detail : "Something went wrong. Please try again.";
        await expect(directory.getByRole("alert")).toHaveText(message);
      }
      expect(response.status(), "Companies GET should succeed").toBe(200);
      expect(response.headers()["content-type"] ?? "", "Response must be JSON").toMatch(/^application\/json(?:;|$)/i);
      validateBody(body);
      await test.info().attach("sanitized-companies-get", {
        body: JSON.stringify({ scenario: test.info().title, method: response.request().method(),
          endpoint: url.pathname, query: [...url.searchParams], status: response.status(),
          contentType: response.headers()["content-type"], response: redact(body),
          counts: { total: body.total, linkedAttendees: body.attendees, unassigned: body.unassigned },
          responseValidation: "PASS" }, null, 2), contentType: "application/json",
      });
      await expect(directory).toBeVisible();
      await expect(directory.getByRole("status")).toBeHidden({ timeout: UI_TIMEOUT });
      await expect(directory.getByRole("alert")).toHaveCount(0);
      console.log("[Companies GET] Response validation: PASS");
      return body;
    });

    const summaryCard = (label: string) => main.locator(".stat-card").filter({
      has: page.getByText(label, { exact: true }),
    });

    // Procedure 3: Preserve the first Codegen click and compare the current count.
    await test.step("3. Validate and click Total companies", async () => {
      const card = summaryCard("Total companies");
      await expect(card.locator("strong")).toHaveText(String(data.companies.length));
      await card.click();
    });

    // Procedure 4: Preserve the second Codegen click and compare linked attendees.
    await test.step("4. Validate and click Linked attendees", async () => {
      const card = summaryCard("Linked attendees");
      await expect(card.locator("strong")).toHaveText(String(data.attendees));
      await card.click();
    });

    // Procedure 5: Preserve the third Codegen click and compare unassigned attendees.
    await test.step("5. Validate and click No company", async () => {
      const card = summaryCard("No company");
      await expect(card.locator("strong")).toHaveText(String(data.unassigned));
      await card.click();
    });

    // Procedure 6: Replace the concatenated container text with the directory region.
    await test.step("6. Click the directory and compare its cards with the GET data", async () => {
      await directory.click();
      const visibleCompanies = [...data.companies]
        .sort((a, b) => a.name.localeCompare(b.name)).slice(0, 9);
      const cards = directory.getByRole("article");
      await expect(cards).toHaveCount(visibleCompanies.length);
      if (visibleCompanies.length > 0) {
        const summary = directory.getByText(/Showing\s+\d+\s*[–-]\s*\d+\s+of\s+\d+\s+companies/);
        await expect(summary).toBeVisible();
        const range = ((await summary.innerText()).match(/\d+/g) ?? []).map(Number);
        expect(range, "Pagination must reflect the first page and API total").toEqual([1, visibleCompanies.length, data.total]);
      }
      if (visibleCompanies.length === 0) {
        await expect(directory.getByRole("heading", { name: "No companies yet", exact: true })).toBeVisible();
      } else {
        await expect(cards.getByRole("heading", { level: 3 }))
          .toHaveText(visibleCompanies.map((company) => company.name));
        for (const [index, company] of visibleCompanies.entries()) {
          const card = cards.nth(index);
          await expect(card).toHaveAccessibleName(`Company ${company.name}`);
          await expect(card.locator("strong")).toHaveText(company.attendees.toLocaleString());
          await expect(card.getByRole("link", { name: `View attendees at ${company.name}`, exact: true }))
            .toHaveAttribute("href", `/contacts?company=${encodeURIComponent(company.name)}`);
        }
      }
    });
    console.log("[Companies GET] UI and API validation: PASS");
  } catch (error) {
    console.log("[Companies GET] Validation result: FAIL");
    throw error;
  }
});
});

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus || page.isClosed()) return;
  const url = new URL(page.url());
  if (url.origin !== new URL(APP_URL).origin || url.pathname !== "/companies") return;
  try {
    await testInfo.attach("failure-screenshot", {
      body: await page.screenshot({ fullPage: true, animations: "disabled" }), contentType: "image/png",
    });
  } catch {
    console.log("Failure screenshot unavailable; preserving the original test failure.");
  }
});
