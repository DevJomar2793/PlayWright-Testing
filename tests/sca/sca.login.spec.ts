import { expect, test } from "@playwright/test";

// Check that the QA account can sign in and reach the account selection page.
test("SCA login opens the account selection page", async ({ page }) => {
  // ==================================================
  // TEST PROCEDURE 1: Load the QA login credentials
  // ==================================================
  const username = process.env.QA_USERNAME;
  const password = process.env.QA_PASSWORD;

  if (!username || !password) {
    throw new Error("Add QA_USERNAME and QA_PASSWORD to the root .env file.");
  }

  // ==================================================
  // TEST PROCEDURE 2: Open the application login page
  // ==================================================
  await page.goto("https://www-test.scrapcatapp.com/");

  // ==================================================
  // TEST PROCEDURE 3: Enter the username and password
  // ==================================================
  const usernameInput = page.getByRole("textbox", {
    name: "Username",
    exact: true,
  });
  const passwordInput = page.getByRole("textbox", {
    name: "UserPasswordname",
    exact: true,
  });

  await expect(usernameInput).toBeVisible();
  await usernameInput.fill(username);
  await passwordInput.fill(password);

  // ==================================================
  // TEST PROCEDURE 4: Log in and verify account selection
  // ==================================================
  await page.getByRole("button", { name: /Log in/i }).click();

  await expect(page).toHaveURL(/\/account_selection\/?$/, {
    timeout: 15000,
  });
});
