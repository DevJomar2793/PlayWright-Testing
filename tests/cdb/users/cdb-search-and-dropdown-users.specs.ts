import { expect, test as base, type Page } from "@playwright/test";

const APP = new URL(process.env.QACDB_BASE_URL || "https://cdb.dev.ckt.ph").origin;
if (APP !== "https://cdb.dev.ckt.ph") throw new Error("Run this suite only against the authorized CDB staging environment.");
type User = { id: string; email: string; role: string; created_at: string };
type Directory = { users: User[]; total: number; admins: number; roles: string[]; source: string };
const OPTIONS = [
  { value: "", label: "All roles" }, { value: "admin", label: "Admin" },
  { value: "staff", label: "Staff" }, { value: "viewer", label: "Viewer" },
];
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const normalize = (value: string) => value.trim().toLowerCase();
const directory = (page: Page) => page.getByRole("region", { name: "User directory", exact: true });
const search = (page: Page) => directory(page).getByRole("textbox", { name: "Search users", exact: true });
const filter = (page: Page) => directory(page).getByRole("combobox", { name: "Filter users by role", exact: true });

function validate(body: unknown): asserts body is Directory {
  if (!isRecord(body) || !Array.isArray(body.users)) throw new Error("Users GET must contain a users array.");
  const ids = new Set<string>();
  for (const user of body.users) {
    if (!isRecord(user)) throw new Error("User records must be objects.");
    for (const key of ["id", "email", "role", "created_at"]) expect(typeof user[key] === "string" && !!user[key].trim(), `User ${key} is present`).toBe(true);
    expect(ids.has(String(user.id)), "User IDs are unique").toBe(false);
    ids.add(String(user.id));
    expect(Number.isFinite(Date.parse(String(user.created_at))), "Creation date is valid").toBe(true);
    expect(OPTIONS.some(option => option.value === user.role), "User has a supported role").toBe(true);
  }
  expect(body.total).toBe(body.users.length);
  expect(body.admins).toBe(body.users.filter(user => user.role === "admin").length);
  expect(Array.isArray(body.roles)).toBe(true);
  expect([...(body.roles as string[])].sort()).toEqual([...new Set(body.users.map(user => user.role))].sort());
  expect(typeof body.source === "string" && !!body.source).toBe(true);
}

// Capture actual UI traffic once per test; all subsequent filtering is local.
const test = base.extend<{ data: Directory }>({
  data: async ({ page }, use, info) => {
    const issues: string[] = [];
    const requests: { method: string; path: string }[] = [];
    page.on("pageerror", error => issues.push("Page error: " + error.message));
    page.on("console", message => { if (message.type() === "error") issues.push("Console error: " + message.text()); });
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.origin === APP && url.pathname.startsWith("/api/users")) requests.push({ method: request.method(), path: url.pathname });
    });
    page.on("response", response => {
      const url = new URL(response.url());
      if (url.origin === APP && url.pathname.startsWith("/api/users") && response.status() >= 400) issues.push(`Users API error: ${response.status()}`);
    });
    page.on("requestfailed", request => {
      const url = new URL(request.url());
      if (url.origin === APP && url.pathname.startsWith("/api/users")) issues.push("Users request failed: " + request.failure()?.errorText);
    });

    // Procedure 1: Follow the existing Admin login using environment credentials.
    await test.step("1. Sign in to staging", async () => {
      const username = process.env.QACDB_USERNAME, password = process.env.QACDB_PASSWORD;
      if (!username || !password) throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in the root .env file.");
      await page.goto(APP + "/login", { waitUntil: "load" });
      await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
      await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
      await page.getByRole("button", { name: "Log in", exact: true }).click();
      await expect.poll(() => new URL(page.url()).pathname).toBe("/dashboard");
    });

    // Procedure 2: Register the response waiter before opening Users.
    const data = await test.step("2. Capture Users GET and validate the baseline", async () => {
      const pending = page.waitForResponse(response => {
        const url = new URL(response.url());
        return response.request().method() === "GET" && url.origin === APP && url.pathname === "/api/users";
      }).then(async response => ({ response, bytes: await response.body() }));
      const [, { response, bytes }] = await Promise.all([
        page.getByRole("navigation", { name: "Main navigation", exact: true }).getByRole("link", { name: "Users", exact: true }).click(), pending,
      ]);
      expect([...new URL(response.url()).searchParams]).toEqual([["q", ""]]);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
      const body: unknown = JSON.parse(bytes.toString("utf8"));
      validate(body);
      await expect(directory(page)).toBeVisible();
      await info.attach("users-get-validation", { body: JSON.stringify({ method: "GET", endpoint: "/api/users", query: { q: "" }, status: response.status(), total: body.total, admins: body.admins, roles: body.roles, recordFields: ["id", "email", "role", "created_at"], filtering: "client-side" }), contentType: "application/json" });
      return body;
    });

    await use(data);

    // Procedure 5: Check local filtering traffic and unexpected application errors.
    await test.step("5. Verify read-only local filtering and application diagnostics", async () => {
      await info.attach("filtering-diagnostics", { body: JSON.stringify({ requests, issueCount: issues.length }), contentType: "application/json" });
      expect(requests, "Only the initial Users GET should be needed").toEqual([{ method: "GET", path: "/api/users" }]);
      expect(issues.length, "No unexpected console, page, or Users API errors").toBe(0);
    });
  },
});

