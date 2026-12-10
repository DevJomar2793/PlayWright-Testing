import { test, expect, type Locator, type Page } from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
const COMPANIES_API_URL = new URL("/api/companies", APP_URL);
const SEARCH_KEYWORD = ""; // Codegen records clearing search, with no keyword.
const SORT_OPTIONS = [
  { value: "name-asc", label: "Name: A–Z" },
  { value: "name-desc", label: "Name: Z–A" },
  { value: "attendees-desc", label: "Most attendees" },
  { value: "attendees-asc", label: "Fewest attendees" },
] as const;
type SortValue = (typeof SORT_OPTIONS)[number]["value"];
type Company = { name: string; attendees: number };

// Follow the other CDB specs: keep credential-bearing login URLs out of recordings.
test.use({ trace: "off", video: "off" });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redact(item)]));
  }
  return value === null ? null : "[redacted]";
}

function expectCount(value: unknown, label: string) {
  expect(typeof value === "number" && Number.isInteger(value) && value >= 0,
    `${label} must be a nonnegative integer`).toBe(true);
}

function readCompanies(body: unknown): Company[] {
  if (!isRecord(body) || !Array.isArray(body.companies)) {
    throw new Error("Companies GET must return an object with a companies array.");
  }
  expectCount(body.attendees, "Linked attendees");
  expectCount(body.unassigned, "Unassigned attendees");
  return body.companies.map((company: unknown) => {
    if (!isRecord(company) || typeof company.name !== "string" || !company.name.trim()) {
      throw new Error("Each company must have a nonempty name.");
    }
    expectCount(company.attendees, "Company attendees");
    return { name: company.name, attendees: company.attendees as number };
  });
}

// No exported auth helper exists; use the same environment-based CDB login pattern.
async function signIn(page: Page) {
  const username = process.env.QACDB_USERNAME;
  const password = process.env.QACDB_PASSWORD;
  if (!username || !password) {
    throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in the root .env file.");
  }
  await page.goto(new URL("/login", APP_URL).href, { waitUntil: "load" });
  await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  // A failed native form submission can put credentials in the URL: check only its path.
  await expect.poll(() => new URL(page.url()).pathname, {
    message: "Login should open the dashboard",
  }).toBe("/dashboard");
}

function normalizeSearch(keyword: string) {
  return keyword.trim().replace(/\s+/g, " ").toLowerCase();
}

async function expectResults(directory: Locator, companies: Company[], sort: SortValue, keyword = "") {
  const descending = sort.endsWith("-desc");
  const expected = companies.filter((company) => company.name.toLowerCase().includes(normalizeSearch(keyword))).sort((a, b) => {
    const comparison = sort.startsWith("name-")
      ? a.name.localeCompare(b.name) : a.attendees - b.attendees;
    return comparison * (descending ? -1 : 1) || a.name.localeCompare(b.name);
  }).slice(0, 9); // The application displays nine companies per page.
  const cards = directory.getByRole("article");
  await expect(cards, `${sort}: visible card count should match GET data`).toHaveCount(expected.length);
  if (expected.length === 0) {
    await expect(directory.getByRole("heading", {
      name: keyword ? "No companies found" : "No companies yet", exact: true,
    })).toBeVisible();
    return;
  }
  await expect(cards.getByRole("heading", { level: 3 }), `${sort}: company order should match GET data`)
    .toHaveText(expected.map((company) => company.name));
  for (const [index, company] of expected.entries()) {
    await expect(cards.nth(index).locator("strong"), `${sort}: attendee count should match GET data`)
      .toHaveText(company.attendees.toLocaleString());
  }
}

