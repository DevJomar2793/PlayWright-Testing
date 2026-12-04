import { test, expect } from "@playwright/test";

test("Close Box", async ({ page }) => {
  const username = process.env.QA_USERNAME;
  const password = process.env.QA_PASSWORD;

  if (!username || !password) {
    throw new Error(
      "Add valid QA_USERNAME and QA_PASSWORD values to the root .env file.",
    );
  }

  await page.goto("https://www-test.scrapcatapp.com/");

  // Login
  await page.getByRole("textbox", { name: "Username" }).fill(username);

  await page.getByRole("textbox", { name: "UserPasswordname" }).fill(password);

  await page.getByRole("button", { name: /Log in/ }).click();

  //Verify successful login
  await expect(page.getByText("Seller Account")).toBeVisible({
    timeout: 15000,
  });

  // Navigate to Seller Account
  await page
    .getByText("Seller Account", {
      exact: true,
    })
    .click();

  // Navigate to the specific yard
  await page.getByText("JomarTestYard", { exact: true }).click();

  // Locate the specific box
  const boxRow = page.getByRole("row").filter({
    has: page.getByRole("link", {
      name: "ALDAQ",
      exact: true,
    }),
  });
  await expect(boxRow).toBeVisible();

  // Select Close Box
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

  // Verify the expected result
  await expect(
    boxRow.getByRole("cell", {
      name: "Closed",
      exact: true,
    }),
  ).toBeVisible();
});
