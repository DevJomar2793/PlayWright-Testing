import { expect, test, type Page } from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
const CONTACTS_API_PATH = "/api/contacts";

// The sign-in flow includes credentials in its URL; keep them out of traces.
test.use({ trace: "off", video: "off" });

type RecordData = Record<string, unknown>;
function isRecord(value: unknown): value is RecordData {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function sanitized(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitized);
  if (isRecord(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, sanitized(item)]),
    );
  return typeof value === "boolean" || value === null ? value : "[redacted]";
}

test.describe("Attendee PUT API and UI consistency", () => {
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
  test("save Angela Rivera attendee details and verify the PUT response", async ({
    page,
  }, testInfo) => {
    const updatedAttendee = {
      firstName: "Jomar",
      lastName: "Dela Cruz",
      email: "angela.rivera03@example.com",
      company: "Summit Consulting",
      city: "Olongapo",
      state: "Pampanga",
      country: "PH",
    };

    await test.step("1–6. Inspect the existing record, save, and validate PUT and UI data", async () => {
      try {
        // Procedure 1: Sign in, open Attendees, and select Edit Angela Rivera.
        await signIn(page);
        // Read the original data from the existing directory request; send no extra GET.
        const originalDataPromise = page
          .waitForResponse(
            (response) =>
              response.request().method() === "GET" &&
              new URL(response.url()).pathname === CONTACTS_API_PATH &&
              new URL(response.url()).search === "",
          )
          .then((response) => response.json());
        await page
          .getByRole("link", { name: "Attendees", exact: true })
          .click();
        const originalData = await originalDataPromise;
        const targetId = "13"; // Verified against the original Edit Angela Rivera action in MCP.
        const originalRecord: unknown = originalData.contacts.find(
          (record: RecordData) => String(record.id) === targetId,
        );
        if (!isRecord(originalRecord))
          throw new Error("The original QA attendee could not be identified.");
        const initialSummary = await page
          .getByText(/Showing \d+.* of \d+ attendees/)
          .innerText();
        const initialTotal = initialSummary.match(/of (\d+) attendees/)?.[1];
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

        const originalValues = {
          first_name: await firstName.inputValue(),
          last_name: await lastName.inputValue(),
          email: await email.inputValue(),
          company: await company.inputValue(),
          city: await city.inputValue(),
          state: await state.inputValue(),
          country: await country.inputValue(),
        };
        expect(
          Object.entries(originalValues).every(
            ([key, value]) => originalRecord[key] === value,
          ),
          "Edit form must match the verified QA record",
        ).toBe(true);
        expect(
          originalValues.email.endsWith("@example.com"),
          "Target must remain the staging example record",
        ).toBe(true);
        const expectedPayload = {
          first_name: updatedAttendee.firstName,
          last_name: updatedAttendee.lastName,
          email: updatedAttendee.email,
          company: updatedAttendee.company,
          city: updatedAttendee.city,
          state: updatedAttendee.state,
          country: updatedAttendee.country,
        };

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
            pathname === `${CONTACTS_API_PATH}/${targetId}` &&
            request.method() === "PUT"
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
          expect(apiRequest.method()).toBe("PUT");
          expect(new URL(apiResponse.url()).pathname).toBe(
            `${CONTACTS_API_PATH}/${targetId}`,
          );
          expect(apiRequest.headers()["content-type"]).toMatch(
            /^application\/json(?:;|$)/i,
          );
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
          expect(
            isRecord(requestPayload) &&
              JSON.stringify(Object.keys(requestPayload).sort()) ===
                JSON.stringify(Object.keys(expectedPayload).sort()),
            "Payload must have exactly the form fields",
          ).toBe(true);
          expect(
            isRecord(requestPayload) &&
              Object.entries(expectedPayload).every(
                ([key, value]) => requestPayload[key] === value,
              ),
            "PUT payload must match the submitted form",
          ).toBe(true);
          expect(contentType).toMatch(/^application\/json(?:;|$)/i);
          if (!isRecord(responseBody))
            throw new Error("Update response must contain the saved record.");
          expect(
            String(responseBody.id) === targetId,
            "Record ID must remain unchanged",
          ).toBe(true);
          expect(
            Object.entries(expectedPayload).every(
              ([key, value]) => responseBody[key] === value,
            ),
            "Saved fields must match the submitted values",
          ).toBe(true);
          expect(
            responseBody.name ===
              updatedAttendee.firstName + " " + updatedAttendee.lastName,
            "Display name must match the saved names",
          ).toBe(true);
          for (const key of Object.keys(originalRecord)) {
            if (!(key in expectedPayload) && key !== "name") {
              expect(
                responseBody[key],
                "Unedited record field " + key + " must be preserved",
              ).toEqual(originalRecord[key]);
            }
          }
          validationResult = "passed";
        } finally {
          console.info("========== EDIT API REPORT ==========");
          console.info("Method:", apiRequest.method());
          console.info("URL:", apiResponse.url());
          console.info(
            "Request payload:",
            JSON.stringify(sanitized(requestPayload), null, 2),
          );
          console.info("Status:", apiResponse.status());
          console.info(
            "Response:",
            JSON.stringify(sanitized(responseBody), null, 2),
          );
          const comparison = Object.entries(expectedPayload).map(
            ([field, expected]) => ({
              field,
              original: "[redacted]",
              expected: "[redacted]",
              actual: "[redacted]",
              changed:
                originalValues[field as keyof typeof originalValues] !==
                expected,
              matches:
                isRecord(responseBody) && responseBody[field] === expected,
            }),
          );
          console.info("Record ID:", targetId);
          console.info("Before/after comparison:", JSON.stringify(comparison));
          await testInfo.attach("sanitized-put-evidence", {
            body: JSON.stringify(
              {
                method: apiRequest.method(),
                endpoint: new URL(apiResponse.url()).pathname,
                recordId: targetId,
                requestContentType: apiRequest.headers()["content-type"],
                payload: sanitized(requestPayload),
                status: apiResponse.status(),
                responseContentType: apiResponse.headers()["content-type"],
                response: sanitized(responseBody),
                comparison,
                validationResult,
              },
              null,
              2,
            ),
            contentType: "application/json",
          });
          console.info("API validation result:", validationResult);
          console.info("=====================================");
        }

        // Procedure 6: Verify the dialog closes and the updated record is displayed.
        await expect(dialog).toBeHidden();
        await expect(page.getByRole("status")).toContainText(
          `${updatedAttendee.firstName} ${updatedAttendee.lastName} updated successfully.`,
        );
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
        await expect(
          page.getByText(/Showing \d+.* of \d+ attendees/),
        ).toContainText(`of ${initialTotal} attendees`);
        // Save failure evidence, then rethrow the original error so the test still fails.
      } catch (error) {
        await page.screenshot({
          path: testInfo.outputPath("edit-attendee-failure.png"),
          fullPage: true,
          mask: [page.locator("input"), page.locator("tbody")],
        });
        throw error;
      }
    });
  });
});
