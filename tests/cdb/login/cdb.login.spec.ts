import { expect, test } from "@playwright/test";

// Check that submitting the QA credentials takes the user away from the login page.
test("CDB login completes successfully", async ({ page }) => {
  const username = process.env.QACDB_USERNAME;
  const password = process.env.QACDB_PASSWORD;

  if (!username || !password) {
    throw new Error(
      "Add QACDB_USERNAME and QACDB_PASSWORD to the root .env file.",
    );
  }

  // ==================================================
  // TEST PROCEDURE 1: Open the CDB home page
  // ==================================================
  await page.goto("https://cdb.dev.ckt.ph/");

  // ==================================================
  // TEST PROCEDURE 2: Open the login form
  // ==================================================
  const loginLink = page.getByRole("link", {
    name: "Log in",
    exact: true,
  });
  await expect(loginLink).toBeVisible();
  await loginLink.click();

  // ==================================================
  // TEST PROCEDURE 3: Fill the email and password fields.
  // ==================================================
  const emailInput = page.getByRole("textbox", {
    name: "Email address",
    exact: true,
  });
  const passwordInput = page.getByRole("textbox", {
    name: "Password",
    exact: true,
  });

  await expect(emailInput).toBeVisible();
  await emailInput.click();
  await emailInput.fill(username);

  await expect(passwordInput).toBeVisible();
  await passwordInput.click();
  await passwordInput.fill(password);

  // ==================================================
  // TEST PROCEDURE 4: Submit the login form
  // ==================================================
  const loginButton = page.getByRole("button", {
    name: "Log in",
    exact: true,
  });
  await expect(loginButton).toBeEnabled();
  await loginButton.click();

  // ==================================================
  // TEST PROCEDURE 5: Verify the login form was left
  // ==================================================
  await expect(page).not.toHaveURL(/\/login(?:[/?#]|$)/);
});