test("search companies, reset results and validate dropdown sorting against GET data", async ({ page }) => {
  // Procedure 1: Authenticate before starting the recorded directory interactions.
  await test.step("1. Sign in to the CDB workspace", async () => {
    await signIn(page);
  });

  const directory = page.getByRole("region", { name: "Company directory", exact: true });
  const search = directory.getByRole("textbox", { name: "Search companies", exact: true });
  const sort = directory.getByRole("combobox", { name: "Sort companies", exact: true });

  // Procedure 2: Capture the real GET on navigation; search and sorting are local.
  const companies = await test.step("2. Open Companies and validate its GET response", async () => {
    const [response] = await Promise.all([
      page.waitForResponse((response) => {
        const url = new URL(response.url());
        return response.request().method() === "GET" &&
          url.origin === COMPANIES_API_URL.origin && url.pathname === COMPANIES_API_URL.pathname;
      }),
      page.getByRole("navigation", { name: "Main navigation", exact: true })
        .getByRole("link", { name: "Companies", exact: true }).click(),
    ]);
    const url = new URL(response.url());
    const body: unknown = await response.json().catch(() => null);
    console.log("[Companies GET]", JSON.stringify({
      method: response.request().method(), endpoint: `${url.origin}${url.pathname}`,
      query: [...url.searchParams].map(([key, value]) => [key, key === "q" && value === "" ? "" : "[redacted]"]),
      status: response.status(), body: redact(body),
    }, null, 2));
    expect(response.request().method(), "Request method").toBe("GET");
    expect(`${url.origin}${url.pathname}`, "Companies endpoint").toBe(COMPANIES_API_URL.href);
    expect([...url.searchParams], "Initial GET must request all companies with empty q").toEqual([["q", ""]]);
    expect(response.status(), "Companies GET should succeed").toBe(200);
    expect(response.headers()["content-type"] ?? "", "Companies response must be JSON").toMatch(/^application\/json(?:;|$)/i);
    const records = readCompanies(body);
    await test.info().attach("sanitized-companies-get", {
      body: JSON.stringify({ method: response.request().method(), endpoint: url.pathname,
        query: [...url.searchParams], status: response.status(), contentType: response.headers()["content-type"],
        companyCount: records.length, response: redact(body) }, null, 2),
      contentType: "application/json",
    });
    await expect(page).toHaveURL(/\/companies\/?$/);
    await expect(directory).toBeVisible();
    await expect(directory.getByRole("status")).toBeHidden();
    await expect(directory.getByRole("alert")).toHaveCount(0);
    console.log("[Companies GET] Response validation: PASS; company count:", records.length);
    return records;
  });

  // Procedure 3: Check initial control values and all available recorded sort options.
  await test.step("3. Verify search and dropdown defaults", async () => {
    await expect(search).toBeVisible();
    await expect(search).toBeEnabled();
    await expect(search).toHaveValue(SEARCH_KEYWORD);
    await expect(sort).toBeVisible();
    await expect(sort).toBeEnabled();
    await expect(sort).toHaveValue("name-asc");
    await expect(sort.getByRole("option")).toHaveText(SORT_OPTIONS.map((option) => option.label));
    for (const option of SORT_OPTIONS) {
      await expect(sort.getByRole("option", { name: option.label, exact: true }))
        .toHaveAttribute("value", option.value);
    }
    await expectResults(directory, companies, "name-asc");
  });

  // Procedure 4: Preserve Codegen's search click and empty fill exactly.
  await test.step("4. Clear the company search", async () => {
    await search.click();
    await search.fill(SEARCH_KEYWORD);
    await expect(search).toHaveValue(SEARCH_KEYWORD);
    console.log("[Companies search] Keyword:", JSON.stringify(SEARCH_KEYWORD));
    await expectResults(directory, companies, "name-asc");
  });

  async function selectSort(value: SortValue, keyword = SEARCH_KEYWORD) {
    await sort.selectOption(value);
    await expect(sort, "The recorded sort value should be selected").toHaveValue(value);
    await expect(search, "Sorting should preserve the search keyword").toHaveValue(keyword);
    console.log("[Companies sort] Selected:", value, "Keyword:", keyword ? "[API-derived keyword redacted]" : '""');
    await expectResults(directory, companies, value, keyword);
  }

  // Procedure 5: Select Most attendees, as recorded.
  await test.step("5. Sort by most attendees", () => selectSort("attendees-desc"));
  // Procedure 6: Select Name Z–A, as recorded.
  await test.step("6. Sort company names Z–A", () => selectSort("name-desc"));
  // Procedure 7: Select Name A–Z, as recorded.
  await test.step("7. Sort company names A–Z", () => selectSort("name-asc"));
  // Procedure 8: Select Fewest attendees, as recorded.
  await test.step("8. Sort by fewest attendees", () => selectSort("attendees-asc"));

  // Procedure 9: Extend coverage with a partial, case-insensitive company-name search.
  const keyword = await test.step("9. Search for an existing company and exclude unrelated records", async () => {
    expect(companies.length, "Keyword search requires at least one company in the QA directory").toBeGreaterThan(0);
    const term = companies[0].name.trim().split(/\s+/)[0].toUpperCase();
    await search.fill(term);
    await expect(search).toHaveValue(term);
    await expectResults(directory, companies, "attendees-asc", term);
    await expect.poll(async () => {
      const names = await directory.getByRole("article").getByRole("heading", { level: 3 }).allTextContents();
      return names.length > 0 && names.every((name) => name.toLowerCase().includes(normalizeSearch(term)));
    }, { message: "Search results must contain the keyword and exclude unrelated companies" }).toBe(true);
    console.log("[Companies search] Keyword: [API-derived keyword redacted]; matches:",
      companies.filter((company) => company.name.toLowerCase().includes(normalizeSearch(term))).length);
    return term;
  });

  // Procedure 10: Validate each dropdown option together with a populated search.
  await test.step("10. Sort the matching companies with every dropdown option", async () => {
    for (const value of ["attendees-desc", "name-desc", "name-asc", "attendees-asc"] as const) {
      await test.step(`Select ${value} with a search keyword`, () => selectSort(value, keyword));
    }
  });

  // Procedure 11: Choose a term confirmed absent from the captured GET dataset.
  await test.step("11. Verify a search with no matching companies", async () => {
    let noMatch = "__playwright_no_matching_company__";
    while (companies.some((company) => company.name.toLowerCase().includes(noMatch))) noMatch += "_";
    await search.fill(noMatch);
    await expect(search).toHaveValue(noMatch);
    await expectResults(directory, companies, "attendees-asc", noMatch);
    console.log("[Companies search] No-match keyword:", noMatch, "matches: 0");
  });

  // Procedure 12: Use the supported clear button to restore the unfiltered results.
  await test.step("12. Clear the search and restore all companies", async () => {
    await directory.getByRole("button", { name: "Clear company search", exact: true }).click();
    await expect(search).toHaveValue(SEARCH_KEYWORD);
    await expect(sort).toHaveValue("attendees-asc");
    await expectResults(directory, companies, "attendees-asc");
    await expect(directory.getByRole("button", { name: "Clear company search", exact: true })).toHaveCount(0);
    console.log('[Companies search] Reset keyword: ""; restored company count:', companies.length);
  });
  console.log("[Companies search and sort] UI and API validation: PASS");
});

// Procedure 13: Attach failure evidence using the existing CDB screenshot pattern.
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  console.log("[Companies search and sort] Validation result: FAIL");
  if (page.isClosed()) return;
  const url = new URL(page.url());
  if (url.origin !== new URL(APP_URL).origin || !/^\/(companies|dashboard)\/?$/.test(url.pathname)) return;
  try {
    await testInfo.attach("failure screenshot", {
      body: await page.screenshot({ fullPage: true, animations: "disabled" }),
      contentType: "image/png",
    });
  } catch {
    console.log("[Companies search and sort] Failure screenshot could not be captured.");
  }
});
