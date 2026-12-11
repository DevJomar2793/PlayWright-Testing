import { expect, test, type Locator, type Page } from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
const VIEWPORTS = [
  { name: "desktop-1920", width: 1920, height: 1080 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "desktop-1366", width: 1366, height: 768 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-430", width: 430, height: 932 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-375", width: 375, height: 812 },
] as const;

test.use({ trace: "off", video: "off" });

type Box = { x: number; y: number; width: number; height: number };

async function boxFor(locator: Locator): Promise<Box> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  if (!box) throw new Error("A visible control has no bounding box.");
  return box;
}

function expectSeparate(boxes: Box[], label: string) {
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i],
        b = boxes[j];
      expect(
        a.x < b.x + b.width &&
          a.x + a.width > b.x &&
          a.y < b.y + b.height &&
          a.y + a.height > b.y,
        label,
      ).toBe(false);
    }
  }
}

async function expectWithinViewport(locator: Locator, page: Page) {
  const box = await boxFor(locator);
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("A viewport is required.");
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
}

function inspectLayout() {
  const clipped: { tag: string; text: string }[] = [];
  for (const element of document.querySelectorAll(
    "main h1, main h2, main h3, main p, main button, label",
  )) {
    const style = getComputedStyle(element),
      box = element.getBoundingClientRect();
    if (
      box.width > 1 &&
      box.height > 1 &&
      style.visibility !== "hidden" &&
      ((element.scrollWidth > element.clientWidth + 1 &&
        /hidden|clip/.test(style.overflowX)) ||
        (element.scrollHeight > element.clientHeight + 1 &&
          /hidden|clip/.test(style.overflowY)))
    ) {
      clipped.push({
        tag: element.tagName,
        text: element.textContent?.trim() ?? "",
      });
    }
  }
  return {
    viewportWidth: document.documentElement.clientWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
    clipped,
  };
}

