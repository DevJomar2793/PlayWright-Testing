import { test, expect } from "@playwright/test";

test("Add Yard in Seller Module", async ({ page }) => {
  await page.goto("https://www-test.scrapcatapp.com/");

  await page
    .getByRole("textbox", { name: "Username", exact: true })
    .fill("sca");
  await page
    .getByRole("textbox", { name: "UserPasswordname", exact: true })
    .fill("@");
  await page.getByRole("button", { name: /Log in/i }).click();

  await expect(
    page.getByText("Seller Account", { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await page.getByText("Seller Account", { exact: true }).click();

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
  await zipCodeInput.fill("84128");
  await page
    .getByRole("button", { name: "Add Yard", exact: true })
    .click();

  await expect(zipCodeInput).not.toBeVisible();
});
