import { test, expect } from "@playwright/test";

test("Buyer submits a bid and captures entry and success screens", async ({
  page,
}, testInfo) => {
  const username = process.env.PM_USERNAME;
  const password = process.env.PM_PASSWORD;

  if (!username || !password) {
    throw new Error("Add PM_USERNAME and PM_PASSWORD to the root .env file.");
  }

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
  const buyerAccount = page.getByText("Buyer Account", { exact: true });
  await expect(
    buyerAccount,
    "Login did not reach Buyer Account. Verify PM_USERNAME and PM_PASSWORD and check for a login error.",
  ).toBeVisible({ timeout: 30000 });
  await buyerAccount.click();
  await page
    .getByRole("link", { name: "SCA Marketplace", exact: true })
    .click();
  const targetLot = page.getByRole("link", {
    name: /Zip Code 77037.*LOT # HVMD/,
  });
  await expect(targetLot).toBeVisible({ timeout: 30000 });
  await targetLot.click();

  await page.getByRole("button", { name: "Modify Bid" }).click();
  const bidInput = page.locator("#unit-bid-input");
  await bidInput.fill("5000");
  await expect(bidInput).toHaveValue("5000");

  await page.screenshot({
    path: testInfo.outputPath("bid-entered-before-submit.png"),
    fullPage: true,
  });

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
