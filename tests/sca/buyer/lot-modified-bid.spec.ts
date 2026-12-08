import { test, expect } from "@playwright/test";

// Submit a buyer bid for lot HVMD and capture the entry and success screens.
test("Buyer submits a bid and captures entry and success screens", async ({
  page,
}, testInfo) => {
  // Load the buyer credentials and stop clearly if either value is missing.
  const username = process.env.PM_USERNAME;
  const password = process.env.PM_PASSWORD;

  if (!username || !password) {
    throw new Error("Add PM_USERNAME and PM_PASSWORD to the root .env file.");
  }

  // Open the login page, enter the credentials, and submit the form.
  await page.goto("https://www-test.scrapcatapp.com/");
  const usernameInput = page.getByRole("textbox", {
    name: "Username",
    exact: true,
  });
  await usernameInput.fill(username);
  await page
    .getByRole("textbox", { name: "UserPasswordname", exact: true })
    .fill(password);
  await page.getByRole("button", { name: /Log in/i }).click();
  // Wait for account selection, then open the buyer marketplace.
  const buyerAccount = page.getByText("Buyer Account", { exact: true });
  await expect(
    buyerAccount,
    "Login did not reach Buyer Account. Verify PM_USERNAME and PM_PASSWORD and check for a login error.",
  ).toBeVisible({ timeout: 30000 });
  await buyerAccount.click();
  await page
    .getByRole("link", { name: "SCA Marketplace", exact: true })
    .click();
  // Find lot HVMD in ZIP code 77037 and open its bid details.
  const targetLot = page.getByRole("link", {
    name: /Zip Code 77037.*LOT # HVMD/,
  });
  await expect(targetLot).toBeVisible({ timeout: 30000 });
  await targetLot.click();

  // Enter the new bid amount and check the field before submitting.
  await page.getByRole("button", { name: "Modify Bid" }).click();
  const bidInput = page.locator("#unit-bid-input");
  await bidInput.fill("5000");
  await expect(bidInput).toHaveValue("5000");

  await page.screenshot({
    // Keep evidence of the amount entered before submitting it.
    path: testInfo.outputPath("bid-entered-before-submit.png"),
    fullPage: true,
  });

  // Submit the bid, then confirm the amount in the confirmation dialog.
  await page.getByRole("button", { name: "Submit Bid" }).click();
  const submitConfirmation = page.getByRole("dialog", {
    name: "Confirm Bid Amount",
  });
  await expect(submitConfirmation).toBeVisible();
  const confirmBidButton = submitConfirmation.getByRole("button", {
    name: "Submit Bid",
    exact: true,
  });
  await expect(confirmBidButton).toBeEnabled();
  await confirmBidButton.click();
  await expect(submitConfirmation).toBeHidden({ timeout: 30000 });

  // Wait for success, capture the confirmation, and dismiss it with OK.
  const successConfirmation = page.getByRole("button", {
    name: "OK",
    exact: true,
  });
  await expect(successConfirmation).toBeVisible({ timeout: 30000 });

  await page.screenshot({
    path: testInfo.outputPath("bid-success-confirmation.png"),
    fullPage: true,
  });
  await successConfirmation.click();
});
