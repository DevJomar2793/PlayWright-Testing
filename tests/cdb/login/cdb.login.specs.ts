import { expect, test, type Page } from "@playwright/test";

const APP_URL = process.env.CDB_BASE_URL || "https://cdb.dev.ckt.ph/";
const LOGIN_URL = new URL("/api/session/login", APP_URL).href;
const SESSION_URL = new URL("/api/session", APP_URL).href;
// Observed with Playwright MCP on 2026-12-09; this is a regression baseline.
const SESSION_COOKIE = "mailing_session";
const scenarios = [
  { id: "TC-01", name: "Valid credentials", user: "valid", password: "valid", status: 200, expected: "Successful login" },
  { id: "TC-02", name: "Invalid password", user: "valid", password: "wrong", status: 401, expected: "Login rejected", error: "Incorrect email or password." },
  { id: "TC-03", name: "Invalid username", user: "wrong", password: "valid", status: 401, expected: "Login rejected", error: "Incorrect email or password." },
  { id: "TC-04", name: "Invalid credentials", user: "wrong", password: "wrong", status: 401, expected: "Login rejected", error: "Incorrect email or password." },
  { id: "TC-05", name: "Empty username", user: "empty", password: "valid", status: null, expected: "Required email validation" },
  { id: "TC-06", name: "Empty password", user: "valid", password: "empty", status: null, expected: "Required password validation" },
  { id: "TC-07", name: "Empty credentials", user: "empty", password: "empty", status: null, expected: "Both required fields invalid" },
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitized(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitized);
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === "detail" && item === "Incorrect email or password." ? item : sanitized(item)]));
  return typeof value === "boolean" || value === null ? value : "[redacted]";
}

async function expectPath(page: Page, path: string) {
  // Never print a login URL, which could contain credentials after a native submission.
  await expect.poll(() => new URL(page.url()).pathname, { message: `Expected route ${path}` }).toBe(path);
}

function validateSession(body: unknown, active: boolean) {
  if (!isRecord(body)) throw new Error("Session response must be an object.");
  expect(body.active === active, "Session active flag must match the authentication outcome").toBe(true);
  if (!active) {
    expect(body.profile === null, "Inactive session must have a null profile").toBe(true);
    return;
  }
  if (!isRecord(body.profile)) throw new Error("Active session must contain a profile.");
  for (const key of ["id", "name", "email", "role", "created_at"]) {
    expect(typeof body.profile[key] === "string", `Profile ${key} must be a string`).toBe(true);
  }
  expect(body.profile.email === process.env.QACDB_USERNAME, "Profile must belong to the QA account").toBe(true);
}

test.use({ storageState: { cookies: [], origins: [] }, trace: "off", video: "off" });

