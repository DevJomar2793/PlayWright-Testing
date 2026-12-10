import { expect, test } from "@playwright/test";

const APP = "https://cdb.dev.ckt.ph";
const PATH = "/api/users";
type User = { id: string; email: string; role: string; created_at: string };
type Directory = { users: User[]; total: number; admins: number; roles: string[]; source: string };
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
test.use({ trace: "off", video: "off", screenshot: "off" });

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redact(item)]));
  return typeof value === "string" ? "[redacted]" : value;
}

function validateDirectory(body: unknown): asserts body is Directory {
  if (!isRecord(body) || !Array.isArray(body.users)) throw new Error("The response must contain a users array.");
  for (const key of ["total", "admins"] as const) {
    expect(typeof body[key] === "number" && Number.isInteger(body[key]) && body[key] >= 0, `${key} must be a nonnegative integer`).toBe(true);
  }
  expect(typeof body.source === "string" && body.source.length > 0, "Response source must be present").toBe(true);
  if (!Array.isArray(body.roles)) throw new Error("The response must include represented roles.");
  expect(body.roles.every(role => typeof role === "string" && role.length > 0), "Role values must be strings").toBe(true);
  const ids = new Set<string>();
  for (const user of body.users) {
    if (!isRecord(user)) throw new Error("Each user must be an object.");
    for (const key of ["id", "email", "role", "created_at"]) {
      expect(typeof user[key] === "string" && user[key].trim().length > 0, `User ${key} must be a nonempty string`).toBe(true);
    }
    expect(ids.has(String(user.id)), "User IDs must not be duplicated").toBe(false);
    ids.add(String(user.id));
    expect(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(user.email)), "User email must have the expected format").toBe(true);
    expect(Number.isFinite(Date.parse(String(user.created_at))), "Creation timestamp must be valid").toBe(true);
  }
  expect(body.total, "This unpaginated GET returns the complete matching list").toBe(body.users.length);
  expect(body.admins).toBe(body.users.filter(user => user.role === "admin").length);
  expect([...body.roles].sort()).toEqual([...new Set(body.users.map(user => user.role))].sort());
}

