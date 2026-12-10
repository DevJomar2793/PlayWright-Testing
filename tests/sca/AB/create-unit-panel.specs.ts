import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const APP_URL = "https://www-test.scrapcatapp.com/";
const UNIT_NUMBER = "KNLC6A";
const CLAIM_COMMENT = "Test Comment";
const TEST_IMAGE_PATH = resolve(
  __dirname,
  "../../test-images/test-image.png",
);
const UI_TIMEOUT = 15000;

// Save an audit claim with a fullness selection, a comment, and a pasted image.
test("Save a unit audit claim with a pasted image and comment", async ({ page }) => {
  const username = process.env.QA_USERNAME;
  const password = process.env.QA_PASSWORD;

  if (!username || !password) {
    throw new Error("Add QA_USERNAME and QA_PASSWORD to the root .env file.");
  }

  // Allow clipboard access so the test can paste its image into the editor.
  await page.context().grantPermissions(
    ["clipboard-read", "clipboard-write"],
    { origin: new URL(APP_URL).origin },
  );

  // ==================================================
  // TEST PROCEDURE 1: Log in to the application
  // ==================================================
  await page.goto(APP_URL);

  const usernameInput = page.getByRole("textbox", {
    name: "Username",
    exact: true,
  });
  const passwordInput = page.getByRole("textbox", {
    name: "UserPasswordname",
    exact: true,
  });

  await expect(usernameInput).toBeVisible();
  await expect(passwordInput).toBeVisible();
  await usernameInput.fill(username);
  await passwordInput.fill(password);
  await page.getByRole("button", { name: /Log in/i }).click();

  // ==================================================
  // TEST PROCEDURE 2: Select the Appraisal Boss account
  // ==================================================
  const appraisalBoss = page.getByText("Appraisal Boss");
  await expect(appraisalBoss).toBeVisible({ timeout: UI_TIMEOUT });
  await appraisalBoss.click();

  // ==================================================
  // TEST PROCEDURE 3: Open Create Unit Panel
  // ==================================================
  const createUnitPanelLink = page.getByText("Create Unit Panel", {
    exact: true,
  });
  await expect(createUnitPanelLink).toBeVisible();
  await createUnitPanelLink.click();

  const createUnitPanelPopup = page.locator(
    ".lookupUnitPanel_popup-overlay",
  );
  await expect(createUnitPanelPopup).toBeVisible();

  // ==================================================
  // TEST PROCEDURE 4: Search for the unit
  // ==================================================
  const unitNumberInput = createUnitPanelPopup.getByRole("textbox", {
    name: "Input Number",
    exact: true,
  });
  const searchUnitButton = createUnitPanelPopup.getByRole("button", {
    name: "Search Unit",
    exact: true,
  });

  await expect(unitNumberInput).toBeVisible();
  await unitNumberInput.fill(UNIT_NUMBER);
  await searchUnitButton.click();

  const unitSelectionPopup = page.locator(".selectUnitPanel_popup-overlay");
  await expect(unitSelectionPopup).toBeVisible({ timeout: UI_TIMEOUT });

  // ==================================================
  // TEST PROCEDURE 5: Open Unit Panel and return
  // ==================================================
  const openUnitPanelButton = unitSelectionPopup.getByRole("button", {
    name: "Unit Panel",
    exact: true,
  });
  await expect(openUnitPanelButton).toBeVisible();
  await openUnitPanelButton.click();

  const unitPanelPopup = page.locator(".unitPanel_popup-overlay");
  await expect(unitPanelPopup).toBeVisible({ timeout: UI_TIMEOUT });

  const backToUnitSelectionButton = unitPanelPopup.getByRole("button", {
    name: "Back",
    exact: true,
  });
  await expect(backToUnitSelectionButton).toBeVisible();
  await backToUnitSelectionButton.click();
  await expect(unitSelectionPopup).toBeVisible({ timeout: UI_TIMEOUT });

  // ==================================================
  // TEST PROCEDURE 6: Open Unit Audit Panel
  // ==================================================
  const openUnitAuditPanelButton = unitSelectionPopup.getByRole("button", {
    name: "Unit Audit Panel",
    exact: true,
  });
  await expect(openUnitAuditPanelButton).toBeVisible();
  await openUnitAuditPanelButton.click();

  const auditSection = page.locator(".image-audit__audit-section");
  await expect(auditSection).toBeVisible({ timeout: UI_TIMEOUT });

  // ==================================================
  // TEST PROCEDURE 7: Set fullness and enter the claim comment
  // ==================================================
  const fullnessSelect = auditSection.locator(
    "#unit-audit-panel__fullness",
  );
  await expect(fullnessSelect).toBeVisible();
  await fullnessSelect.selectOption("3");
  await expect(fullnessSelect).toHaveValue("3");

  const claimCommentEditor = auditSection
    .locator(".panel-comments")
    .getByRole("textbox");
  await expect(claimCommentEditor).toBeVisible();
  await claimCommentEditor.click();
  await claimCommentEditor.fill(CLAIM_COMMENT);
  await expect(claimCommentEditor).toHaveText(CLAIM_COMMENT);

  // ==================================================
  // TEST PROCEDURE 8: Paste an image into the Buyer Fullness editor
  // ==================================================
  const imagePasteEditorFrame = auditSection
    .locator(".note-editor.note-frame")
    .first();
  await expect(imagePasteEditorFrame).toBeVisible();

  // Read the test image and copy its PNG data to the browser clipboard.
  const imageBuffer = readFileSync(TEST_IMAGE_PATH);
  await page.evaluate(async (imageDataUrl) => {
    const response = await fetch(imageDataUrl);
    const blob = await response.blob();

    await navigator.clipboard.write([
      new ClipboardItem({
        [blob.type]: blob,
      }),
    ]);
  }, `data:image/png;base64,${imageBuffer.toString("base64")}`);

  // Focus the editor and use the paste shortcut for the current operating system.
  const imagePasteTextbox = page.getByRole("textbox").nth(1);
  await expect(imagePasteTextbox).toBeVisible();
  await imagePasteTextbox.click();
  await imagePasteTextbox.press(
    process.platform === "darwin" ? "Meta+V" : "Control+V",
  );

  // Check that the image appears and the claim comment is still present.
  const pastedImage = imagePasteEditorFrame
    .locator(".note-editable img")
    .first();
  await expect(pastedImage).toBeVisible({ timeout: UI_TIMEOUT });
  await expect(pastedImage).toHaveAttribute("src", /.+/);
  await expect(claimCommentEditor).toContainText(CLAIM_COMMENT);

  // ==================================================
  // TEST PROCEDURE 9: Save and confirm the audit claim
  // ==================================================
  const saveClaimButton = page.getByRole("button", {
    name: "Save Claim",
    exact: true,
  });
  await expect(saveClaimButton).toBeEnabled();
  await saveClaimButton.click();

  const saveClaimDialog = page.getByRole("dialog");
  await expect(saveClaimDialog).toBeVisible({ timeout: UI_TIMEOUT });
  await saveClaimDialog
    .getByRole("button", { name: "Save Claim", exact: true })
    .click();

  const confirmationButton = page.getByRole("button", {
    name: "OK",
    exact: true,
  });
  await expect(confirmationButton).toBeVisible({ timeout: UI_TIMEOUT });
  await confirmationButton.click();
});
