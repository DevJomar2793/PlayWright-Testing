import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

const APP = "https://cdb.dev.ckt.ph";
const STAFF_ID = "9";
const VIEWER_ID = "11";
const PASSWORD_PATH = `/api/users/${STAFF_ID}/password`;
const DENIED_PATH = `/api/users/${VIEWER_ID}/password`;
const NEW_PASSWORD = process.env.QACDB_SET_PASSWORD_NEW_PASSWORD!;
const WRONG_PASSWORD = process.env.QACDB_SET_PASSWORD_WRONG_PASSWORD!;
const DENIED_PASSWORD = process.env.QACDB_SET_PASSWORD_DENIED_PASSWORD!;
const SHORT_PASSWORD = process.env.QACDB_SET_PASSWORD_SHORT_PASSWORD!;
const VERIFY_EXISTING = process.env.QACDB_SET_PASSWORD_VERIFY_EXISTING === "1";
type User = { id: string; email: string; role: string; created_at: string };
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
let originals: User[] = [];
let staff: User;
let viewer: User;

test.use({ trace: "off", video: "off", screenshot: "off" });

function sanitized(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitized);
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitized(item)]));
  return typeof value === "string" ? "[redacted]" : value;
}

async function evidence(info: TestInfo, name: string, value: unknown) {
  const safe = sanitized(value);
  await info.attach(name, { body: JSON.stringify(safe, null, 2), contentType: "application/json" });
}

function stopOnLockout(status: number) {
  if ([423, 429].includes(status)) throw new Error("Lockout or rate limiting observed. Stop the serial suite without further login attempts.");
}

// Write credentials locally, never into test attachments or console output.
function saveCredentials(prefix: string, email: string, password: string) {
  const path = resolve(__dirname, "../../..", ".env");
  let source = readFileSync(path, "utf8");
  for (const [key, value] of [[`${prefix}_EMAIL`, email], [`${prefix}_PASSWORD`, password]]) {
    const line = `${key}=${JSON.stringify(value)}`;
    const pattern = new RegExp(`^${key}=.*$`, "m");
    source = pattern.test(source) ? source.replace(pattern, () => line) : source.trimEnd() + "\n" + line + "\n";
  }
  writeFileSync(path, source, { mode: 0o600 });
}

async function login(page: Page, info: TestInfo, email: string, password: string, expectedStatus: 200 | 401, onAccepted?: () => void) {
  await page.goto(APP + "/login", { waitUntil: "load" });
  await page.getByRole("textbox", { name: "Email address", exact: true }).fill(email);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  const pending = page.waitForResponse(response => response.request().method() === "POST" && response.url() === APP + "/api/session/login")
    .then(async response => ({ response, bytes: await response.body() }));
  const [, { response, bytes }] = await Promise.all([
    page.getByRole("button", { name: "Log in", exact: true }).click(), pending,
  ]);
  stopOnLockout(response.status());
  const contentType = response.headers()["content-type"] ?? "";
  const body: unknown = bytes.length && /application\/json/i.test(contentType) ? JSON.parse(bytes.toString("utf8")) : null;
  if (response.status() === 200) onAccepted?.();
  await evidence(info, "login-response", { status: response.status(), body });
  expect(response.status(), "Match the established CDB login baseline").toBe(expectedStatus);
  expect(contentType).toMatch(/^application\/json(?:;|$)/i);
  if (expectedStatus === 401) {
    expect(isRecord(body) && body.detail === "Incorrect email or password.", "Incorrect credentials receive the observed error").toBe(true);
    await expect(page).toHaveURL(APP + "/login");
    await expect(page.locator("form").getByRole("alert")).toHaveText("Incorrect email or password.");
    expect((await page.context().cookies(APP)).some(cookie => cookie.name === "mailing_session" && !!cookie.value), "Rejected login has no authenticated session").toBe(false);
    return null;
  }
  if (!isRecord(body) || body.active !== true || !isRecord(body.profile)) throw new Error("Successful login must establish the expected active profile.");
  expect(body.profile.email === email, "Authenticated profile belongs to the selected QA account").toBe(true);
  await expect(page).toHaveURL(APP + "/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  expect((await page.context().cookies(APP)).some(cookie => cookie.name === "mailing_session" && !!cookie.value), "Successful login establishes a session").toBe(true);
  return body.profile;
}

async function adminLogin(page: Page, info: TestInfo) {
  const email = process.env.QACDB_USERNAME, password = process.env.QACDB_PASSWORD;
  if (!email || !password) throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in .env.");
  const profile = await login(page, info, email, password, 200);
  expect(profile?.role).toBe("admin");
  expect([STAFF_ID, VIEWER_ID].includes(String(profile?.id)), "Admin actor differs from both target users").toBe(false);
}

async function openUsers(page: Page, info: TestInfo, reload = false): Promise<User[]> {
  const pending = page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === "GET" && url.origin === APP && url.pathname === "/api/users" && url.searchParams.get("q") === "";
  }).then(async response => ({ response, bytes: await response.body() }));
  const [, { response, bytes }] = await Promise.all([
    reload ? page.reload({ waitUntil: "domcontentloaded" }) : page.getByRole("navigation", { name: "Main navigation", exact: true }).getByRole("link", { name: "Users", exact: true }).click(), pending,
  ]);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
  const body: unknown = JSON.parse(bytes.toString("utf8"));
  await evidence(info, "users-get-redacted", body);
  if (!isRecord(body) || !Array.isArray(body.users)) throw new Error("Test-data precondition: Users GET must contain user records.");
  const users = body.users.map(raw => {
    if (!isRecord(raw)) throw new Error("User record must be an object.");
    for (const key of ["id", "email", "role", "created_at"]) expect(typeof raw[key] === "string").toBe(true);
    if (Object.hasOwn(raw, "password")) expect(raw.password === "" || raw.password === null, "GET must not expose a password value").toBe(true);
    expect(Number.isFinite(Date.parse(String(raw.created_at)))).toBe(true);
    return raw as User;
  });
  const target = users.find(user => user.id === STAFF_ID), other = users.find(user => user.id === VIEWER_ID);
  if (!target || !other || target.role !== "staff" || other.role !== "viewer" ||
      ![target, other].every(user => user.email.startsWith("qa-user-") && user.email.endsWith("@example.com"))) {
    throw new Error("Test-data precondition: QA Staff ID 9 and QA Viewer ID 11 must exist with their expected roles.");
  }
  await expect(page.getByRole("region", { name: "User directory", exact: true })).toBeVisible();
  return users;
}

