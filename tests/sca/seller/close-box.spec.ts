import { test, expect } from "@playwright/test";

// Close box ALDAQ in the selected yard and check that its status becomes Closed.
test("Close Box", async ({ page }) => {
  // ==================================================
  // TEST PROCEDURE 1: Load the QA login credentials
  // ==================================================
  const username = process.env.QA_USERNAME;
  const password = process.env.QA_PASSWORD;

  if (!username || !password) {
    throw new Error(
      "Add valid QA_USERNAME and QA_PASSWORD values to the root .env file.",
    );
  }

  // ==================================================
  // TEST PROCEDURE 2: Open the application login page
  // ==================================================
  await page.goto("https://www-test.scrapcatapp.com/");

  // ==================================================
  // TEST PROCEDURE 3: Enter credentials and log in
  // ==================================================
  await page.getByRole("textbox", { name: "Username" }).fill(username);
  await page.getByRole("textbox", { name: "UserPasswordname" }).fill(password);
  await page.getByRole("button", { name: /Log in/ }).click();

  // ==================================================
  // TEST PROCEDURE 4: Verify login and select Seller Account
  // ==================================================
  await expect(page.getByText("Seller Account")).toBeVisible({
    timeout: 15000,
  });

  await page
    .getByText("Seller Account", {
      exact: true,
    })
    .click();

  // ==================================================
  // TEST PROCEDURE 5: Open the target seller yard
  // ==================================================
  await page.getByText("JomarTestYard", { exact: true }).click();

  // ==================================================
  // TEST PROCEDURE 6: Locate box ALDAQ
  // ==================================================
  const boxRow = page.getByRole("row").filter({
    has: page.getByRole("link", {
      name: "ALDAQ",
      exact: true,
    }),
  });
  await expect(boxRow).toBeVisible();

  // ==================================================
  // TEST PROCEDURE 7: Select and confirm Close Box
  // ==================================================
  await boxRow.getByRole("combobox").selectOption({
    label: "Close Box",
  });

  const confirmationDialog = page.getByRole("dialog", {
    name: "Close Box",
  });
  await expect(confirmationDialog).toBeVisible();
  await confirmationDialog
    .getByRole("button", { name: "Close Box", exact: true })
    .click();

  // ==================================================
  // TEST PROCEDURE 8: Verify the box is closed
  // ==================================================
  await expect(
    boxRow.getByRole("cell", {
      name: "Closed",
      exact: true,
    }),
  ).toBeVisible();
});
