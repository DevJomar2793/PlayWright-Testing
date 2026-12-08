import { expect, test } from "@playwright/test";

const LOGIN_URL = "https://cdb.dev.ckt.ph/login";

const VIEWPORTS = [
  { name: "desktop-1920", width: 1920, height: 1080 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "desktop-1366", width: 1366, height: 768 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "mobile-375", width: 375, height: 812 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-430", width: 430, height: 932 },
] as const;

// Attach a screenshot when a test ends with an unexpected result.
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) {
    await testInfo.attach("failure-screenshot", {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png",
    });
  }
});

for (const viewport of VIEWPORTS) {
  // Check branding, form alignment, and responsive layout without submitting credentials.
  test(
    `CDB login layout is usable at ${viewport.name}`,
    async ({ page }, testInfo) => {
      // Procedure 1: Open the login page at the target viewport and wait for visual assets.
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto(LOGIN_URL, { waitUntil: "domcontentloaded" });
      await page.evaluate(async () => {
        await document.fonts.ready;
      });

      const logoImage = page.locator("img").first();
      await expect(logoImage).toBeVisible();
      await logoImage.evaluate(async (image) => {
        if (!(image instanceof HTMLImageElement)) {
          throw new Error("The page logo is not an image.");
        }
        await image.decode();
      });

      // Procedure 2: Verify the branding and the responsive story panel.
      await expect(
        page.getByRole("link", { name: "SCA Contact Database home" }),
      ).toBeVisible();
      const storyPanel = page.getByRole("region", {
        name: "About your workspace",
      });
      const loginPanel = page.getByRole("region", {
        name: "Log in to your workspace",
      });

      await expect(storyPanel).toBeVisible();
      const storyHeading = page.getByRole("heading", {
        name: "A little more personal.",
        exact: true,
      });
      if (viewport.width < 768) {
        await expect(storyHeading).toBeHidden();
      } else {
        await expect(storyHeading).toBeVisible();
      }
      await expect(loginPanel).toBeVisible();

      // Procedure 3: Verify the login form controls without submitting credentials.
      await expect(
        page.getByRole("heading", { name: "Welcome back.", exact: true }),
      ).toBeVisible();
      const backLink = page.getByRole("link", {
        name: "Back to home",
        exact: true,
      });
      const emailInput = page.getByRole("textbox", {
        name: "Email address",
        exact: true,
      });
      const passwordInput = page.getByRole("textbox", {
        name: "Password",
        exact: true,
      });
      const showPasswordButton = page.getByRole("button", {
        name: "Show password",
        exact: true,
      });
      const loginButton = page.getByRole("button", {
        name: "Log in",
        exact: true,
      });
      const emailField = emailInput.locator("xpath=..");
      const passwordField = passwordInput.locator("xpath=..");

      await expect(backLink).toBeVisible();
      await expect(emailInput).toBeVisible();
      await expect(passwordInput).toBeVisible();
      await expect(showPasswordButton).toBeVisible();
      await expect(loginButton).toBeVisible();
      await expect(
        page.getByText("A small hello. A world of connections.", {
          exact: true,
        }),
      ).toBeVisible();

      // Procedure 4: Check for horizontal overflow, clipped controls, and form misalignment.
      const pageMetrics = await page.evaluate(() => ({
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
      }));
      expect(pageMetrics.documentWidth).toBeLessThanOrEqual(
        pageMetrics.viewportWidth,
      );
      expect(pageMetrics.bodyWidth).toBeLessThanOrEqual(
        pageMetrics.viewportWidth,
      );

      const panelBox = await loginPanel.boundingBox();
      if (!panelBox) {
        throw new Error("The visible login panel has no bounding box.");
      }

      const controls = [
        { name: "Back to home link", locator: backLink },
        { name: "Email field", locator: emailField },
        { name: "Password field", locator: passwordField },
        { name: "Log in button", locator: loginButton },
      ];
      const controlBoxes = await Promise.all(
        controls.map(({ locator }) => locator.boundingBox()),
      );

      controlBoxes.forEach((box, index) => {
        const control = controls[index];
        if (!box || !control) {
          throw new Error("A visible login control has no bounding box.");
        }
        expect(
          box.x,
          `${control.name} should stay in the login panel`,
        ).toBeGreaterThanOrEqual(panelBox.x);
        expect(
          box.x + box.width,
          `${control.name} should stay in the login panel`,
        ).toBeLessThanOrEqual(panelBox.x + panelBox.width);
      });

      const [emailBox, passwordBox, loginBox] = controlBoxes.slice(1);
      if (!emailBox || !passwordBox || !loginBox) {
        throw new Error("A login form control has no bounding box.");
      }
      expect(Math.abs(emailBox.x - passwordBox.x)).toBeLessThanOrEqual(1);
      // Compare the complete field wrappers, not the inset text-input boxes.
      expect(Math.abs(emailBox.x - loginBox.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(emailBox.width - passwordBox.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(emailBox.width - loginBox.width)).toBeLessThanOrEqual(1);
      expect(emailBox.y + emailBox.height).toBeLessThan(passwordBox.y);
      expect(passwordBox.y + passwordBox.height).toBeLessThan(loginBox.y);

      if (viewport.width >= 768) {
        const storyBox = await storyPanel.boundingBox();
        if (!storyBox) {
          throw new Error("The visible story panel has no bounding box.");
        }
        expect(storyBox.x + storyBox.width).toBeLessThanOrEqual(panelBox.x);
      }

      // Procedure 5: Save a full-page screenshot for visual review and test evidence.
      const screenshot = await page.screenshot({
        path: testInfo.outputPath(`cdb-login-${viewport.name}.png`),
        fullPage: true,
      });
      await testInfo.attach("responsive-login-page", {
        body: screenshot,
        contentType: "image/png",
      });
    },
  );
}