async function openPasswordForm(page: Page, info: TestInfo) {
  await adminLogin(page, info);
  const current = await openUsers(page, info);
  expect(current.find(user => user.id === STAFF_ID)?.email === staff.email, "Selected QA identity is unchanged").toBe(true);
  const row = page.getByRole("region", { name: "User directory", exact: true }).locator("tbody tr")
    .filter({ has: page.getByRole("cell", { name: staff.email, exact: true }) });
  await row.getByRole("button").filter({ hasText: /^Password$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Change password", exact: true });
  await expect(dialog).toBeVisible();
  return { dialog, first: dialog.getByRole("textbox", { name: "New password", exact: true }),
    confirm: dialog.getByRole("textbox", { name: "Confirm new password", exact: true }),
    submit: dialog.getByRole("button", { name: "Update password", exact: true }) };
}

function countPasswordRequests(page: Page) {
  let count = 0;
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.origin === APP && url.pathname === PASSWORD_PATH && ["PUT", "PATCH"].includes(request.method())) count++;
  });
  return () => count;
}

test.describe("Admin sets a new password for an existing QA user", () => {
  test.describe.configure({ mode: "serial", retries: 0 });

  test.beforeAll(async ({ browser }, info) => {
    info.annotations.push({ type: "scenario-override", description: "User selected resetting existing QA Staff ID 9 rather than provisioning a passwordless account. API omission of password state is N/A, not evidence of a blank password." });
    const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-US", timezoneId: "Asia/Manila" });
    try {
      const page = await context.newPage();
      await adminLogin(page, info);
      originals = await openUsers(page, info);
      staff = originals.find(user => user.id === STAFF_ID)!;
      viewer = originals.find(user => user.id === VIEWER_ID)!;
      if (VERIFY_EXISTING) expect(staff.email === process.env.QACDB_QA_STAFF_EMAIL, "Saved credentials belong to the selected QA Staff").toBe(true);
      await evidence(info, "initial-account-state", { scenario: "Existing-account reset", staff, viewer, passwordlessPrecondition: "User replaced with reset scenario", passwordStateCheck: "N/A when omitted by GET" });
    } finally { await context.close(); }
  });

  test("TC-01 Empty passwords are rejected without an update request", async ({ page }, info) => {
    // Procedure 1: Open the Admin password form and submit both fields empty.
    await test.step("1. Verify required fields prevent submission", async () => {
      const count = countPasswordRequests(page);
      const { dialog, first, confirm, submit } = await openPasswordForm(page, info);
      await submit.click();
      for (const input of [first, confirm]) {
        await expect(input).toHaveAttribute("required", "");
        expect(await input.evaluate((e: HTMLInputElement) => e.validity.valueMissing)).toBe(true);
      }
      await expect(dialog).toBeVisible();
      expect(count()).toBe(0);
      await info.attach("required-validation", { body: JSON.stringify({ missingFields: 2, updateRequests: count() }), contentType: "application/json" });
    });
  });

  test("TC-02 Short passwords are rejected without an update request", async ({ page }, info) => {
    // Procedure 2: Enter matching seven-character passwords and verify native validity.
    await test.step("2. Verify the eight-character minimum", async () => {
      const count = countPasswordRequests(page);
      const { dialog, first, confirm, submit } = await openPasswordForm(page, info);
      await first.fill(SHORT_PASSWORD);
      await confirm.fill(SHORT_PASSWORD);
      await submit.click();
      for (const input of [first, confirm]) {
        await expect(input).toHaveAttribute("minlength", "8");
        await expect(input).toHaveAttribute("maxlength", "1024");
        expect(await input.evaluate((e: HTMLInputElement) => e.validity.tooShort && e.validationMessage.length > 0)).toBe(true);
      }
      await expect(dialog).toBeVisible();
      expect(count()).toBe(0);
    });
  });

  test("TC-03 Mismatched confirmation is rejected without an update request", async ({ page }, info) => {
    // Procedure 3: Use two valid-length but distinct secret values.
    await test.step("3. Verify confirmation mismatch handling", async () => {
      const count = countPasswordRequests(page);
      const { dialog, first, confirm, submit } = await openPasswordForm(page, info);
      await first.fill(NEW_PASSWORD);
      await confirm.fill(WRONG_PASSWORD);
      await submit.click();
      await expect(dialog.getByText("New password and confirmation do not match.", { exact: true })).toBeVisible();
      expect(count()).toBe(0);
    });
  });

  test("TC-04 Admin resets Staff ID 9 and the new password authenticates", async ({ page }, info) => {
    const count = countPasswordRequests(page);
    if (VERIFY_EXISTING) {
      info.annotations.push({ type: "verification-only", description: "Resume after the recorded HTTP 200 update; do not submit another password change." });
      await adminLogin(page, info);
      await openUsers(page, info);
    } else {
      const form = await openPasswordForm(page, info);
      // Procedure 4: Submit exactly one valid password update and capture its response.
      await test.step("4. Set and validate the new password", async () => {
        await form.first.fill(NEW_PASSWORD);
        await form.confirm.fill(NEW_PASSWORD);
        const pending = page.waitForResponse(response => {
          const url = new URL(response.url());
          return url.origin === APP && url.pathname === PASSWORD_PATH && ["PUT", "PATCH"].includes(response.request().method());
        }).then(async response => ({ response, bytes: await response.body() }));
        const [, { response, bytes }] = await Promise.all([form.submit.click(), pending]);
        stopOnLockout(response.status());
        // Keep the accepted candidate available even if a later assertion fails.
        if (response.ok()) saveCredentials("QACDB_QA_STAFF", staff.email, NEW_PASSWORD);
        const contentType = response.headers()["content-type"] ?? "";
        const body: unknown = bytes.length && /application\/json/i.test(contentType) ? JSON.parse(bytes.toString("utf8")) : null;
        const request = response.request();
        const payload: unknown = request.postDataJSON();
        await evidence(info, "password-update-response", { method: request.method(), endpoint: PASSWORD_PATH, status: response.status(), contentType, body, passwordIncluded: isRecord(payload) && payload.new_password === NEW_PASSWORD });
        console.info("[Set password API]", JSON.stringify({ userId: STAFF_ID, method: request.method(), endpoint: PASSWORD_PATH, status: response.status(), response: sanitized(body) }));
        expect(request.method()).toBe("PUT");
        expect(request.headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
        expect(isRecord(payload) && Object.keys(payload).join(",") === "new_password" && payload.new_password === NEW_PASSWORD, "The private new password is the only request field").toBe(true);
        expect(response.ok(), "Admin password update succeeds").toBe(true);
        expect(response.status(), "Observed staging password-update status").toBe(200);
        expect(isRecord(body) && typeof body.message === "string" && body.message.length > 0, "Observed success response includes a message").toBe(true);
        if (response.status() === 204) expect(bytes.length).toBe(0);
        else expect(contentType).toMatch(/^application\/json(?:;|$)/i);
        expect(bytes.toString("utf8").includes(NEW_PASSWORD), "Response must not echo the plaintext password").toBe(false);
        if (isRecord(body)) for (const key of ["id", "user_id"]) if (Object.hasOwn(body, key)) expect(String(body[key])).toBe(STAFF_ID);
        await expect(form.dialog).toBeHidden();
        expect(count()).toBe(1);
      });
    }

    // Procedure 5: Reload via UI and preserve every user's non-password fields.
    await test.step("5. Verify non-password data remains unchanged", async () => {
      const after = await openUsers(page, info, true);
      expect(after.length).toBe(originals.length);
      expect(originals.every(before => {
        const found = after.find(user => user.id === before.id);
        return !!found && found.email === before.email && found.role === before.role && Date.parse(found.created_at) === Date.parse(before.created_at);
      }), "IDs, emails, roles, and creation instants remain unchanged").toBe(true);
    });

    // Procedure 6: Log out of Admin, then authenticate with Staff's new password.
    await test.step("6. Log out Admin and verify Staff application access", async () => {
      await page.getByRole("button", { name: "Admin account menu", exact: true }).click();
      await page.getByRole("menuitem", { name: "Logout", exact: true }).click();
      await expect(page).toHaveURL(APP + "/login");
      expect((await page.context().cookies(APP)).some(cookie => cookie.name === "mailing_session" && !!cookie.value)).toBe(false);
      const profile = await login(page, info, staff.email, NEW_PASSWORD, 200);
      expect(profile?.id).toBe(STAFF_ID);
      expect(profile?.role).toBe("staff");
      await info.attach("password-authentication-result", { body: JSON.stringify({ userId: STAFF_ID, adminLoggedOut: true, newPasswordAuthenticated: true, role: "staff", updateRequests: count(), credentialsLocation: ".env: QACDB_QA_STAFF_EMAIL / QACDB_QA_STAFF_PASSWORD" }), contentType: "application/json" });
    });
  });

  test("TC-05 Incorrect password cannot authenticate Staff ID 9", async ({ page }, info) => {
    // Procedure 7: Make one incorrect login attempt in a fresh unauthenticated context.
    await test.step("7. Verify incorrect-password rejection", async () => {
      await login(page, info, staff.email, WRONG_PASSWORD, 401);
    });
  });

  test("TC-06 Staff cannot set QA Viewer ID 11's password", async ({ page, browser }, info) => {
    // Procedure 8: Verify the authenticated non-Admin identity before the real denial check.
    await test.step("8. Verify denial for changing another QA user's password", async () => {
      const profile = await login(page, info, staff.email, NEW_PASSWORD, 200);
      expect(profile?.id).toBe(STAFF_ID);
      expect(profile?.role).toBe("staff");
      // Explicitly approved API negative test; use this Staff context's session cookies.
      const response = await page.context().request.put(APP + DENIED_PATH, { data: { new_password: DENIED_PASSWORD } });
      stopOnLockout(response.status());
      if (response.ok()) saveCredentials("QACDB_QA_VIEWER", viewer.email, DENIED_PASSWORD);
      const bytes = await response.body();
      const contentType = response.headers()["content-type"] ?? "";
      const body: unknown = bytes.length && /application\/json/i.test(contentType) ? JSON.parse(bytes.toString("utf8")) : null;
      await evidence(info, "unauthorized-password-response", { actorId: STAFF_ID, targetId: VIEWER_ID, method: "PUT", endpoint: DENIED_PATH, status: response.status(), contentType, body });
      console.info("[Unauthorized password API]", JSON.stringify({ actorId: STAFF_ID, targetId: VIEWER_ID, status: response.status(), body: sanitized(body) }));
      expect([401, 403].includes(response.status()), "An authenticated Staff user must receive an authorization denial, not success or a server error").toBe(true);
      expect(response.status(), "Observed staging authorization-denial status").toBe(403);
      expect(contentType).toMatch(/^application\/json(?:;|$)/i);
      expect(isRecord(body), "Authorization denial must include a JSON response").toBe(true);
      expect(isRecord(body) && typeof body.detail === "string" && body.detail.length > 0, "Observed denial response includes an error detail").toBe(true);
    });

    // Procedure 9: Prove the denied candidate was not installed on Viewer ID 11.
    await test.step("9. Verify Viewer rejects the unauthorized candidate password", async () => {
      const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-US", timezoneId: "Asia/Manila" });
      try {
        await login(await context.newPage(), info, viewer.email, DENIED_PASSWORD, 401,
          () => saveCredentials("QACDB_QA_VIEWER", viewer.email, DENIED_PASSWORD));
      } finally { await context.close(); }
    });
  });

  test.afterEach(async ({ page }, info) => {
    console.info("[Password test result]", JSON.stringify({ test: info.title, status: info.status }));
    if (info.status === info.expectedStatus || page.isClosed()) return;
    try {
      await info.attach("masked-failure-screenshot", { body: await page.screenshot({ fullPage: true, animations: "disabled", timeout: 5000, mask: [page.locator("input,tbody"), page.getByRole("menu")] }), contentType: "image/png" });
    } catch { console.info("Failure screenshot unavailable; preserving the original error."); }
  });
});