test.use({ trace: "off", video: "off", screenshot: "off" });

async function expectResults(page: Page, data: Directory, query = "", role = "", pageNumber = 1) {
  const root = directory(page);
  const expected = data.users.filter(user => normalize(user.email).includes(normalize(query)) && (!role || user.role === role))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const rows = root.locator("tbody tr").filter({ has: page.locator("time") });
  if (!expected.length) {
    await expect(rows).toHaveCount(0);
    await expect(root.getByText("No users found", { exact: true })).toBeVisible();
    await expect(root.getByText("Try another email or role.", { exact: true })).toBeVisible();
    await expect(root.getByRole("button", { name: "Clear filters", exact: true })).toBeVisible();
    return;
  }
  const summary = root.getByText(/Showing\s+\d+\s*[–-]\s*\d+\s+of\s+\d+\s+users/);
  await expect(summary).toBeVisible();
  await expect.poll(async () => Number((await summary.innerText()).match(/of\s+(\d+)\s+users/)?.[1]), { message: "Result total matches the active filters" }).toBe(expected.length);
  const [start, end, total] = (await summary.innerText()).match(/\d+/g)!.map(Number);
  expect(total).toBe(expected.length);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeLessThanOrEqual(total);
  if (pageNumber === 1) expect(start, "Filtering resets to the first page").toBe(1);
  else expect(start).toBeGreaterThan(1);
  const visible = expected.slice(start - 1, end);
  await expect(rows).toHaveCount(visible.length);
  const format = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });
  await expect.poll(async () => {
    const actual = await rows.evaluateAll(elements => elements.map(row => {
      const cells = row.querySelectorAll("td");
      return { email: cells[0]?.textContent?.trim(), role: cells[1]?.textContent?.trim(), date: cells[2]?.querySelector("time")?.getAttribute("datetime"), dateLabel: cells[2]?.textContent?.trim() };
    }));
    return actual.length === visible.length && actual.every((row, i) => row.email === visible[i].email && row.role === OPTIONS.find(option => option.value === visible[i].role)?.label && row.date === visible[i].created_at && row.dateLabel === format.format(new Date(visible[i].created_at)));
  }, { message: "Visible user emails, roles, dates, and order match the filtered API records" }).toBe(true);
  const previous = root.getByRole("button", { name: "Previous page", exact: true });
  const next = root.getByRole("button", { name: "Next page", exact: true });
  if (start === 1) await expect(previous).toBeDisabled(); else await expect(previous).toBeEnabled();
  if (end === total) await expect(next).toBeDisabled(); else await expect(next).toBeEnabled();
}

function sample(data: Directory) {
  expect(data.users.length, "Test-data precondition: a user is required for positive search").toBeGreaterThan(0);
  return data.users.find(user => user.email.startsWith("qa-")) ?? data.users[0];
}

