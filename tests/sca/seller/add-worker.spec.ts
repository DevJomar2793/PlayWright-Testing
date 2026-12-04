import { test, expect } from "@playwright/test";

test("Add Worker in Seller Module", async ({ page }) => {
  const uniqueId = Date.now().toString().slice(-8);
  const username = process.env.SCA_USERNAME ?? "sca";
  const password = process.env.SCA_PASSWORD ?? "@";
  const worker = {
    lastName: "SCA",
    firstName: "Test",
    email: `worker${uniqueId}@test.com`,
    password: "1234555",
    mobileNumber: "2222222222",
    username: `Test${uniqueId}`,
  };

  await page.goto("https://www-test.scrapcatapp.com/");

  await page
    .getByRole("textbox", { name: "Username", exact: true })
    .fill(username);
  await page
    .getByRole("textbox", { name: "UserPasswordname", exact: true })
    .fill(password);
  await page.getByRole("button", { name: /Log in/i }).click();

  await expect(
    page.getByText("Seller Account", { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await page.getByText("Seller Account", { exact: true }).click();

  await page.getByRole("link", { name: "Edit Workers" }).click();
  await page.getByRole("button", { name: "Add Worker" }).click();

  await page
    .getByRole("textbox", { name: "Last Name", exact: true })
    .fill(worker.lastName);
  await page
    .getByRole("textbox", { name: "First Name", exact: true })
    .fill(worker.firstName);
  await page
    .getByRole("textbox", { name: "E-mail Address", exact: true })
    .fill(worker.email);
  await page
    .getByRole("textbox", { name: "Password", exact: true })
    .fill(worker.password);
  await page
    .getByRole("textbox", { name: "Mobile Number", exact: true })
    .fill(worker.mobileNumber);
  await page
    .getByRole("textbox", { name: "User Name", exact: true })
    .fill(worker.username);

  await page.getByRole("button", { name: "Save Worker Info" }).click();

  await expect(page.getByText(worker.username, { exact: true })).toBeVisible();
});
