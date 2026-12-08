import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
const CONTACTS_API_URL = new URL("/api/contacts", APP_URL).toString();

// The sign-in flow includes form values in its URL; avoid saving them in traces.
test.use({ trace: "off" });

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
  await signIn(page);
  await page.getByRole("link", { name: "Attendees", exact: true }).click();

  const openAddAttendeeButton = page.getByRole("button", {
    name: "Add attendee",
    exact: true,
  });
  await expect(openAddAttendeeButton).toBeVisible();

  // Procedure 2: Open the form and enter the attendee details.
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

  // Procedure 3: Capture the POST caused by this form submission.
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

  // Procedure 4: Verify the UI confirms the attendee was added.
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status")).toContainText(
    `${fullName} added successfully.`,
  );

  // Procedure 5: Validate the observed request and successful JSON response.
  let requestPayload: unknown;
  let responseBody: unknown;
  let validationResult = "failed";

  try {
    expect(apiRequest.method()).toBe("POST");
    expect(apiResponse.url()).toBe(CONTACTS_API_URL);
    expect(apiResponse.status()).toBe(201);
    expect(apiResponse.headers()["content-type"]).toContain("application/json");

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

    validationResult = "passed";
  // Print the validation details even when an assertion fails.
  } finally {
    console.info("========== API VALIDATION ==========");
    console.info("Method:", apiRequest.method());
    console.info("URL:", apiResponse.url());
    console.info("Request payload:", JSON.stringify(requestPayload, null, 2));
    console.info("Status:", apiResponse.status());
    console.info("Response body:", JSON.stringify(responseBody, null, 2));
    console.info("Validation result:", validationResult);
    console.info("====================================");
  }
});
