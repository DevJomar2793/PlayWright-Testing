import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
const CONTACTS_API_URL = new URL("/api/contacts", APP_URL).toString();

// The sign-in flow includes form values in its URL; avoid saving them in traces.
test.use({ trace: "off", video: "off" });

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) {
    await testInfo.attach("failure-screenshot", {
      body: await page.screenshot({ fullPage: true, mask: [page.locator("input"), page.locator("tbody")] }),
      contentType: "image/png",
    });
  }
});

function sanitized(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitized);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitized(item)]));
  return typeof value === "boolean" || value === null ? value : "[redacted]";
}

test.describe("Attendee POST validation", () => {

// Sign in with the QA account before opening the protected attendee directory.
async function signIn(page: Page) {
  const username = process.env.QACDB_USERNAME;
  const password = process.env.QACDB_PASSWORD;

  if (!username || !password) {
    throw new Error(
      "Add QACDB_USERNAME and QACDB_PASSWORD to the root .env file.",
    );
  }

  await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: "Log in", exact: true }).click();

  const emailInput = page.getByRole("textbox", {
    name: "Email address",
    exact: true,
  });
  const passwordInput = page.getByRole("textbox", {
    name: "Password",
    exact: true,
  });
  await expect(emailInput).toBeVisible();
  await emailInput.fill(username);
  await passwordInput.fill(password);

  const loginButton = page.getByRole("button", {
    name: "Log in",
    exact: true,
  });
  await expect(loginButton).toBeEnabled();
  await loginButton.click();
  await expect(
    page.getByRole("link", { name: "Attendees", exact: true }),
  ).toBeVisible();
}

