import { expect, test, type Locator, type Request } from "@playwright/test";

const APP = "https://cdb.dev.ckt.ph";
const TARGET_ID = "9";
const TARGET_ROLE = "staff";
const UPDATE_PATH = `/api/users/${TARGET_ID}`;
type User = { id: string; email: string; role: string; created_at: string };
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
test.use({ trace: "off", video: "off", screenshot: "off" });

function sanitized(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitized);
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitized(item)]));
  return typeof value === "string" ? "[redacted]" : value;
}

async function visibleRows(rows: Locator) {
  return rows.evaluateAll(elements => elements.map(row => {
    const cells = row.querySelectorAll("td");
    return { email: cells[0]?.textContent?.trim(), role: cells[1]?.textContent?.trim(),
      createdAt: Date.parse(cells[2]?.querySelector("time")?.getAttribute("datetime") ?? "") };
  }));
}

test.describe("Users PUT API and UI consistency", () => {
  test("update QA user 9 from Viewer to Staff while preserving unrelated data", async ({ page }, info) => {
    const main = page.getByRole("main");
    const directory = main.getByRole("region", { name: "User directory", exact: true });
    const rows = directory.locator("tbody tr");
    const stat = (label: string) => main.locator(".stat-card").filter({ has: page.getByText(label, { exact: true }) }).locator("strong");
    let original: User;
    let users: User[] = [];
    let beforeRows: Awaited<ReturnType<typeof visibleRows>> = [];
    let counts = { total: 0, admins: 0, roles: 0 };
    let expectedRoles = 0;
    let updateCount = 0;
    let observedStatus: number | undefined;
    const results: { procedure: string; status: string }[] = [];
    const step = async (name: string, action: () => Promise<void>) => {
      const row = { procedure: name, status: "FAIL" };
      results.push(row);
      await test.step(name, action);
      row.status = "PASS";
    };
    const observe = (request: Request) => {
      const url = new URL(request.url());
      if (url.origin === APP && url.pathname === UPDATE_PATH && ["PUT", "PATCH"].includes(request.method())) updateCount++;
    };
    page.on("request", observe);
    const targetRow = () => rows.filter({ has: page.getByRole("cell", { name: original.email, exact: true }) });

    try {
      // Procedure 1: Authenticate and identify the specific existing QA Viewer.
      await step("1. Sign in and verify QA user ID 9", async () => {
        const username = process.env.QACDB_USERNAME, password = process.env.QACDB_PASSWORD;
        if (!username || !password) throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in .env.");
        await page.goto(APP + "/login", { waitUntil: "load" });
        await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
        await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
        await page.getByRole("button", { name: "Log in", exact: true }).click();
        await expect(page).toHaveURL(APP + "/dashboard");
        // Navigation metadata identifies users; this suite does not validate GET APIs.
        const metadata = page.waitForResponse(response => {
          const url = new URL(response.url());
          return response.request().method() === "GET" && url.origin === APP && url.pathname === "/api/users" && url.searchParams.get("q") === "";
        }).then(response => response.json());
        const [, data] = await Promise.all([
          page.getByRole("navigation", { name: "Main navigation", exact: true }).getByRole("link", { name: "Users", exact: true }).click(), metadata,
        ]);
        if (!isRecord(data) || !Array.isArray(data.users)) throw new Error("Cannot safely identify the existing QA users.");
        users = data.users.filter(isRecord).map(user => {
          for (const key of ["id", "email", "role", "created_at"]) if (typeof user[key] !== "string") throw new Error("User identification metadata is incomplete.");
          return user as User;
        });
        const target = users.find(user => user.id === TARGET_ID);
        if (!target || !target.email.startsWith("qa-user-") || !target.email.endsWith("@example.com") || target.role !== "viewer") throw new Error("Precondition failed: ID 9 must still be the intended QA Viewer. Do not resubmit or select another user.");
        if (target.email.toLowerCase() === username.toLowerCase()) throw new Error("The signed-in user must not be the update target.");
        if (users.find(user => user.id === "10")?.role !== "admin") throw new Error("Precondition failed: QA Admin ID 10 must still be an administrator.");
        original = target;
        if (!Number.isFinite(Date.parse(original.created_at))) throw new Error("The original creation timestamp is invalid.");
        await expect(directory).toBeVisible();
        await expect(targetRow()).toHaveCount(1);
        await expect(targetRow().getByRole("cell").nth(1)).toHaveText("Viewer");
        for (const [label, key] of [["Total users", "total"], ["Administrators", "admins"], ["Roles", "roles"]] as const) {
          await expect(stat(label)).toHaveText(/^[\d,]+$/);
          counts[key] = Number((await stat(label).innerText()).replaceAll(",", ""));
        }
        expectedRoles = new Set(users.map(user => user.id === TARGET_ID ? TARGET_ROLE : user.role)).size;
        beforeRows = await visibleRows(rows);
        await info.attach("original-user-redacted", { body: JSON.stringify({ targetId: TARGET_ID, original: sanitized(original), counts }), contentType: "application/json" });
      });

      const dialog = page.getByRole("dialog", { name: "Edit user", exact: true });
      // Procedure 2: Verify immutable email and change only the editable role.
      await step("2. Inspect original fields and select Staff", async () => {
        await targetRow().getByRole("button").filter({ hasText: /^Edit$/ }).click();
        const email = dialog.getByRole("textbox", { name: "Email", exact: true });
        const role = dialog.getByRole("combobox", { name: "Role", exact: true });
        await expect(dialog).toBeVisible();
        await expect(email).toBeVisible();
        await expect(email).toHaveJSProperty("readOnly", true);
        await expect.poll(async () => await email.inputValue() === original.email, { message: "Read-only email matches the original QA account" }).toBe(true);
        await expect(role).toBeEnabled();
        await expect(role).toHaveValue(original.role);
        await role.selectOption(TARGET_ROLE);
        await expect(role).toHaveValue(TARGET_ROLE);
        await expect(dialog.getByRole("button", { name: "Save changes", exact: true })).toBeEnabled();
      });

      // Procedure 3: Capture and validate the one UI-triggered role update.
      await step("3. Save once and validate the Users PUT response", async () => {
        const pending = page.waitForResponse(response => {
          const url = new URL(response.url());
          return url.origin === APP && url.pathname === UPDATE_PATH && ["PUT", "PATCH"].includes(response.request().method());
        }).then(async response => ({ response, bytes: await response.body() }));
        const [, { response, bytes }] = await Promise.all([
          dialog.getByRole("button", { name: "Save changes", exact: true }).click(), pending,
        ]);
        const request = response.request();
        const payload: unknown = request.postDataJSON();
        const contentType = response.headers()["content-type"] ?? "";
        const body: unknown = bytes.length && /application\/json/i.test(contentType) ? JSON.parse(bytes.toString("utf8")) : null;
        observedStatus = response.status();
        const evidence = { scenario: info.title, recordId: TARGET_ID, method: request.method(), endpoint: APP + UPDATE_PATH,
          requestContentType: request.headers()["content-type"], original: sanitized(original), expected: { role: TARGET_ROLE }, payload: sanitized(payload),
          status: observedStatus, responseContentType: contentType, body: sanitized(body) };
        console.info("[Users PUT]", JSON.stringify(evidence));
        await info.attach("sanitized-put-evidence", { body: JSON.stringify(evidence, null, 2), contentType: "application/json" });
        expect(request.method(), "MCP inspection established PUT").toBe("PUT");
        expect(new URL(response.url()).origin + new URL(response.url()).pathname).toBe(APP + UPDATE_PATH);
        expect(request.headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
        expect(payload).toEqual({ role: TARGET_ROLE });
        // HTTP 200 and this four-field record were observed in the staging run.
        expect(response.ok(), "The update must succeed").toBe(true);
        expect(observedStatus, "Match the observed Users PUT baseline").toBe(200);
        if (response.status() !== 204) {
          expect(contentType).toMatch(/^application\/json(?:;|$)/i);
          if (!isRecord(body)) throw new Error("Inspect the captured update response shape without submitting again.");
          expect(Object.keys(body).sort()).toEqual(["created_at", "email", "id", "role"]);
          expect(body.id).toBe(TARGET_ID);
          expect(body.email === original.email, "Email remains unchanged").toBe(true);
          expect(body.role).toBe(TARGET_ROLE);
          expect(typeof body.created_at).toBe("string");
          expect(Date.parse(String(body.created_at))).toBe(Date.parse(original.created_at));
          expect(Object.keys(body).some(key => /password|token|secret/i.test(key)), "Update response must not expose credentials").toBe(false);
        } else {
          expect(bytes.length).toBe(0);
        }
        expect(updateCount).toBe(1);
      });

      // Procedure 4: Verify changed role, preserved rows, and unchanged totals.
      await step("4. Compare updated and unchanged UI data", async () => {
        await expect(dialog).toBeHidden();
        await expect(targetRow()).toHaveCount(1);
        await expect(targetRow().getByRole("cell").nth(1)).toHaveText("Staff");
        await expect.poll(async () => Date.parse(await targetRow().locator("time").getAttribute("datetime") ?? "")).toBe(Date.parse(original.created_at));
        await expect(stat("Total users")).toHaveText(counts.total.toLocaleString("en-US"));
        await expect(stat("Administrators")).toHaveText(counts.admins.toLocaleString("en-US"));
        await expect(stat("Roles")).toHaveText(String(expectedRoles));
        await expect.poll(async () => {
          const current = await visibleRows(rows);
          return current.length === beforeRows.length && beforeRows.every(before => {
            const after = current.find(item => item.email === before.email);
            return !!after && after.createdAt === before.createdAt && after.role === (before.email === original.email ? "Staff" : before.role);
          });
        }, { message: "Other visible users retain their email, role, and creation time" }).toBe(true);
        await expect(page.getByText(`${original.email} updated successfully.`, { exact: true })).toBeVisible();
        const messages = (await page.locator('[role="status"], [role="alert"]').allTextContents()).map(text => text.trim()).filter(Boolean)
          .map(text => text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email redacted]"));
        await info.attach("notification-observation", { body: JSON.stringify({ messages, exactNotificationAssertion: "PASS" }), contentType: "application/json" });
        console.info("[Users PUT notification]", JSON.stringify({ messages }));
        const comparison = [
          { field: "ID", before: TARGET_ID, expected: TARGET_ID, actual: TARGET_ID, status: "PASS" },
          { field: "Email", before: "[redacted]", expected: "Unchanged", actual: "Unchanged", status: "PASS" },
          { field: "Role", before: original.role, expected: TARGET_ROLE, actual: TARGET_ROLE, status: "PASS" },
          { field: "Creation timestamp", before: "[redacted]", expected: "Same instant", actual: "Same instant", status: "PASS" },
        ];
        await info.attach("before-and-after", { body: JSON.stringify(comparison, null, 2), contentType: "application/json" });
      });

      // Procedure 5: Reload and reopen Edit to prove role and immutable fields persist.
      await step("5. Verify persistence after reload", async () => {
        await page.reload();
        await expect(targetRow()).toHaveCount(1);
        await expect(targetRow().getByRole("cell").nth(1)).toHaveText("Staff");
        await expect.poll(async () => Date.parse(await targetRow().locator("time").getAttribute("datetime") ?? "")).toBe(Date.parse(original.created_at));
        await targetRow().getByRole("button").filter({ hasText: /^Edit$/ }).click();
        await expect(dialog.getByRole("combobox", { name: "Role", exact: true })).toHaveValue(TARGET_ROLE);
        const email = dialog.getByRole("textbox", { name: "Email", exact: true });
        await expect(email).toHaveJSProperty("readOnly", true);
        await expect.poll(async () => await email.inputValue() === original.email).toBe(true);
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
        expect(updateCount).toBe(1);
        const result = { targetId: TARGET_ID, originalRole: original.role, updatedRole: TARGET_ROLE, status: observedStatus, updateCount,
          payloadValidation: "PASS", responseValidation: "PASS", unchangedFields: "PASS", otherVisibleUsers: "PASS", uiApiConsistency: "PASS", persistence: "PASS", restored: false };
        console.info("[Users PUT result]", JSON.stringify(result));
        await info.attach("users-put-result", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
      });
    } finally {
      page.off("request", observe);
      console.table(results);
      await info.attach("procedure-results", { body: JSON.stringify(results, null, 2), contentType: "application/json" });
      if (info.errors.length && !page.isClosed()) {
        try { await info.attach("masked-failure-screenshot", { body: await page.screenshot({ fullPage: true, animations: "disabled", timeout: 5000, mask: [page.locator("input,tbody")] }), contentType: "image/png" }); }
        catch { console.info("Failure screenshot unavailable; retaining the original failure."); }
      }
    }
  });
});