test.describe("CDB login UI and API credential scenarios", () => {
  // Fresh contexts are supplied by Playwright. Stop on failure to limit invalid attempts.
  test.describe.configure({ mode: "serial", retries: 0 });

  for (const scenario of scenarios) {
    test(`${scenario.id} ${scenario.name}`, async ({ page, context }, testInfo) => {
      const report = {
        "Test Scenario": scenario.name,
        "Expected Result": scenario.expected,
        "Actual Result": "Not completed",
        "API Status": "N/A",
        Status: "FAIL",
      };
      let authentication = "Not established";
      try {
        // Procedure 1: Open Log in in a fresh browser context.
        await test.step("1. Open Log in in a fresh browser context", async () => {
          await page.goto(new URL("/login", APP_URL).href, { waitUntil: "load" });
          await expectPath(page, "/login");
          expect((await context.cookies(APP_URL)).some(cookie => cookie.name === SESSION_COOKIE), "Context must start unauthenticated").toBe(false);
        });

        const emailInput = page.getByRole("textbox", { name: "Email address", exact: true });
        const passwordInput = page.getByRole("textbox", { name: "Password", exact: true });
        const loginButton = page.getByRole("button", { name: "Log in", exact: true });
        const form = page.locator("form").filter({ has: emailInput });
        const validUser = process.env.QACDB_USERNAME;
        const validPassword = process.env.QACDB_PASSWORD;
        const wrongUser = process.env.QACDB_WRONG_USERNAME;
        const wrongPassword = process.env.QACDB_WRONG_PASSWORD;
        if (!validUser || !validPassword || !wrongUser || !wrongPassword) {
          throw new Error("Set all four QACDB valid and wrong credential variables in the root .env file.");
        }
        expect(validUser !== wrongUser && validPassword !== wrongPassword, "Wrong credentials must differ from valid credentials").toBe(true);
        const email = scenario.user === "empty" ? "" : scenario.user === "valid" ? validUser : wrongUser;
        const password = scenario.password === "empty" ? "" : scenario.password === "valid" ? validPassword : wrongPassword;

        // Procedure 2: Verify and fill the recorded email and password controls.
        await test.step("2. Verify fields and fill this credential scenario", async () => {
          for (const input of [emailInput, passwordInput]) {
            await expect(input).toBeVisible();
            await expect(input).toBeEnabled();
            await expect(input).toHaveAttribute("required", "");
          }
          await emailInput.click();
          await emailInput.fill(email);
          await passwordInput.click();
          await passwordInput.fill(password);
          await expect(loginButton).toBeEnabled();
        });

        // Procedure 3: Observe only the login request produced by the actual UI submit.
        await test.step("3. Submit and validate API or native required-field validation", async () => {
          if (scenario.status === null) {
            let loginRequests = 0;
            const observe = (request: import("@playwright/test").Request) => {
              if (request.url() === LOGIN_URL) loginRequests++;
            };
            page.on("request", observe);
            try {
              await form.evaluate(element => {
                element.setAttribute("data-invalid-fields", "");
                element.addEventListener("invalid", event => {
                  const target = event.target as HTMLInputElement;
                  element.setAttribute("data-invalid-fields", `${element.getAttribute("data-invalid-fields")} ${target.name}`.trim());
                }, true);
              });
              await loginButton.click();
              const invalidFields = [scenario.user === "empty" ? "email" : null, scenario.password === "empty" ? "password" : null].filter(Boolean).join(" ");
              await expect(form).toHaveAttribute("data-invalid-fields", invalidFields);
              const fields = [];
              for (const [input, missing] of [[emailInput, scenario.user === "empty"], [passwordInput, scenario.password === "empty"]] as const) {
                const validation = await input.evaluate((element: HTMLInputElement) => ({ field: element.name, missing: element.validity.valueMissing, hasMessage: element.validationMessage.length > 0, message: element.validationMessage }));
                expect(validation.missing, "Required-field validity must match the empty credential").toBe(missing);
                if (missing) expect(validation.hasMessage, "Missing field must have a native validation message").toBe(true);
                fields.push(validation);
              }
              expect(loginRequests, "Native validation must prevent login API requests").toBe(0);
              await testInfo.attach("required-field-validation", { body: JSON.stringify({ fields, loginRequests }, null, 2), contentType: "application/json" });
            } finally {
              page.off("request", observe);
            }
            console.info("[Login API]", { scenario: scenario.id, endpoint: LOGIN_URL, method: "N/A (blocked by native validation)", status: "N/A", body: null });
            return;
          }

          const [response] = await Promise.all([
            page.waitForResponse(response => response.url() === LOGIN_URL && response.request().method() === "POST"),
            loginButton.click(),
          ]);
          report["API Status"] = String(response.status());
          const body: unknown = await response.json();
          const evidence = {
            scenario: `${scenario.id} ${scenario.name}`,
            endpoint: LOGIN_URL,
            method: response.request().method(),
            request: { email: "[redacted]", password: "[redacted]" },
            status: response.status(),
            body: sanitized(body),
          };
          console.info("[Login API]", JSON.stringify(evidence, null, 2));
          await testInfo.attach("login-api-redacted", { body: JSON.stringify(evidence, null, 2), contentType: "application/json" });
          if ([423, 429].includes(response.status())) throw new Error("Lockout or rate limiting observed; serial suite stops further attempts.");
          expect(response.status(), "Login status must match the observed QA baseline").toBe(scenario.status);
          expect(response.headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
          expect(response.request().headers()["content-type"] ?? "").toMatch(/^application\/json(?:;|$)/i);
          const payload: unknown = response.request().postDataJSON();
          expect(isRecord(payload) && payload.email === email && payload.password === password, "Captured request must belong to this credential scenario").toBe(true);
          expect(isRecord(payload) ? Object.keys(payload).sort() : [], "Login payload must have the observed fields").toEqual(["email", "password"]);
          if (scenario.status === 200) {
            validateSession(body, true);
          } else {
            expect(isRecord(body) && body.detail === scenario.error, "API error must match this scenario's observed rejection message").toBe(true);
            await expect(form.getByRole("alert")).toHaveText(scenario.error);
          }
        });

        // Procedure 4: Verify the session outcome and protected dashboard access.
        await test.step("4. Verify authentication and dashboard access", async () => {
          if (scenario.status !== 200) await expectPath(page, "/login");
          const cookie = (await context.cookies(APP_URL)).find(cookie => cookie.name === SESSION_COOKIE);
          if (scenario.status === 200) {
            await expectPath(page, "/dashboard");
            // No dedicated login-success toast was observed; the dashboard is the success UI.
            await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
            await expect(page.getByRole("navigation", { name: "Main navigation", exact: true })).toBeVisible();
            await expect(page.getByRole("button", { name: "Admin account menu", exact: true })).toBeVisible();
            expect(!!cookie?.value, "Successful login must establish a session cookie").toBe(true);
            expect(cookie?.httpOnly).toBe(true);
            expect(cookie?.secure).toBe(true);
            expect(cookie?.sameSite).toBe("Lax");
          } else {
            expect(!!cookie?.value, "Rejected login must not establish a session cookie").toBe(false);
          }
          // Reloading the protected route verifies cookie-backed state without another login.
          const [sessionResponse] = await Promise.all([
            page.waitForResponse(response => response.url() === SESSION_URL && response.request().method() === "GET"),
            page.goto(new URL("/dashboard", APP_URL).href, { waitUntil: "load" }),
          ]);
          expect(sessionResponse.status(), "Session inspection should return its observed status").toBe(200);
          const session: unknown = await sessionResponse.json();
          validateSession(session, scenario.status === 200);
          await testInfo.attach("session-api-redacted", { body: JSON.stringify({ endpoint: SESSION_URL, method: "GET", status: sessionResponse.status(), body: sanitized(session) }, null, 2), contentType: "application/json" });
          await expectPath(page, scenario.status === 200 ? "/dashboard" : "/login");
          if (scenario.status !== 200) await expect(page.getByRole("navigation", { name: "Main navigation", exact: true })).toHaveCount(0);
          authentication = scenario.status === 200 ? "Authenticated" : "Unauthenticated; dashboard denied";
          report["Actual Result"] = scenario.status === null ? "Native validation blocked request; dashboard denied" : scenario.status === 200 ? "Dashboard and active session verified" : "API and UI rejected login; dashboard denied";
          report.Status = "PASS";
        });
      } finally {
        // Procedure 5: Attach a sanitized report row and masked failure screenshot.
        console.info("[Login result]", { scenario: `${scenario.id} ${scenario.name}`, authentication, validation: report.Status });
        console.table([report]);
        const headers = Object.keys(report);
        const markdown = `| ${headers.join(" | ")} |\n| ${headers.map(() => "---").join(" | ")} |\n| ${Object.values(report).join(" | ")} |\n`;
        await testInfo.attach("login-result", { body: markdown, contentType: "text/markdown" });
        if (report.Status !== "PASS" && !page.isClosed()) {
          try {
            await testInfo.attach("failure screenshot", {
              body: await page.screenshot({ fullPage: true, animations: "disabled", mask: [page.locator('input[name="email"]'), page.locator('input[name="password"]')] }),
              contentType: "image/png",
            });
          } catch {
            console.info("[Login result] Failure screenshot unavailable.");
          }
        }
      }
    });
  }
});
