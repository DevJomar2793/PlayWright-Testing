import { expect, test as base, type Page, type TestInfo } from "@playwright/test";

const APP = new URL(process.env.QACDB_BASE_URL || "https://cdb.dev.ckt.ph").origin;
if (APP !== "https://cdb.dev.ckt.ph") throw new Error("Use only the authorized CDB staging environment.");
type User = { id: string; email: string; role: string; created_at: string };
type Directory = { users: User[]; total: number; admins: number; roles: string[]; source: string };
const CARDS = [
  { title: "Total users", key: "total", description: "Users in the list" },
  { title: "Administrators", key: "admins", description: "Assigned the Admin role" },
  { title: "Roles", key: "roles", description: "Roles represented in the list" },
] as const;
type Card = typeof CARDS[number];
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const root = (page: Page) => page.getByRole("region", { name: "User directory", exact: true });
const search = (page: Page) => root(page).getByRole("textbox", { name: "Search users", exact: true });
const roleFilter = (page: Page) => root(page).getByRole("combobox", { name: "Filter users by role", exact: true });

function validateStructure(body: unknown): asserts body is Directory {
  if (!isRecord(body) || !Array.isArray(body.users)) throw new Error("Users GET must return detailed users records.");
  for (const key of ["total", "admins"] as const) expect(typeof body[key] === "number" && Number.isSafeInteger(body[key]) && body[key] >= 0, `${key} is a nonnegative integer`).toBe(true);
  if (!Array.isArray(body.roles)) throw new Error("Users GET must include represented roles.");
  expect(body.roles.every(role => typeof role === "string" && !!role.trim()), "Summary roles are nonempty strings").toBe(true);
  expect(new Set(body.roles).size, "Summary roles contain no duplicates").toBe(body.roles.length);
  expect(typeof body.source === "string" && !!body.source.trim(), "Response source is present").toBe(true);
  const ids = new Set<string>();
  for (const user of body.users) {
    if (!isRecord(user)) throw new Error("Each detailed user must be an object.");
    for (const key of ["id", "email", "role", "created_at"]) expect(typeof user[key] === "string" && !!user[key].trim(), `User ${key} is present`).toBe(true);
    expect(ids.has(String(user.id)), "Detailed records have unique user IDs").toBe(false);
    ids.add(String(user.id));
    expect(Number.isFinite(Date.parse(String(user.created_at))), "Creation timestamp is valid").toBe(true);
  }
}

// The observed endpoint returns the full workspace list, before local pagination.
async function captureUsers(page: Page, info: TestInfo, reload = false): Promise<Directory> {
  const pending = page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === "GET" && url.origin === APP && url.pathname === "/api/users";
  }).then(async response => ({ response, bytes: await response.body() }));
  const [, { response, bytes }] = await Promise.all([
    reload ? page.reload({ waitUntil: "domcontentloaded" }) : page.getByRole("navigation", { name: "Main navigation", exact: true }).getByRole("link", { name: "Users", exact: true }).click(), pending,
  ]);
  const metadata = { method: response.request().method(), endpoint: new URL(response.url()).origin + "/api/users", query: [...new URL(response.url()).searchParams], status: response.status(), contentType: response.headers()["content-type"] ?? "", action: reload ? "reload" : "navigation" };
  await info.attach("users-get-metadata", { body: JSON.stringify(metadata), contentType: "application/json" });
  expect(metadata.method).toBe("GET");
  expect(metadata.endpoint).toBe(APP + "/api/users");
  expect(metadata.query).toEqual([["q", ""]]);
  expect(metadata.status).toBe(200);
  expect(metadata.contentType).toMatch(/^application\/json(?:;|$)/i);
  const body: unknown = JSON.parse(bytes.toString("utf8"));
  validateStructure(body);
  await expect(root(page)).toBeVisible();
  await info.attach("users-get-sanitized", { body: JSON.stringify({ total: body.total, admins: body.admins, roles: body.roles, detailedRecordCount: body.users.length, recordFields: ["id", "email", "role", "created_at"], databaseValidation: "NOT VERIFIED", calculationScope: "Complete API records, not visible table rows" }), contentType: "application/json" });
  return body;
}

