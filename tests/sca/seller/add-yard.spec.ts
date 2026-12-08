import { test, expect } from "@playwright/test";

// Submit a seller yard using its ZIP code and check that the yard form closes.
test("Add Yard in Seller Module", async ({ page }) => {
  // ==================================================
  // TEST PROCEDURE 1: Open the application login page
  // ==================================================
  await page.goto("https://www-test.scrapcatapp.com/");

  // ==================================================
  // TEST PROCEDURE 2: Log in to the application
  // ==================================================
  await page
    .getByRole("textbox", { name: "Username", exact: true })
    .fill("sca");
  await page
    .getByRole("textbox", { name: "UserPasswordname", exact: true })
    .fill("@");
  await page.getByRole("button", { name: /Log in/i }).click();

  // ==================================================
  // TEST PROCEDURE 3: Verify and open Seller Account
  // ==================================================
  await expect(
    page.getByText("Seller Account", { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await page.getByText("Seller Account", { exact: true }).click();

  // ==================================================
  // TEST PROCEDURE 4: Open the Create Yard form
  // ==================================================
  await page
    .getByRole("link", { name: "Add/Edit Yard Info", exact: true })
    .click();
  await page
    .getByRole("link", { name: "Create Yard", exact: true })
    .click();

  const zipCodeInput = page.getByRole("textbox", {
    name: "Enter Zip Code",
    exact: true,
  });

  // ==================================================
  // TEST PROCEDURE 5: Submit the new yard's ZIP code
  // ==================================================
  await zipCodeInput.fill("84128");
  await page
    .getByRole("button", { name: "Add Yard", exact: true })
    .click();

  // ==================================================
  // TEST PROCEDURE 6: Verify the yard form has closed
  // ==================================================
  await expect(zipCodeInput).not.toBeVisible();
});