test.describe("Tradeshows responsive UI", () => {
  for (const viewport of VIEWPORTS) {
    test.describe(viewport.name, () => {
      test.use({
        isMobile: viewport.width < 768,
        hasTouch: viewport.width <= 1024,
      });

      test(`Tradeshows UI is usable at ${viewport.name}`, async ({
        page,
      }, testInfo) => {
        const main = page.getByRole("main");
        const directory = main.getByRole("region", {
          name: "Tradeshow directory",
          exact: true,
        });
        const create = main.getByRole("button", {
          name: "New tradeshow",
          exact: true,
        });
        const search = directory.getByRole("textbox", {
          name: "Search tradeshows",
          exact: true,
        });
        const sort = directory.getByRole("combobox", {
          name: "Sort tradeshows",
          exact: true,
        });
        const cards = directory.getByRole("article");

        // Procedure 1: Sign in and navigate through the observed workspace menu.
        await test.step("1. Sign in and open Tradeshows", async () => {
          const username = process.env.QACDB_USERNAME,
            password = process.env.QACDB_PASSWORD;
          if (!username || !password)
            throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in .env.");
          await page.setViewportSize({
            width: viewport.width,
            height: viewport.height,
          });
          await page.goto(new URL("/login", APP_URL).href, {
            waitUntil: "load",
          });
          await page
            .getByRole("textbox", { name: "Email address", exact: true })
            .fill(username);
          await page
            .getByRole("textbox", { name: "Password", exact: true })
            .fill(password);
          await page
            .getByRole("button", { name: "Log in", exact: true })
            .click();
          await expect
            .poll(() => new URL(page.url()).pathname)
            .toBe("/dashboard");
          const menu = page.getByRole("button", {
            name: "Open navigation",
            exact: true,
          });
          if (await menu.isVisible()) await menu.click();
          await page
            .getByRole("navigation", { name: "Main navigation", exact: true })
            .getByRole("link", { name: "Tradeshows", exact: true })
            .click();
          await expect(page).toHaveURL(new URL("/tradeshows", APP_URL).href);
        });

        // Procedure 2: Wait for real directory content and check the observed controls.
        await test.step("2. Verify loaded directory content and controls", async () => {
          await expect(
            main.getByRole("heading", { name: "Tradeshows", exact: true }),
          ).toBeVisible();
          await expect(
            page.getByText("Loading your tradeshows…", { exact: true }),
          ).toBeHidden();
          await expect(
            directory.getByRole("heading", {
              name: "All tradeshows",
              exact: true,
            }),
          ).toBeVisible();
          for (const label of [
            "Total tradeshows",
            "Linked attendees",
            "No tradeshow",
          ]) {
            await expect(main.getByText(label, { exact: true })).toBeVisible();
          }
          for (const locator of [create, search, sort])
            await expect(locator).toBeEnabled();
          await expect(search).toHaveValue("");
          await expect(sort).toHaveValue("name-asc");
          await expect(sort.getByRole("option")).toHaveText([
            "Name: A–Z",
            "Name: Z–A",
            "Most attendees",
            "Fewest attendees",
          ]);
          await expect(
            cards.first(),
            "This populated-data UI scenario needs a tradeshow",
          ).toBeVisible();
          await expect(
            directory.getByText(
              /Showing\s+\d+\s*[–-]\s*\d+\s+of\s+\d+\s+tradeshows/,
            ),
          ).toBeVisible();
          await page.evaluate(() => document.fonts.ready);
        });

        // Procedure 3: Check text, spacing, overlap, and page-level overflow.
        await test.step("3. Verify responsive layout", async () => {
          const layout = await page.evaluate(inspectLayout);
          await testInfo.attach("layout-metrics", {
            body: JSON.stringify(layout, null, 2),
            contentType: "application/json",
          });
          expect(layout.documentWidth).toBeLessThanOrEqual(
            layout.viewportWidth + 1,
          );
          expect(layout.bodyWidth).toBeLessThanOrEqual(
            layout.viewportWidth + 1,
          );
          expect(
            layout.clipped,
            "Functional page text must not be clipped",
          ).toEqual([]);
          const controls = await Promise.all(
            [create, search, sort].map(boxFor),
          );
          expectSeparate(
            controls,
            "Directory controls must have separate space",
          );
          for (const box of controls) {
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(
              layout.viewportWidth + 1,
            );
          }
          const cardBoxes = await Promise.all((await cards.all()).map(boxFor));
          expectSeparate(cardBoxes, "Tradeshow cards must not overlap");
          // Compare the visible field borders; input icons have different inset padding.
          const searchBox = await boxFor(search.locator(".."));
          const sortBox = await boxFor(sort.locator(".."));
          const shareRow =
            searchBox.y < sortBox.y + sortBox.height &&
            sortBox.y < searchBox.y + searchBox.height;
          if (shareRow) {
            expect(
              Math.abs(
                searchBox.y +
                  searchBox.height / 2 -
                  sortBox.y -
                  sortBox.height / 2,
              ),
            ).toBeLessThanOrEqual(1);
          } else {
            expect(Math.abs(searchBox.x - sortBox.x)).toBeLessThanOrEqual(1);
          }
          await testInfo.attach("directory", {
            body: await page.screenshot({
              path: testInfo.outputPath("directory.png"),
              fullPage: true,
              animations: "disabled",
            }),
            contentType: "image/png",
          });
        });

        // Procedure 4: Inspect the create dialog and dismiss it without saving.
        await test.step("4. Verify the New tradeshow dialog fits and closes", async () => {
          await create.click();
          const dialog = page.getByRole("dialog", {
            name: "New tradeshow",
            exact: true,
          });
          const name = dialog.getByRole("textbox", {
            name: "Tradeshow name",
            exact: false,
          });
          const close = dialog.getByRole("button", {
            name: "Close dialog",
            exact: true,
          });
          const cancel = dialog.getByRole("button", {
            name: "Cancel",
            exact: true,
          });
          const submit = dialog.getByRole("button", {
            name: "Add tradeshow",
            exact: true,
          });
          for (const locator of [dialog, name, close, cancel, submit])
            await expectWithinViewport(locator, page);
          await expect(name).toHaveAttribute("required", "");
          await expect(name).toHaveValue("");
          expectSeparate(
            await Promise.all([name, close, cancel, submit].map(boxFor)),
            "Dialog controls must not overlap",
          );
          await testInfo.attach("new-tradeshow-dialog", {
            body: await page.screenshot({
              path: testInfo.outputPath("new-tradeshow-dialog.png"),
              animations: "disabled",
            }),
            contentType: "image/png",
          });
          await close.click();
          await expect(dialog).toBeHidden();
          await create.click();
          await dialog
            .getByRole("button", { name: "Cancel", exact: true })
            .click();
          await expect(dialog).toBeHidden();
          await create.click({ trial: true });
        });

        // Procedure 5: Verify sort controls preserve the displayed record set.
        await test.step("5. Verify all observed sort options remain usable", async () => {
          const headings = cards.getByRole("heading", { level: 3 });
          const initialNames = (await headings.allTextContents())
            .map((name) => name.trim())
            .sort();
          for (const value of [
            "name-desc",
            "name-asc",
            "attendees-desc",
            "attendees-asc",
          ]) {
            await sort.selectOption(value);
            await expect(sort).toHaveValue(value);
            await expect
              .poll(async () =>
                (await headings.allTextContents())
                  .map((name) => name.trim())
                  .sort(),
              )
              .toEqual(initialNames);
            if (value.startsWith("name-")) {
              await expect
                .poll(async () => {
                  const names = (await headings.allTextContents()).map((name) =>
                    name.trim(),
                  );
                  return names.every(
                    (name, i) =>
                      i === 0 ||
                      names[i - 1].localeCompare(name) *
                        (value === "name-desc" ? -1 : 1) <=
                        0,
                  );
                })
                .toBe(true);
            }
          }
          if (initialNames.length < 2)
            testInfo.annotations.push({
              type: "coverage",
              description:
                "Only one tradeshow is available; ordering changes cannot be meaningfully demonstrated.",
            });
        });
      });
    });
  }

  test.afterEach(async ({ page }, testInfo) => {
    if (testInfo.status === testInfo.expectedStatus || page.isClosed()) return;
    const url = new URL(page.url());
    if (
      url.origin !== new URL(APP_URL).origin ||
      url.pathname !== "/tradeshows"
    )
      return;
    try {
      await testInfo.attach("failure-screenshot", {
        body: await page.screenshot({
          path: testInfo.outputPath("failure.png"),
          fullPage: true,
          animations: "disabled",
        }),
        contentType: "image/png",
      });
    } catch {
      console.info(
        "Failure screenshot unavailable; preserving the test error.",
      );
    }
  });
});