const test = base.extend<{ data: Directory }>({
  data: async ({ page }, use, info) => {
    // Procedure 1: Preserve the existing environment-based Admin login.
    await test.step("1. Sign in to the staging workspace", async () => {
      const username = process.env.QACDB_USERNAME, password = process.env.QACDB_PASSWORD;
      if (!username || !password) throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in the root .env file.");
      await page.goto(APP + "/login", { waitUntil: "load" });
      await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
      await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
      await page.getByRole("button", { name: "Log in", exact: true }).click();
      await expect.poll(() => new URL(page.url()).pathname).toBe("/dashboard");
    });
    // Procedure 2: Buffer the real GET and validate its detailed records.
    const data = await test.step("2. Open Users and validate its GET response", () => captureUsers(page, info));
    await use(data);
  },
});

test.use({ trace: "off", video: "off", screenshot: "off" });

async function compareCard(page: Page, info: TestInfo, data: Directory, card: Card, appliedFilter: string) {
  const expected = {
    total: data.users.length,
    admins: data.users.filter(user => user.role === "admin").length,
    roles: new Set(data.users.map(user => user.role)).size,
  }[card.key];
  const api = card.key === "roles" ? data.roles.length : data[card.key];
  const locator = page.getByRole("main").locator(".stat-card").filter({ has: page.getByText(card.title, { exact: true }) });
  await expect(locator, `${card.title}: exactly one card`).toHaveCount(1);
  await expect(locator).toBeVisible();
  await expect(locator.getByText(card.title, { exact: true })).toBeVisible();
  await expect(locator.getByText(card.description, { exact: true })).toBeVisible();
  const value = locator.locator("strong");
  await expect.soft(value, `${card.title}: UI matches the independent detailed-record calculation`).toHaveText(expected.toLocaleString("en-US"));
  const text = (await value.innerText()).trim();
  const validFormat = /^(?:0|[1-9]\d{0,2}(?:,\d{3})*|[1-9]\d*)$/.test(text);
  const ui = validFormat ? Number(text.replaceAll(",", "")) : null;
  const apiMatchesRecords = api === expected;
  const uiMatchesRecords = ui === expected;
  const result = {
    cardName: card.title, appliedFilter, dateRange: "N/A: no date controls", cardScope: "Workspace totals",
    databaseValue: "N/A", directDatabaseValidation: "NOT VERIFIED", independentApiRecordValue: expected, apiValue: api, uiValue: ui, uiText: text,
    databaseVsApi: "N/A", apiVsUi: api === ui ? "PASS" : "FAIL", databaseVsUi: "N/A",
    detailedRecordsVsApi: apiMatchesRecords ? "PASS" : "FAIL", detailedRecordsVsUi: uiMatchesRecords ? "PASS" : "FAIL",
    difference: ui === null ? null : ui - expected, apiDifference: api - expected,
    endpoint: "/api/users?q=", status: validFormat && apiMatchesRecords && uiMatchesRecords ? "PASS" : "FAIL",
  };
  console.info([
    "========== DATA ACCURACY VALIDATION ==========", `Card Name: ${card.title}`, `Applied Filter: ${appliedFilter}`, `Date Range: ${result.dateRange}`,
    "Database Value: N/A (direct database validation NOT VERIFIED)", `Independent API Record Value: ${expected}`, `API Value: ${api}`, `UI Value: ${ui ?? "Invalid numeric format"}`,
    "Database vs API: N/A", `API vs UI: ${result.apiVsUi}`, "Database vs UI: N/A", `Detailed Records vs API: ${result.detailedRecordsVsApi}`, `Detailed Records vs UI: ${result.detailedRecordsVsUi}`,
    `Difference: ${result.difference ?? "N/A"}`, `API Difference: ${result.apiDifference}`, `Validation Result: ${result.status}`, "==============================================",
  ].join("\n"));
  await info.attach("card-data-comparison", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
  expect.soft(validFormat, `${card.title}: nonnegative integer format`).toBe(true);
  expect.soft(api, `${card.title}: API summary matches independently counted records`).toBe(expected);
  expect.soft(ui, `${card.title}: UI matches independently counted records`).toBe(expected);
  if (card.key === "roles") expect.soft([...data.roles].sort(), "API role identities match the detailed users").toEqual([...new Set(data.users.map(user => user.role))].sort());
}

async function compareAll(page: Page, info: TestInfo, data: Directory, appliedFilter: string) {
  for (const card of CARDS) await compareCard(page, info, data, card, appliedFilter);
}

// Check the table response without treating its current page as the card scope.
async function expectFilteredTable(page: Page, data: Directory, query = "", role = "") {
  const expected = data.users.filter(user => user.email.toLowerCase().includes(query.trim().toLowerCase()) && (!role || user.role === role));
  const rows = root(page).locator("tbody tr").filter({ has: page.locator("time") });
  if (!expected.length) {
    await expect(rows).toHaveCount(0);
    await expect(root(page).getByText("No users found", { exact: true })).toBeVisible();
    return;
  }
  const summary = root(page).getByText(/Showing\s+\d+\s*[–-]\s*\d+\s+of\s+\d+\s+users/);
  await expect(summary).toBeVisible();
  await expect.poll(async () => Number((await summary.innerText()).match(/of\s+(\d+)\s+users/)?.[1]), { message: "Filtered table total matches detailed records" }).toBe(expected.length);
  const [start, end] = (await summary.innerText()).match(/\d+/g)!.map(Number);
  expect(start).toBe(1);
  await expect(rows).toHaveCount(end - start + 1);
  await expect.poll(async () => rows.evaluateAll((elements, eligible) => elements.every(row => {
    const cells = row.querySelectorAll("td");
    return eligible.some(user => user.email === cells[0]?.textContent?.trim() && user.roleLabel === cells[1]?.textContent?.trim());
  }), expected.map(user => ({ email: user.email, roleLabel: user.role.charAt(0).toUpperCase() + user.role.slice(1) }))), { message: "Displayed rows satisfy the search and role filter" }).toBe(true);
}

test.describe("Users workspace card data accuracy", () => {
  for (const card of CARDS) {
    test(`${card.title} matches independently calculated Users records`, async ({ page, data }, info) => {
      // Procedure 3: Compare detailed-record, API-summary, and UI values separately.
      await test.step(`3. Validate ${card.title} data accuracy`, () => compareCard(page, info, data, card, "All users / All roles"));
    });
  }

  test("cards preserve workspace totals while table filters change and reset", async ({ page, data }, info) => {
    // Procedure 3: Skip only the existing-email scenario when the workspace is empty.
    test.skip(data.users.length === 0, "Test-data limitation: the combined filter scenario requires an existing email. Zero cards remain covered by the other tests.");
    await test.step("3. Verify all cards while switching role filters", async () => {
      for (const role of ["", "admin", "staff", "viewer"]) {
        await roleFilter(page).selectOption(role);
        await expectFilteredTable(page, data, "", role);
        await compareAll(page, info, data, `Search: empty; role: ${role || "All roles"}`);
      }
    });
    // Procedure 4: Existing and nonexistent searches must not reduce workspace cards.
    await test.step("4. Verify card totals with matching and empty table results", async () => {
      const user = data.users.find(user => user.email.startsWith("qa-")) ?? data.users[0];
      await roleFilter(page).selectOption(user.role);
      await search(page).fill(user.email);
      await expectFilteredTable(page, data, user.email, user.role);
      await compareAll(page, info, data, `Search: existing email [redacted]; role: ${user.role}`);
      let absent = "qa-cards-no-match@example.invalid";
      while (data.users.some(record => record.email.toLowerCase().includes(absent))) absent = "x" + absent;
      await search(page).fill(absent);
      await expectFilteredTable(page, data, absent, user.role);
      await compareAll(page, info, data, `Search: no matching email; role: ${user.role}`);
    });
    // Procedure 5: Clear filters restores the table while preserving all card totals.
    await test.step("5. Reset search and role filters", async () => {
      await root(page).getByRole("button", { name: "Clear filters", exact: true }).click();
      await expect(search(page)).toHaveValue("");
      await expect(roleFilter(page)).toHaveValue("");
      await expectFilteredTable(page, data);
      await compareAll(page, info, data, "Reset: All users / All roles");
    });
  });

  test("refresh recalculates every card from the newly captured Users records", async ({ page, data }, info) => {
    // Procedure 3: Establish current card values before refreshing.
    await test.step("3. Validate all cards before refresh", () => compareAll(page, info, data, "Before refresh: All users / All roles"));
    // Procedure 4: Reload rather than reusing cached navigation, and recalculate.
    await test.step("4. Capture refreshed records and validate all cards", async () => {
      const refreshed = await captureUsers(page, info, true);
      await compareAll(page, info, refreshed, "After refresh: All users / All roles");
    });
  });
});

test.afterEach(async ({ page }, info) => {
  console.info("[Users cards result]", JSON.stringify({ scenario: info.title, status: info.status, databaseValidation: "NOT VERIFIED" }));
  if (info.status === info.expectedStatus || page.isClosed()) return;
  try {
    await info.attach("masked-failure-screenshot", { body: await page.screenshot({ fullPage: true, animations: "disabled", timeout: 5000, mask: [page.locator("input,tbody"), page.getByRole("menu")] }), contentType: "image/png" });
  } catch { console.info("Failure screenshot unavailable; preserving the original error."); }
});
