import { test, expect } from "@playwright/test";

// Create a worker with a unique username and check that it appears after saving.
test("Add Worker in Seller Module", async ({ page }) => {
  // ==================================================
  // TEST PROCEDURE 1: Prepare unique worker test data
  // ==================================================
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

  // ==================================================
  // TEST PROCEDURE 2: Open the application login page
  // ==================================================
  await page.goto("https://www-test.scrapcatapp.com/");

  // ==================================================
  // TEST PROCEDURE 3: Log in to the Seller account
  // ==================================================
  await page
    .getByRole("textbox", { name: "Username", exact: true })
    .fill(username);
  await page
    .getByRole("textbox", { name: "UserPasswordname", exact: true })
    .fill(password);
  await page.getByRole("button", { name: /Log in/i }).click();

  // ==================================================
  // TEST PROCEDURE 4: Verify and open Seller Account
  // ==================================================
  await expect(
    page.getByText("Seller Account", { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await page.getByText("Seller Account", { exact: true }).click();

  // ==================================================
  // TEST PROCEDURE 5: Open the Add Worker form
  // ==================================================
  await page.getByRole("link", { name: "Edit Workers" }).click();
  await page.getByRole("button", { name: "Add Worker" }).click();

  // ==================================================
  // TEST PROCEDURE 6: Enter the worker details
  // ==================================================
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

  // ==================================================
  // TEST PROCEDURE 7: Save the worker information
  // ==================================================
  await page.getByRole("button", { name: "Save Worker Info" }).click();

  // ==================================================
  // TEST PROCEDURE 8: Verify the worker was added
  // ==================================================
  await expect(page.getByText(worker.username, { exact: true })).toBeVisible();
});
