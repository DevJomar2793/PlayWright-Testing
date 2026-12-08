import { expect, test } from "@playwright/test";

// Save a new sold amount for lot ER8K and check the success confirmation.
test("Administrator can update the sold amount for LOT ER8K", async ({
  page,
}) => {
  // Load the administrator credentials and check that both values are provided.
  const username = process.env.PMCS_USERNAME;
  const password = process.env.PMCS_PASSWORD;

  if (!username || !password) {
    throw new Error(
      "Add PMCS_USERNAME and PMCS_PASSWORD to the root .env file.",
    );
  }

  // Open the application and submit the login credentials.
  await page.goto("https://www-test.scrapcatapp.com/", {
    waitUntil: "commit",
  });

  const usernameInput = page.getByRole("textbox", {
    name: "Username",
    exact: true,
  });
  const passwordInput = page.getByRole("textbox", {
    name: "UserPasswordname",
    exact: true,
  });
  await expect(usernameInput).toBeVisible({ timeout: 30000 });
  await usernameInput.fill(username);
  await passwordInput.fill(password);
  await page.getByRole("button", { name: /Log in/i }).click();

  // Select the Administrator account after login.
  const administrator = page.getByText("Administrator", {
    exact: true,
  });
  await expect(
    administrator,
    "Login did not reach account selection. Verify PMCS_USERNAME and PMCS_PASSWORD.",
  ).toBeVisible({ timeout: 30000 });
  await administrator.click();

  await expect(
    page.getByText("Administrator Dashboard", { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  // Open the tool used to change a lot's winning bid amount.
  await page.getByText("Tools", { exact: true }).click();
  await page.getByText("Modify Winning Bid", { exact: true }).click();

  // Search for lot ER8K and wait until the search can be submitted.
  const lotInput = page.getByRole("textbox", { name: "Input LOT #/s" });
  const searchLotsButton = page.getByRole("button", { name: "Search LOT/s" });
  await expect(lotInput).toBeVisible();
  await lotInput.clear();
  await lotInput.pressSequentially("ER8K");
  await expect(lotInput).toHaveValue("ER8K");
  await expect(searchLotsButton).toBeEnabled({ timeout: 15000 });
  await searchLotsButton.click();

  // Fill the new sold amount and check the entered value.
  const soldAmountInput = page.locator("#ER8K__new-bid");
  await expect(soldAmountInput).toBeVisible();
  await soldAmountInput.fill("36827");
  await expect(soldAmountInput).toHaveValue("36827");

  // Save the amount once the button is enabled.
  const saveButton = page.getByRole("button", { name: "Save Amount" });
  await expect(saveButton).toBeEnabled();
  await saveButton.click();

  // Wait for the confirmation and close it with OK.
  const successConfirmation = page.getByRole("button", {
    name: "OK",
    exact: true,
  });
  await expect(successConfirmation).toBeVisible({ timeout: 30000 });
  await successConfirmation.click();
});