// Create an attendee and check the success message, submitted data, and API response.
test("authenticated user adds an attendee and receives a successful API response", async ({
  page,
}) => {
  // Use a unique email to identify this attendee's request separately from other records.
  const attendee = {
    firstName: "Jomar",
    lastName: "Test",
    email: `jomar.test+${randomUUID()}@example.com`,
    company: "Acme Solutions",
    city: "Test City",
    state: "Test Province",
    country: "PH",
  };
  const fullName = `${attendee.firstName} ${attendee.lastName}`;

  // Procedure 1: Sign in and open the attendee directory.
  const { openAddAttendeeButton } = await test.step("1. Open attendee directory", async () => {
    await signIn(page);
    await page.getByRole("link", { name: "Attendees", exact: true }).click();

    const openAddAttendeeButton = page.getByRole("button", {
      name: "Add attendee",
      exact: true,
    });
    await expect(openAddAttendeeButton).toBeVisible();
    return { openAddAttendeeButton };
  });
  // Procedure 2: Open the form and enter the attendee details.
  const { dialog } = await test.step("2. Fill and verify the form", async () => {
    await openAddAttendeeButton.click();
    const dialog = page.getByRole("dialog", { name: "Add attendee" });
    await expect(dialog).toBeVisible();

    await dialog
      .getByRole("textbox", { name: "First name" })
      .fill(attendee.firstName);
    await dialog
      .getByRole("textbox", { name: "Last name" })
      .fill(attendee.lastName);
    await dialog.getByRole("textbox", { name: "Email" }).fill(attendee.email);
    await dialog
      .getByRole("combobox", { name: "Company" })
      .selectOption({ label: attendee.company });
    await dialog.getByRole("textbox", { name: "City" }).fill(attendee.city);
    await dialog.getByRole("textbox", { name: "State" }).fill(attendee.state);
    await dialog.getByRole("textbox", { name: "Country" }).fill(attendee.country);
    for (const [label, value] of [["First name", attendee.firstName], ["Last name", attendee.lastName], ["Email", attendee.email], ["City", attendee.city], ["State", attendee.state], ["Country", attendee.country]]) {
      await expect(dialog.getByRole("textbox", { name: label })).toHaveValue(value);
    }
    await expect(dialog.getByRole("combobox", { name: "Company" }).locator("option:checked")).toHaveText(attendee.company);
    return { dialog };
  });
  // Procedure 3: Capture the POST caused by this form submission.
  const { apiResponse, apiRequest } = await test.step("3. Capture UI POST submission", async () => {
    const createResponsePromise = page.waitForResponse((response) => {
      const request = response.request();
      return (
        request.method() === "POST" &&
        response.url() === CONTACTS_API_URL &&
        request.postData()?.includes(attendee.email) === true
      );
    });

    await dialog.getByRole("button", { name: "Add attendee", exact: true }).click();
    const apiResponse = await createResponsePromise;
    const apiRequest = apiResponse.request();
    return { apiResponse, apiRequest };
  });
  // Procedure 4: Verify the UI confirms the attendee was added.
  await test.step("4. Verify success notification", async () => {
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("status")).toContainText(
      `${fullName} added successfully.`,
    );
  });
  // Procedure 5: Validate the observed request and successful JSON response.
  await test.step("5. Validate POST payload, response, and UI data", async () => {
    let requestPayload: unknown;
    let responseBody: unknown;
    let validationResult = "failed";

    try {
      expect(apiRequest.method()).toBe("POST");
      expect(apiResponse.url()).toBe(CONTACTS_API_URL);
      expect(apiResponse.status()).toBe(201);
      expect(apiResponse.headers()["content-type"]).toContain("application/json");
      expect(apiRequest.headers()["content-type"]).toMatch(/^application\/json(?:;|$)/i);

      requestPayload = apiRequest.postDataJSON();
      expect(requestPayload).toEqual({
        first_name: attendee.firstName,
        last_name: attendee.lastName,
        email: attendee.email,
        company: attendee.company,
        city: attendee.city,
        state: attendee.state,
        country: attendee.country,
      });

      responseBody = await apiResponse.json();
      expect(responseBody).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          first_name: attendee.firstName,
          last_name: attendee.lastName,
          email: attendee.email,
          company: attendee.company,
          city: attendee.city,
          state: attendee.state,
          country: attendee.country,
          name: fullName,
          tradeshows: expect.any(Array),
          tags: expect.any(Array),
          color: expect.any(String),
        }),
      );

      expect((responseBody as { id: string }).id.length, "Created attendee ID must not be empty").toBeGreaterThan(0);

      // Procedure 6: Verify the submitted record is displayed once in the UI.
      await test.step("6. Verify created attendee fields and visible occurrence count", async () => {
        await page.getByRole("textbox", { name: "Search attendees" }).fill(attendee.email);
        const table = page.getByRole("region", { name: "Attendee database" }).getByRole("table").first();
        const emailLink = table.getByRole("link", { name: attendee.email, exact: true });
        await expect(emailLink).toHaveCount(1);
        const row = emailLink.locator("xpath=ancestor::tr");
        const cells = row.getByRole("cell");
        await expect(cells.nth(0).locator("strong")).toHaveText(attendee.firstName);
        for (const [index, value] of [[1, attendee.lastName], [3, attendee.company], [4, attendee.city], [5, attendee.state], [7, attendee.country]] as const) {
          await expect(cells.nth(index)).toHaveText(value);
        }
      });
      validationResult = "passed";
    // Print the validation details even when an assertion fails.
    } finally {
      console.info("========== API VALIDATION ==========");
      console.info("Method:", apiRequest.method());
      console.info("URL:", apiResponse.url());
      console.info("Request payload:", JSON.stringify(sanitized(requestPayload), null, 2));
      console.info("Status:", apiResponse.status());
      console.info("Response body:", JSON.stringify(sanitized(responseBody), null, 2));
      const createdRecordId = responseBody && typeof responseBody === "object" && "id" in responseBody ? responseBody.id : null;
      console.info("Created record ID:", createdRecordId);
      await test.info().attach("sanitized-post-evidence", { body: JSON.stringify({ scenario: test.info().title, method: apiRequest.method(), endpoint: new URL(apiResponse.url()).pathname, requestContentType: apiRequest.headers()["content-type"], payload: sanitized(requestPayload), status: apiResponse.status(), responseContentType: apiResponse.headers()["content-type"], response: sanitized(responseBody), createdRecordId, validationResult }, null, 2), contentType: "application/json" });
      console.info("Validation result:", validationResult);
      console.info("====================================");
    }
  });

});

});
