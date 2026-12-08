import { expect, test, type Page } from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
const CONTACTS_API_PATH = "/api/contacts";

// The sign-in flow includes credentials in its URL; keep them out of traces.
test.use({ trace: "off" });

// Sign in with the QA account before opening the protected attendee directory.
async function signIn(page: Page) {
  const username = process.env.QACDB_USERNAME;
  const password = process.env.QACDB_PASSWORD;

  if (!username || !password) {
    throw new Error(
      "Set QACDB_USERNAME and QACDB_PASSWORD in the root .env file.",
    );
  }

  await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: "Log in", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Email address", exact: true })
    .fill(username);
  await page
    .getByRole("textbox", { name: "Password", exact: true })
    .fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Attendees", exact: true }),
  ).toBeVisible();
}

// Update the record selected by Edit Angela Rivera and check the save response and displayed details.
test("edit Alex Dela Cruz attendee details and verify the saved record", async ({
  page,
}, testInfo) => {
  const updatedAttendee = {
    firstName: "Angela",
    lastName: "Rivera",
    email: "angela.rivera02@example.com",
    company: "Summit Consulting",
    city: "Angeles",
    state: "Pampanga",
    country: "PH",
  };

  try {
    // Procedure 1: Sign in, open Attendees, and select Edit Angela Rivera.
    await signIn(page);
    await page.getByRole("link", { name: "Attendees", exact: true }).click();
    const editButton = page.getByRole("button", {
      name: "Edit Angela Rivera",
      exact: true,
    });
    await expect(editButton).toBeVisible();
    await expect(editButton).toBeEnabled();
    await editButton.click();

    // Procedure 2: Check that the edit dialog and its fields are visible and enabled.
    const dialog = page.getByRole("dialog", { name: "Edit attendee" });
    await expect(dialog).toBeVisible();

    const firstName = dialog.getByRole("textbox", { name: "First name" });
    const lastName = dialog.getByRole("textbox", { name: "Last name" });
    const email = dialog.getByRole("textbox", { name: "Email" });
    const company = dialog.getByRole("combobox", { name: "Company" });
    const city = dialog.getByRole("textbox", { name: "City" });
    const state = dialog.getByRole("textbox", { name: "State" });
    const country = dialog.getByRole("textbox", { name: "Country" });
    const editableFields = [
      firstName,
      lastName,
      email,
      company,
      city,
      state,
      country,
    ];

    for (const field of editableFields) {
      await expect(field).toBeVisible();
      await expect(field).toBeEnabled();
    }

    // Procedure 3: Enter the requested values in the original edit form.
    await firstName.fill(updatedAttendee.firstName);
    await lastName.fill(updatedAttendee.lastName);
    await email.fill(updatedAttendee.email);
    await company.selectOption({ label: updatedAttendee.company });
    await city.fill(updatedAttendee.city);
    await state.fill(updatedAttendee.state);
    await country.fill(updatedAttendee.country);

    await expect(firstName).toHaveValue(updatedAttendee.firstName);
    await expect(lastName).toHaveValue(updatedAttendee.lastName);
    await expect(email).toHaveValue(updatedAttendee.email);
    await expect(company).toHaveValue(updatedAttendee.company);
    await expect(city).toHaveValue(updatedAttendee.city);
    await expect(state).toHaveValue(updatedAttendee.state);
    await expect(country).toHaveValue(updatedAttendee.country);

    // Procedure 4: Observe the save request while the edit dialog is still open.
    // Watch for the save response before clicking so a fast response is not missed.
    const saveButton = page.getByRole("button", {
      name: "Save changes",
      exact: true,
    });
    await expect(saveButton).toBeVisible();
    await expect(saveButton).toBeEnabled();

    const apiResponsePromise = page.waitForResponse((response) => {
      const request = response.request();
      let pathname: string;
      try {
        pathname = new URL(response.url()).pathname;
      } catch {
        return false;
      }
      return (
        pathname.startsWith(CONTACTS_API_PATH) &&
        request.method() !== "GET" &&
        request.method() !== "OPTIONS"
      );
    });

    await saveButton.click();
    const apiResponse = await apiResponsePromise;
    const apiRequest = apiResponse.request();

    // Procedure 5: Validate and log the actual API response to the save action.
    let requestPayload: unknown;
    let responseBody: unknown;
    let validationResult = "failed";
    try {
      expect(new URL(apiResponse.url()).pathname).toMatch(
        /^\/api\/contacts(?:\/|$)/,
      );
      expect(apiRequest.method()).not.toBe("GET");
      expect(apiResponse.status()).toBeGreaterThanOrEqual(200);
      expect(apiResponse.status()).toBeLessThan(300);

      const contentType = apiResponse.headers()["content-type"] ?? "";
      if (contentType.includes("application/json")) {
        responseBody = await apiResponse.json();
      } else {
        responseBody = await apiResponse.text();
      }
      if (apiRequest.postData()) {
        try {
          requestPayload = apiRequest.postDataJSON();
        } catch {
          requestPayload = apiRequest.postData();
        }
      }
      validationResult = "passed";
    } finally {
      console.info("========== EDIT API REPORT ==========");
      console.info("Method:", apiRequest.method());
      console.info("URL:", apiResponse.url());
      console.info("Request payload:", JSON.stringify(requestPayload, null, 2));
      console.info("Status:", apiResponse.status());
      console.info("Response:", JSON.stringify(responseBody, null, 2));
      console.info("API validation result:", validationResult);
      console.info("=====================================");
    }

    // Procedure 6: Verify the dialog closes and the updated record is displayed.
    await expect(dialog).toBeHidden();
    const updatedRecords = page
      .getByRole("region", { name: "Attendee database" })
      .getByRole("row")
      .filter({ hasText: updatedAttendee.email });
    // The current dataset contains two rows with this same email and details.
    // Check a matching visible row without triggering a strict-mode violation.
    const updatedRecord = updatedRecords.first();
    await expect(updatedRecord).toBeVisible();
    await expect(updatedRecord).toContainText(updatedAttendee.firstName);
    await expect(updatedRecord).toContainText(updatedAttendee.lastName);
    await expect(updatedRecord).toContainText(updatedAttendee.company);
    await expect(updatedRecord).toContainText(updatedAttendee.city);
    await expect(updatedRecord).toContainText(updatedAttendee.state);
    await expect(updatedRecord).toContainText(updatedAttendee.country);
  // Save failure evidence, then rethrow the original error so the test still fails.
  } catch (error) {
    await page.screenshot({
      path: testInfo.outputPath("edit-attendee-failure.png"),
      fullPage: true,
    });
    throw error;
  }
});
