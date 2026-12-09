import { expect, test, type Locator } from "@playwright/test";
import { inspectTextLayout } from "./helpers/landing-layout";

const LANDING_PAGE_URL = "https://cdb.dev.ckt.ph/";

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

type Box = { x: number; y: number; width: number; height: number };

function boxesOverlap(first: Box, second: Box): boolean {
  return (
    first.x < second.x + second.width &&
    first.x + first.width > second.x &&
    first.y < second.y + second.height &&
    first.y + first.height > second.y
  );
}

async function getBox(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("A visible page element has no bounding box.");
  return box;
}

// Capture both the page and viewport when a layout assertion fails.
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) {
    for (const fullPage of [true, false]) {
      const name = fullPage ? "failure-page" : "failure-viewport";
      await testInfo.attach(name, {
        body: await page.screenshot({
          path: testInfo.outputPath(name + ".png"),
          fullPage,
        }),
        contentType: "image/png",
      });
    }
  }
});

for (const viewport of VIEWPORTS) {
  test.describe(viewport.name, () => {
    test.use({
      isMobile: viewport.width < 768,
      hasTouch: viewport.width <= 1024,
    });

    test(`CDB landing page is responsive at ${viewport.name}`, async ({ page }, testInfo) => {
      const brandLink = page.getByRole("link", {
        name: "SCA Contact Database home", exact: true,
      }).first();
      const logo = page.locator("header img").first();
      const homeLink = page.getByRole("link", { name: "Home", exact: true });
      const loginLink = page.getByRole("link", { name: "Log in", exact: true });
      const heroHeading = page.getByRole("heading", {
        name: /Good connections\.\s*Great follow-ups\./,
      });
      const workspaceLink = page.getByRole("link", {
        name: "Open your workspace", exact: true,
      }).first();
      const howItWorksLink = page.getByRole("link", {
        name: "See how it works", exact: true,
      });
      const backToTopLink = page.getByRole("link", { name: "Back to top", exact: true });

      // Procedure 1: Load the landing page at the target viewport.
      await test.step("1. Load the landing page and verify branding", async () => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto(LANDING_PAGE_URL, { waitUntil: "domcontentloaded" });
        await page.evaluate(async () => { await document.fonts.ready; });
        await expect(page).toHaveTitle("SCA Contact Database");
        await expect(brandLink).toBeVisible();
        await expect(logo).toBeVisible();
        await logo.evaluate(async image => {
          if (!(image instanceof HTMLImageElement)) throw new Error("The header logo is not an image.");
          await image.decode();
        });
      });

      // Procedure 2: Verify the existing navigation, sections, and primary actions.
      await test.step("2. Verify navigation, hero, features, and actions", async () => {
        await expect(page.getByRole("main")).toBeVisible();
        await expect(homeLink).toBeVisible();
        await expect(loginLink).toBeVisible();
        await expect(heroHeading).toBeVisible();
        await expect(page.getByRole("heading", { name: "Your attendees.", exact: true })).toBeVisible();
        await expect(workspaceLink).toBeVisible();
        await expect(howItWorksLink).toBeVisible();
        await expect(page.getByRole("heading", {
          name: "Small details. Stronger connections.", exact: true,
        })).toBeVisible();
        await expect(page.getByRole("heading", { name: /Behind every email/ })).toBeVisible();
        await expect(page.getByRole("heading", {
          name: "Less busywork. More possibility.",
        })).toBeVisible();
        await expect(page.getByRole("heading", {
          name: /Your next great conversation starts with a little hello/,
        })).toBeVisible();
        await expect(backToTopLink).toBeVisible();
        await expect(loginLink).toHaveAttribute("href", "/login");
        await expect(workspaceLink).toHaveAttribute("href", "/login");
      });

      // Procedure 3: Check overlap, alignment, and spacing without fixing design dimensions.
      await test.step("3. Check control bounds, overlap, alignment, and spacing", async () => {
        const controls = [
          { name: "Brand link", locator: brandLink },
          { name: "Home link", locator: homeLink },
          { name: "Log in link", locator: loginLink },
          { name: "Workspace link", locator: workspaceLink },
          { name: "How it works link", locator: howItWorksLink },
        ];
        for (const control of controls) {
          const box = await getBox(control.locator);
          expect(box.x, control.name + " should stay inside the left viewport edge").toBeGreaterThanOrEqual(0);
          expect(box.x + box.width, control.name + " should stay inside the right viewport edge").toBeLessThanOrEqual(viewport.width);
        }

        const headingBox = await getBox(heroHeading);
        const workspaceBox = await getBox(workspaceLink);
        const howItWorksBox = await getBox(howItWorksLink);
        expect(boxesOverlap(headingBox, workspaceBox)).toBe(false);
        expect(boxesOverlap(workspaceBox, howItWorksBox)).toBe(false);

        const description = page.getByRole("region", {
          name: "Good connections. Great follow-ups.", exact: true,
        }).locator("p").first();
        const descriptionBox = await getBox(description);
        expect(descriptionBox.y).toBeGreaterThan(headingBox.y + headingBox.height);
        expect(workspaceBox.y).toBeGreaterThan(descriptionBox.y + descriptionBox.height);
        expect(Math.abs(headingBox.x - descriptionBox.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(headingBox.x - workspaceBox.x)).toBeLessThanOrEqual(1);

        const headerLinks = await page.locator("header a:visible").all();
        const headerBoxes = await Promise.all(headerLinks.map(getBox));
        const brandCenter = headerBoxes[0].y + headerBoxes[0].height / 2;
        for (let i = 0; i < headerBoxes.length; i++) {
          const box = headerBoxes[i];
          expect(Math.abs(box.y + box.height / 2 - brandCenter), "Header controls should be vertically aligned").toBeLessThanOrEqual(1);
          for (let j = i + 1; j < headerBoxes.length; j++) {
            expect(boxesOverlap(box, headerBoxes[j]), "Header controls must not overlap").toBe(false);
          }
        }

        const cards = page.locator("#workspace article");
        await expect(cards).toHaveCount(3);
        const cardBoxes = await Promise.all((await cards.all()).map(getBox));
        for (let i = 0; i < cardBoxes.length; i++) {
          for (let j = i + 1; j < cardBoxes.length; j++) {
            const first = cardBoxes[i], second = cardBoxes[j];
            expect(boxesOverlap(first, second), "Feature cards must not overlap").toBe(false);
            // Cards sharing a row should have matching top and bottom edges.
            if (first.y < second.y + second.height && second.y < first.y + first.height) {
              expect(Math.abs(first.y - second.y)).toBeLessThanOrEqual(1);
              expect(Math.abs(first.y + first.height - second.y - second.height)).toBeLessThanOrEqual(1);
              expect(second.x - first.x - first.width, "Cards need positive spacing").toBeGreaterThan(0);
            }
          }
        }

        const footerLinks = await page.locator("footer a").all();
        const footerBoxes = await Promise.all(footerLinks.map(getBox));
        for (let i = 0; i < footerBoxes.length; i++) {
          expect(footerBoxes[i].x).toBeGreaterThanOrEqual(0);
          expect(footerBoxes[i].x + footerBoxes[i].width).toBeLessThanOrEqual(viewport.width);
          for (let j = i + 1; j < footerBoxes.length; j++) {
            expect(boxesOverlap(footerBoxes[i], footerBoxes[j]), "Footer links must not overlap").toBe(false);
          }
        }
      });

      // Procedure 4: Detect horizontal overflow and clipped functional text.
      await test.step("4. Check horizontal overflow and clipped text", async () => {
        const layout = await page.evaluate(inspectTextLayout);
        await testInfo.attach("layout-metrics", {
          body: JSON.stringify(layout, null, 2), contentType: "application/json",
        });
        expect(layout.documentWidth, `Document overflows horizontally at ${viewport.width}px`).toBeLessThanOrEqual(layout.viewportWidth);
        expect(layout.bodyWidth).toBeLessThanOrEqual(layout.viewportWidth);
        expect(layout.clipped, "Visible page copy must not be clipped").toEqual([]);
      });

      // Procedure 5: Save the existing full-page visual evidence.
      await test.step("5. Save a full-page screenshot", async () => {
        await testInfo.attach("responsive-landing-page", {
          body: await page.screenshot({
            path: testInfo.outputPath(`cdb-landing-${viewport.name}.png`), fullPage: true,
          }),
          contentType: "image/png",
        });
      });

      // Procedure 6: Check each observed interactive preview tab.
      await test.step("6. Verify preview tabs remain usable and unclipped", async () => {
        for (const name of ["Templates", "Campaigns", "Attendees 3"]) {
          const tab = page.getByRole("tab", { name, exact: true });
          await tab.click();
          await expect(tab).toHaveAttribute("aria-selected", "true");
          const panel = page.getByRole("tabpanel", { name, exact: true });
          await expect(panel).toBeVisible();
          const panelBox = await getBox(panel);
          const tabsBox = await getBox(page.getByRole("tablist", {
            name: "Explore the example workspace", exact: true,
          }));
          expect(panelBox.y, "Tab content must not cover the tabs").toBeGreaterThanOrEqual(tabsBox.y + tabsBox.height - 1);
          const layout = await page.evaluate(inspectTextLayout);
          expect(layout.clipped, `Text must fit with ${name} selected`).toEqual([]);
          expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth);
        }
      });

      // Procedure 7: Verify the observed in-page navigation targets.
      await test.step("7. Verify How it works and Back to top links", async () => {
        await howItWorksLink.click();
        await expect(page).toHaveURL(new URL("#how-it-works", LANDING_PAGE_URL).href);
        const heading = page.getByRole("heading", {
          name: "Less busywork. More possibility.", exact: true,
        });
        await expect.poll(async () => {
          const box = await getBox(heading);
          return box.y >= 0 && box.y + box.height <= viewport.height;
        }, { message: "How it works heading should be fully in view" }).toBe(true);

        await backToTopLink.click();
        await expect(page).toHaveURL(new URL("#page-top", LANDING_PAGE_URL).href);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(1);
      });
    });
  });
}
