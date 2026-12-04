import { expect, test } from "@playwright/test";

test("SCA login opens the account selection page", async ({ page }) => {
  const username = process.env.QA_USERNAME;
  const password = process.env.QA_PASSWORD;

  if (!username || !password) {
    throw new Error("Add QA_USERNAME and QA_PASSWORD to the root .env file.");
  }

  await page.goto("https://www-test.scrapcatapp.com/");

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
  await page.getByRole("button", { name: /Log in/i }).click();

  await expect(page).toHaveURL(/\/account_selection\/?$/, {
    timeout: 15000,
  });
});
