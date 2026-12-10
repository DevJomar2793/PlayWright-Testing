import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Request } from "@playwright/test";

const APP = "https://cdb.dev.ckt.ph";
const ENDPOINT = "/api/users";
const ROLE = "viewer";
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
test.use({ trace: "off", video: "off", screenshot: "off" });

function sanitized(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitized);
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitized(item)]));
  return typeof value === "string" ? "[redacted]" : value;
}

async function countFrom(card: Locator): Promise<number> {
  await expect(card.locator("strong")).toHaveText(/^[\d,]+$/);
  return Number((await card.locator("strong").innerText()).replaceAll(",", ""));
}

test.describe("Users POST API and UI consistency", () => {
  const verificationPath = process.env.QACDB_USERS_POST_VERIFY_EXISTING;
  test(verificationPath ? "verify the retained QA Viewer without another POST" : "create one unique QA Viewer and verify its POST response and saved UI", async ({ page }, info) => {
    const retained = verificationPath ? JSON.parse(readFileSync(verificationPath, "utf8")) : null;
    if (retained && (!isRecord(retained.user) || retained.user.role !== ROLE || typeof retained.user.email !== "string" || !retained.user.email.startsWith("qa-user-") || !isRecord(retained.baseline) || !Array.isArray(retained.representedRoles))) throw new Error("Verification evidence must identify the already created QA Viewer and original summary counts.");
    const email: string = retained ? retained.user.email : `qa-user-${Date.now()}-${randomUUID().slice(0, 8)}@example.com`;
    const password = process.env.QACDB_NEW_USER_PASSWORD;
    if (!password || password.length < 8) throw new Error("QACDB_NEW_USER_PASSWORD must contain at least eight characters; the dedicated config generates one when unset.");
    const main = page.getByRole("main");
    const directory = main.getByRole("region", { name: "User directory", exact: true });
    const stat = (label: string) => main.locator(".stat-card").filter({ has: page.getByText(label, { exact: true }) });
    const row = directory.locator("tbody tr").filter({ has: page.getByRole("cell", { name: email, exact: true }) });
    let baseline = { total: 0, admins: 0, roles: 0 };
    let representedRoles: string[] = [];
    let originalIds: string[] = [];
    let created: Record<string, unknown> = retained?.user ?? {};
    let postCount = 0;
    let observedStatus: number | undefined = retained?.observedStatus;
    let notificationCount = 0;
    const observe = (request: Request) => {
      const url = new URL(request.url());
      if (url.origin === APP && url.pathname === ENDPOINT && request.method() === "POST") postCount++;
    };
    page.on("request", observe);

    try {
      // Procedure 1: Follow existing authentication and Users navigation.
      await test.step("1. Sign in and capture Users preconditions", async () => {
        const username = process.env.QACDB_USERNAME, loginPassword = process.env.QACDB_PASSWORD;
        if (!username || !loginPassword) throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in .env.");
        await page.goto(APP + "/login", { waitUntil: "load" });
        await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
        await page.getByRole("textbox", { name: "Password", exact: true }).fill(loginPassword);
        await page.getByRole("button", { name: "Log in", exact: true }).click();
        await expect(page).toHaveURL(APP + "/dashboard");
        // Reuse navigation metadata for preconditions only; no GET API validation.
        const metadata = page.waitForResponse(response => {
          const url = new URL(response.url());
          return response.request().method() === "GET" && url.origin === APP && url.pathname === ENDPOINT && url.searchParams.get("q") === "";
        }).then(response => response.json());
        const [, data] = await Promise.all([
          page.getByRole("navigation", { name: "Main navigation", exact: true }).getByRole("link", { name: "Users", exact: true }).click(), metadata,
        ]);
        if (!isRecord(data) || !Array.isArray(data.roles) || !Array.isArray(data.users)) throw new Error("Cannot capture the existing QA user metadata safely.");
        representedRoles = retained ? retained.representedRoles : data.roles.filter((role): role is string => typeof role === "string");
        originalIds = data.users.filter(isRecord).map(user => String(user.id));
        baseline = retained ? retained.baseline : { total: await countFrom(stat("Total users")), admins: await countFrom(stat("Administrators")), roles: await countFrom(stat("Roles")) };
        await expect(directory.getByRole("textbox", { name: "Search users", exact: true })).toHaveValue("");
        await expect(row).toHaveCount(retained ? 1 : 0);
        if (retained) {
          if (!data.users.some(user => isRecord(user) && user.id === created.id && user.email === email && user.role === ROLE)) throw new Error("The retained QA ID, email, and role must still match.");
          info.annotations.push({ type: "verification-only", description: "Creation and POST validation completed in the original report; this run sends no Users POST." });
        }
        await info.attach("before-creation-counts", { body: JSON.stringify(baseline), contentType: "application/json" });
      });

      // Procedure 2: Enter unique QA data and the explicitly selected Viewer role.
      const dialog = page.getByRole("dialog", { name: "Add user", exact: true });
      await test.step("2. Fill and verify the Add user form", async () => {
        if (retained) return;
        await page.getByRole("button", { name: "Add user", exact: true }).click();
        await expect(dialog).toBeVisible();
        const emailInput = dialog.getByRole("textbox", { name: "Email", exact: true });
        const passwordInput = dialog.getByRole("textbox", { name: "Password", exact: true });
        const role = dialog.getByRole("combobox", { name: "Role", exact: true });
        for (const field of [emailInput, passwordInput, role]) {
          await expect(field).toBeVisible();
          await expect(field).toBeEnabled();
          await expect(field).toHaveAttribute("required", "");
        }
        await expect(emailInput).toHaveAttribute("type", "email");
        await expect(passwordInput).toHaveAttribute("minlength", "8");
        await emailInput.fill(email);
        await passwordInput.fill(password);
        await role.selectOption(ROLE);
        await expect(emailInput).toHaveValue(email);
        await expect.poll(async () => await passwordInput.inputValue() === password, { message: "Password matches the private test value" }).toBe(true);
        await expect(role).toHaveValue(ROLE);
        await expect(dialog.getByRole("button", { name: "Add user", exact: true })).toBeEnabled();
      });

      // Procedure 3: Submit once and buffer the actual POST body immediately.
      await test.step("3. Submit Add user and validate the POST request and response", async () => {
        if (retained) return;
        const pending = page.waitForResponse(response => {
          const url = new URL(response.url());
          if (response.request().method() !== "POST" || url.origin !== APP || url.pathname !== ENDPOINT) return false;
          const payload: unknown = response.request().postDataJSON();
          return isRecord(payload) && payload.email === email;
        }).then(async response => ({ response, bytes: await response.body() }));
        const [, { response, bytes }] = await Promise.all([
          dialog.getByRole("button", { name: "Add user", exact: true }).click(), pending,
        ]);
        observedStatus = response.status();
        const request = response.request();
        const payload: unknown = request.postDataJSON();
        const contentType = response.headers()["content-type"] ?? "";
        const body: unknown = bytes.length && /application\/json/i.test(contentType) ? JSON.parse(bytes.toString("utf8")) : null;
        const evidence = { method: request.method(), endpoint: APP + ENDPOINT, requestContentType: request.headers()["content-type"], payload: sanitized(payload), status: observedStatus, responseContentType: contentType, body: sanitized(body), createdRecordId: isRecord(body) ? body.id : undefined };
        console.info("[Users POST]", JSON.stringify(evidence));
        await info.attach("sanitized-post-evidence", { body: JSON.stringify(evidence, null, 2), contentType: "application/json" });
        expect(request.method()).toBe("POST");
        expect(new URL(response.url()).origin + new URL(response.url()).pathname).toBe(APP + ENDPOINT);
        expect(request.headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
        expect(isRecord(payload) && Object.keys(payload).sort().join(",") === "email,password,role", "POST has the three observed fields").toBe(true);
        expect(isRecord(payload) && payload.email === email && payload.password === password && payload.role === ROLE, "Payload matches the private submitted values").toBe(true);
        // HTTP 201 and this record shape were observed in the single creation.
        expect(response.ok(), "Creation must succeed before validating the returned user").toBe(true);
        expect(observedStatus, "Match the observed Users creation baseline").toBe(201);
        expect(contentType).toMatch(/^application\/json(?:;|$)/i);
        if (!isRecord(body)) throw new Error("User creation did not return a JSON record; inspect the sanitized evidence without resubmitting.");
        expect(Object.keys(body).sort()).toEqual(["created_at", "email", "id", "role"]);
        for (const key of ["id", "email", "role", "created_at"]) expect(typeof body[key] === "string" && String(body[key]).length > 0, `Returned ${key} must be a nonempty string`).toBe(true);
        expect(body.email === email && body.role === ROLE, "Returned email and role match the form").toBe(true);
        expect(Number.isFinite(Date.parse(String(body.created_at))), "Server creation timestamp is valid").toBe(true);
        expect(originalIds.includes(String(body.id)), "Creation returns a new user ID").toBe(false);
        expect(Object.keys(body).some(key => /password|token|secret/i.test(key)), "The response must not disclose credentials").toBe(false);
        created = body;
        await info.attach("created-qa-user", { body: JSON.stringify({ id: body.id, email, role: ROLE, created_at: body.created_at }), contentType: "application/json" });
      });

      // Procedure 4: Check the saved row and before/after summaries.
      await test.step("4. Verify the created Viewer and summary counts", async () => {
        await expect(dialog).toBeHidden();
        await expect(row).toHaveCount(1);
        const cells = row.getByRole("cell");
        await expect(cells.nth(0)).toHaveText(email);
        await expect(cells.nth(1)).toHaveText("Viewer");
        await expect.poll(async () => Date.parse(await cells.nth(2).locator("time").getAttribute("datetime") ?? ""), { message: "UI creation time represents the same instant as the POST response" }).toBe(Date.parse(String(created.created_at)));
        const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" }).format(new Date(String(created.created_at)));
        await expect(cells.nth(2).locator("time")).toHaveText(date);
        await expect(stat("Total users").locator("strong")).toHaveText((baseline.total + 1).toLocaleString("en-US"));
        await expect(stat("Administrators").locator("strong")).toHaveText(baseline.admins.toLocaleString("en-US"));
        await expect(stat("Roles").locator("strong")).toHaveText(String(new Set([...representedRoles, ROLE]).size));
        const notifications = await page.locator('[role="status"], [role="alert"]').allTextContents();
        notificationCount = notifications.filter(text => text.trim()).length;
        await info.attach("notification-observation", { body: JSON.stringify({ observed: sanitized(notifications), dedicatedNotificationAssertion: "Not established; dialog closure and saved row verified" }), contentType: "application/json" });
        expect(postCount, "Send one creation POST, or none when verifying an existing record").toBe(retained ? 0 : 1);
      });

      // Procedure 5: Verify persistence through reload without another creation.
      await test.step("5. Reload and verify the retained QA account", async () => {
        await page.reload();
        await expect(row).toHaveCount(1);
        await expect(row.getByRole("cell").nth(1)).toHaveText("Viewer");
        await expect.poll(async () => Date.parse(await row.locator("time").getAttribute("datetime") ?? ""), { message: "Reload preserves the creation instant despite UTC formatting changes" }).toBe(Date.parse(String(created.created_at)));
        await expect(stat("Total users").locator("strong")).toHaveText((baseline.total + 1).toLocaleString("en-US"));
        expect(postCount).toBe(retained ? 0 : 1);
        const result = { createdRecordId: created.id, email, role: ROLE, status: observedStatus, postCount, baseline, finalTotal: baseline.total + 1, payloadValidation: retained ? "Validated in original creation run" : "PASS", responseValidation: retained ? "Validated in original creation run" : "PASS", verificationOnly: !!retained, uiApiConsistency: "PASS", persistence: "PASS", notificationCount, cleanupPerformed: false };
        console.info("[Users POST result]", JSON.stringify(result));
        await info.attach("users-post-result", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
      });
    } finally {
      page.off("request", observe);
      if (info.errors.length && !page.isClosed()) {
        try {
          await info.attach("masked-failure-screenshot", { body: await page.screenshot({ fullPage: true, animations: "disabled", timeout: 5000, mask: [page.locator("input,tbody")] }), contentType: "image/png" });
        } catch { console.info("Failure screenshot unavailable; keeping the original failure."); }
      }
    }
  });
});
