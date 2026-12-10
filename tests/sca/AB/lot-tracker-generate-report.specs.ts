import { stat } from "node:fs/promises";
import { expect, test, type FrameLocator, type Page } from "@playwright/test";

const buyerAccount = "A_B";
const sellerTargets = [
  { name: "All PYP Sellers", type: "group" },
  { name: "All Fenix Sellers", type: "group" },
  { name: "aap", type: "seller" },
  { name: "907mechanic", type: "seller", noLots: true },
] as const;

// Sign in as Appraisal Boss and open the LOT Tracker report page.
async function openReportPage(page: Page) {
  const username = process.env.QA_USERNAME;
  const password = process.env.QA_PASSWORD;

  if (!username || !password) {
    throw new Error("Add QA_USERNAME and QA_PASSWORD to the root .env file.");
  }

  // Sign in and open the LOT Tracker report page.
  await page.goto("https://www-test.scrapcatapp.com/");
  await page.getByRole("textbox", { name: "Username" }).fill(username);
  await page.getByRole("textbox", { name: "UserPasswordname" }).fill(password);
  await page.getByRole("button", { name: /Log in/i }).click();
  await expect(page.getByText("Appraisal Boss", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await page.getByText("Appraisal Boss", { exact: true }).click();
  await page.getByRole("link", { name: "LOT Tracker" }).click();
}

// Choose Buyer or Seller and check that the dropdown shows the selected type.
async function selectUserType(reportFrame: FrameLocator, userType: string) {
  const userTypeDropdown = reportFrame.getByRole("combobox").nth(0);
  await userTypeDropdown.click();
  await reportFrame
    .getByRole("option", { name: userType, exact: true })
    .click();
  await expect(userTypeDropdown).toContainText(userType);
}

// Search for an account and choose it from the matching suggestion group.
async function selectAccount(
  reportFrame: FrameLocator,
  account: { name: string; type: "buyer" | "group" | "seller" },
) {
  const accountDropdown = reportFrame.getByRole("combobox").nth(1);
  await accountDropdown.click();
  await reportFrame
    .getByRole("dialog")
    .getByRole("combobox")
    .fill(account.name);

  const suggestions = reportFrame.getByRole("listbox", {
    name: "Suggestions",
  });
  const accountOption =
    account.type === "group"
      ? suggestions
          .getByRole("group", { name: "Groups" })
          .getByRole("option", { name: account.name, exact: true })
      : suggestions
          .getByRole("group", {
            name:
              account.type === "buyer"
                ? /^Buyers \(\d+\)$/
                : /^Sellers \(\d+\)$/,
          })
          .getByRole("option", { name: account.name, exact: false });

  await expect(accountOption).toBeVisible();
  await accountOption.click();
  await expect(accountDropdown).toContainText(account.name);
}

// Generate a report and check the download, filename, and nonempty file size.
async function generateAndCheckReport(
  page: Page,
  reportFrame: FrameLocator,
  selectedAccount: string,
) {
  const generateButton = reportFrame.getByRole("button", {
    name: "Generate Report",
    exact: true,
  });
  await expect(generateButton).toBeEnabled();

  // Wait for the Excel file instead of using a fixed delay.
  const downloadPromise = page.waitForEvent("download", { timeout: 60000 });
  await generateButton.click();
  const download = await downloadPromise;

  expect(await download.failure()).toBeNull();
  expect(download.suggestedFilename().toLowerCase()).toContain(
    selectedAccount.replace(/ /g, "_").toLowerCase(),
  );

  // Confirm the generated report file is not empty.
  const reportPath = await download.path();
  const reportFile = await stat(reportPath);
  expect(reportFile.size).toBeGreaterThan(0);
}

// Check the expected message for a seller that has no lots to report.
async function generateAndCheckNoLotsToast(reportFrame: FrameLocator) {
  const generateButton = reportFrame.getByRole("button", {
    name: "Generate Report",
    exact: true,
  });
  await expect(generateButton).toBeEnabled();

  const title = reportFrame.getByText("No LOTs found", { exact: true });
  const message = reportFrame.getByText(
    "907mechanic has no LOTs in the tracker.",
    { exact: true },
  );

  // The no-data toast can disappear quickly, so observe it while clicking.
  await Promise.all([
    expect(title).toBeVisible(),
    expect(message).toBeVisible(),
    generateButton.click(),
  ]);
}

// Check buyer and seller report downloads, including the seller with no lots.
test("Generate Buyer and Seller reports one account at a time", async ({
  page,
}) => {
  test.setTimeout(300000);

  // ==================================================
  // TEST PROCEDURE 1: Log in and open the LOT Tracker report page
  // ==================================================
  await openReportPage(page);
  // The report controls are inside the embedded LOT Tracker page.
  const reportFrame = page.frameLocator("#iframenextjs");

  // ==================================================
  // TEST PROCEDURE 2: Generate and verify the Buyer report
  // ==================================================
  await selectUserType(reportFrame, "Buyer");
  await selectAccount(reportFrame, { name: buyerAccount, type: "buyer" });
  await generateAndCheckReport(page, reportFrame, buyerAccount);

  // ==================================================
  // TEST PROCEDURE 3: Generate and verify Seller reports
  // ==================================================
  for (let index = 0; index < sellerTargets.length; index += 1) {
    await selectUserType(reportFrame, "Seller");
    const target = sellerTargets[index];
    await selectAccount(reportFrame, target);
    if ("noLots" in target && target.noLots) {
      // Verify the expected no-LOTs response for this Seller.
      await generateAndCheckNoLotsToast(reportFrame);
    } else {
      await generateAndCheckReport(page, reportFrame, target.name);
    }

    if (index < sellerTargets.length - 1) {
      // Switch to Buyer to clear the previous Seller selection.
      await selectUserType(reportFrame, "Buyer");
      await expect(reportFrame.getByRole("combobox").nth(1)).not.toContainText(
        target.name,
      );
    }
  }
});