test.describe("Users GET API and UI consistency", () => {
  test("initial GET matches summary counts, visible user rows, dates, and pagination", async ({ page }, info) => {
    const main = page.getByRole("main");
    const directory = main.getByRole("region", { name: "User directory", exact: true });

    // Procedure 1: Follow the existing CDB login using environment credentials.
    await test.step("1. Sign in to the staging workspace", async () => {
      const username = process.env.QACDB_USERNAME, password = process.env.QACDB_PASSWORD;
      if (!username || !password) throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in the root .env file.");
      await page.goto(APP + "/login", { waitUntil: "load" });
      await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
      await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
      await page.getByRole("button", { name: "Log in", exact: true }).click();
      await expect(page).toHaveURL(APP + "/dashboard");
    });

    // Procedure 2: Capture the UI-triggered GET before opening Users.
    const data = await test.step("2. Open Users and validate the GET response", async () => {
      const pending = page.waitForResponse(response => {
        const url = new URL(response.url());
        return response.request().method() === "GET" && url.origin === APP && url.pathname === PATH &&
          url.searchParams.get("q") === "" && [...url.searchParams].length === 1;
      }).then(async response => ({ response, bytes: await response.body() }));
      const [, { response, bytes }] = await Promise.all([
        page.getByRole("navigation", { name: "Main navigation", exact: true }).getByRole("link", { name: "Users", exact: true }).click(),
        pending,
      ]);
      const url = new URL(response.url());
      const metadata = { scenario: info.title, method: response.request().method(), endpoint: url.origin + url.pathname,
        query: [...url.searchParams], status: response.status(), contentType: response.headers()["content-type"] ?? "" };
      console.info("[Users GET]", JSON.stringify(metadata));
      await info.attach("get-request-metadata", { body: JSON.stringify(metadata, null, 2), contentType: "application/json" });
      expect(metadata.method).toBe("GET");
      expect(metadata.endpoint).toBe(APP + PATH);
      expect(metadata.query).toEqual([["q", ""]]);
      expect(metadata.status, "HTTP 200 is the observed staging baseline").toBe(200);
      expect(metadata.contentType).toMatch(/^application\/json(?:;|$)/i);
      const body: unknown = JSON.parse(bytes.toString("utf8"));
      await info.attach("sanitized-get-response", { body: JSON.stringify(redact(body), null, 2), contentType: "application/json" });
      validateDirectory(body);
      console.info("[Users GET]", JSON.stringify({ responseValidation: "PASS", users: body.total, administrators: body.admins, representedRoles: body.roles.length }));
      return body;
    });

    // Procedure 3: Compare defaults and summary cards with this captured response.
    await test.step("3. Compare Users page defaults and summary counts", async () => {
      await expect(page).toHaveURL(APP + "/users");
      await expect(main.getByRole("heading", { name: "Users", exact: true })).toBeVisible();
      await expect(directory).toBeVisible();
      await expect(directory.getByRole("textbox", { name: "Search users", exact: true })).toHaveValue("");
      await expect(directory.getByRole("combobox", { name: "Filter users by role", exact: true })).toHaveValue("");
      await expect(directory.getByRole("columnheader", { name: "Created", exact: true })).toHaveAttribute("aria-sort", "descending");
      for (const [label, value] of [["Total users", data.total], ["Administrators", data.admins], ["Roles", data.roles.length]] as const) {
        const card = main.locator(".stat-card").filter({ has: page.getByText(label, { exact: true }) });
        await expect(card.locator("strong"), `${label} must match the captured GET`).toHaveText(String(value));
      }
    });

    // Procedure 4: Match only the displayed range, using the observed default sort.
    await test.step("4. Compare user rows, creation dates, and pagination", async () => {
      expect(data.total, "Positive-test precondition: existing users are required").toBeGreaterThan(0);
      const summary = directory.getByText(/Showing\s+\d+\s*[–-]\s*\d+\s+of\s+\d+\s+users/);
      await expect(summary).toBeVisible();
      const range = ((await summary.innerText()).match(/\d+/g) ?? []).map(Number);
      expect(range).toHaveLength(3);
      const [start, end, total] = range;
      expect(start).toBe(1);
      expect(end).toBeGreaterThanOrEqual(start);
      expect(end).toBeLessThanOrEqual(total);
      expect(total).toBe(data.total);
      const expected = [...data.users].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(start - 1, end);
      const rows = directory.locator("tbody tr");
      await expect(rows).toHaveCount(expected.length);
      const options = await directory.getByRole("combobox", { name: "Filter users by role", exact: true }).locator("option")
        .evaluateAll(elements => elements.map(e => ({ value: e.value, label: e.textContent?.trim() ?? "" })));
      const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });
      for (const [index, user] of expected.entries()) {
        const cells = rows.nth(index).getByRole("cell");
        await expect(cells).toHaveCount(4);
        // Compare private values as booleans so failed assertions do not print emails.
        await expect.poll(async () => (await cells.nth(0).innerText()).trim() === user.email, { message: `User row ${index + 1} email matches the API` }).toBe(true);
        const role = options.find(option => option.value === user.role);
        expect(!!role, "Returned role must have a matching UI label").toBe(true);
        await expect(cells.nth(1)).toHaveText(role!.label);
        const time = cells.nth(2).locator("time");
        await expect(time).toHaveAttribute("datetime", user.created_at);
        await expect(time).toHaveText(dateFormat.format(new Date(user.created_at)));
        await expect(cells.nth(3).getByRole("button").filter({ hasText: /^Edit$/ })).toBeVisible();
        await expect(cells.nth(3).getByRole("button").filter({ hasText: /^Password$/ })).toBeVisible();
      }
      await expect(directory.getByRole("button", { name: "Previous page", exact: true })).toBeDisabled();
      await expect(directory.getByRole("button", { name: "Page 1", exact: true })).toBeVisible();
      const next = directory.getByRole("button", { name: "Next page", exact: true });
      if (end === total) await expect(next).toBeDisabled();
      else await expect(next).toBeEnabled();
      const result = { apiValidation: "PASS", uiValidation: "PASS", uiApiConsistency: "PASS", totalRecords: total, visibleRecords: expected.length, pagination: range,
        emailMatches: true, roleMatches: true, creationDatesMatch: true, multiplePagesAvailable: end < total };
      console.info("[Users GET result]", JSON.stringify(result));
      await info.attach("ui-api-consistency", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
    });
  });

  test.afterEach(async ({ page }, info) => {
    if (info.status === info.expectedStatus || page.isClosed()) return;
    try {
      await info.attach("masked-failure-screenshot", {
        body: await page.screenshot({ fullPage: true, animations: "disabled", timeout: 5000, mask: [page.locator("input"), page.locator("tbody")] }),
        contentType: "image/png",
      });
    } catch { console.info("Failure screenshot unavailable; keeping the original error."); }
  });
});