test.describe("Users email search and role dropdown", () => {
  test("default controls and rows match the initial GET", async ({ page, data }) => {
    // Procedure 3: Verify all discovered controls and default ordering.
    await test.step("3. Verify search and dropdown defaults", async () => {
      await expect(search(page)).toBeVisible();
      await expect(search(page)).toBeEnabled();
      await expect(search(page)).toHaveValue("");
      await expect(filter(page)).toBeEnabled();
      await expect(filter(page)).toHaveValue("");
      expect(await filter(page).locator("option").evaluateAll(options => options.map(option => ({ value: option.value, label: option.textContent?.trim() })))).toEqual(OPTIONS);
      await expect(directory(page).getByRole("columnheader", { name: "Created", exact: true })).toHaveAttribute("aria-sort", "descending");
      await expectResults(page, data);
    });
  });

  const searches = [
    { name: "complete email", value: (user: User) => user.email },
    { name: "partial email", value: (user: User) => user.email.split("@")[0].slice(0, 7) },
    { name: "uppercase email", value: (user: User) => user.email.toUpperCase() },
    { name: "lowercase email", value: (user: User) => user.email.toLowerCase() },
    { name: "surrounding spaces", value: (user: User) => `  ${user.email}  ` },
    { name: "nonexistent email", value: () => "qa-no-match-zxq987@example.invalid" },
    { name: "special characters", value: () => "!@#$%^&*()" },
    { name: "numeric text", value: () => "1234567890" },
    { name: "whitespace only", value: () => "   " },
    { name: "empty input", value: () => "" },
  ];
  for (const scenario of searches) {
    test(`search handles ${scenario.name} and clearing restores all users`, async ({ page, data }) => {
      // Procedure 3: Compute the expected result from existing user emails.
      await test.step("3. Apply and validate email search", async () => {
        const query = scenario.value(sample(data));
        if (scenario.name === "nonexistent email") expect(data.users.some(user => normalize(user.email).includes(normalize(query))), "Test-data precondition: nonexistent keyword is absent").toBe(false);
        await search(page).fill(query);
        await expectResults(page, data, query);
      });
      // Procedure 4: Clear an active search and verify the baseline returns.
      await test.step("4. Clear search and restore defaults", async () => {
        await search(page).fill("");
        await expectResults(page, data);
      });
    });
  }

  for (const option of OPTIONS) {
    test(`role dropdown filters ${option.label} and switches back to all users`, async ({ page, data }) => {
      // Procedure 3: Check each role, including empty results if no users have it.
      await test.step("3. Select and validate role filter", async () => {
        await filter(page).selectOption(option.value);
        await expect(filter(page)).toHaveValue(option.value);
        await expectResults(page, data, "", option.value);
      });
      // Procedure 4: Switching to All roles restores unrelated users too.
      await test.step("4. Reset role filter", async () => {
        await filter(page).selectOption("");
        await expectResults(page, data);
      });
    });
  }

  test("combined search, role switching, clearing, and Clear filters stay consistent", async ({ page, data }) => {
    // Procedure 3: Keep search active while moving through all role options.
    await test.step("3. Combine a full-email search with every role", async () => {
      const user = sample(data);
      await filter(page).selectOption(user.role);
      await search(page).fill(user.email);
      for (const option of OPTIONS) {
        await filter(page).selectOption(option.value);
        await expect.poll(async () => await search(page).inputValue() === user.email).toBe(true);
        await expectResults(page, data, user.email, option.value);
      }
      await filter(page).selectOption(user.role);
      await search(page).fill("");
      await expect(filter(page)).toHaveValue(user.role);
      await expectResults(page, data, "", user.role);
    });
    // Procedure 4: Empty-result reset must clear both active controls.
    await test.step("4. Reset both controls from the empty state", async () => {
      const query = "qa-no-match-zxq987@example.invalid";
      expect(data.users.some(user => normalize(user.email).includes(query)), "No-match test data is absent").toBe(false);
      await search(page).fill(query);
      await expectResults(page, data, query, await filter(page).inputValue());
      await directory(page).getByRole("button", { name: "Clear filters", exact: true }).click();
      await expect(search(page)).toHaveValue("");
      await expect(filter(page)).toHaveValue("");
      await expectResults(page, data);
    });
  });

  test("rapid search changes display only the final matching results", async ({ page, data }) => {
    // Procedure 3: Change values without waiting for intermediate result sets.
    await test.step("3. Verify the final search wins", async () => {
      const user = sample(data);
      for (const value of ["qa-no-match-zxq987@example.invalid", user.email.slice(0, 3), "!@#", user.email]) await search(page).fill(value);
      await expect.poll(async () => await search(page).inputValue() === user.email).toBe(true);
      await expectResults(page, data, user.email);
    });
  });

  test("changing search and role resets an available second page", async ({ page, data }, info) => {
    // Procedure 3: Do not create users to manufacture pagination coverage.
    await test.step("3. Check whether another page is available", async () => {
      await expectResults(page, data);
      const next = directory(page).getByRole("button", { name: "Next page", exact: true });
      test.skip(!await next.isEnabled(), `Test-data limitation: ${data.total} users fit on one page; second-page reset cannot be exercised.`);
      await next.click();
      await expectResults(page, data, "", "", 2);
    });
    // Procedure 4: Each filtering control should reset pagination independently.
    await test.step("4. Verify first-page resets", async () => {
      const user = sample(data);
      await search(page).fill(user.email);
      await expectResults(page, data, user.email);
      await search(page).fill("");
      await expectResults(page, data);
      await directory(page).getByRole("button", { name: "Next page", exact: true }).click();
      await expectResults(page, data, "", "", 2);
      await filter(page).selectOption(user.role);
      await expectResults(page, data, "", user.role);
      info.annotations.push({ type: "pagination", description: "Both search and role filtering reset the second page." });
    });
  });
});

test.afterEach(async ({ page }, info) => {
  console.info("[Users search result]", JSON.stringify({ scenario: info.title, status: info.status }));
  if (info.status === info.expectedStatus || page.isClosed()) return;
  try {
    await info.attach("masked-failure-screenshot", { body: await page.screenshot({ fullPage: true, animations: "disabled", timeout: 5000, mask: [page.locator("input,tbody"), page.getByRole("menu")] }), contentType: "image/png" });
  } catch { console.info("Failure screenshot unavailable; preserving the original error."); }
});
