import { expect, test } from "@playwright/test";

// Use a phone-sized screen with mobile and touch settings.
test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});

// Check that a mobile user can open LOT Tracker from the Appraisal Boss dashboard.
test("LOT Tracker loads on a mobile viewport", async ({ page }) => {
  // Load the QA credentials and check that both values are available.
  const username = process.env.QA_USERNAME;
  const password = process.env.QA_PASSWORD;

  if (!username || !password) {
    throw new Error("Add QA_USERNAME and QA_PASSWORD to the root .env file.");
  }

  // Open the login page and submit the configured credentials.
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

  // Choose the Appraisal Boss account after login.
  const appraisalBoss = page.getByText("Appraisal Boss", { exact: true });
  await expect(appraisalBoss).toBeVisible({ timeout: 15000 });
  await appraisalBoss.click();

  await expect(
    page.getByText("Appraiser Boss Dashboard", { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  // Expand the mobile navigation so the LOT Tracker link is available.
  await page.locator(".ExpanderImg").click();

  const lotTrackerLink = page.getByRole("link", {
    name: "LOT Tracker",
    exact: true,
  });
  await expect(lotTrackerLink).toBeVisible();
  await lotTrackerLink.click();

  // Check the LOTs label inside the embedded tracker to confirm it loaded.
  const lotTrackerFrame = page.frameLocator("#iframenextjs");
  await expect(
    lotTrackerFrame.getByText("LOTs", { exact: true }).first(),
  ).toBeVisible({ timeout: 15000 });
});
