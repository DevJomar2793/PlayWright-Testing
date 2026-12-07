import { expect, test, type Page } from "@playwright/test";

const HOME_URL = "https://cdb.dev.ckt.ph/";
const UI_TIMEOUT = 15000;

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

// The sign-in flow includes form values in its URL; avoid saving them in traces.
test.use({ trace: "off" });

async function signIn(page: Page) {
  const username = process.env.QACDB_USERNAME;
  const password = process.env.QACDB_PASSWORD;

  if (!username || !password) {
    throw new Error(
      "Add QACDB_USERNAME and QACDB_PASSWORD to the root .env file.",
    );
  }

  await page.goto(HOME_URL, { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: "Log in", exact: true }).click();

  const emailInput = page.getByRole("textbox", {
    name: "Email address",
    exact: true,
  });
  const passwordInput = page.getByRole("textbox", {
    name: "Password",
    exact: true,
  });
  await expect(emailInput).toBeVisible();
  await emailInput.fill(username);
  await passwordInput.fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();

  await expect(
    page.getByRole("link", { name: "Attendees", exact: true }),
  ).toBeVisible({ timeout: UI_TIMEOUT });
}

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) {
    await testInfo.attach("failure-screenshot", {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png",
    });
  }
});

for (const viewport of VIEWPORTS) {
  test(`CDB attendee directory is usable at ${viewport.name}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    await signIn(page);

    if (viewport.width < 768) {
      await page
        .getByRole("button", { name: "Open navigation", exact: true })
        .click();
    }

    await page.getByRole("link", { name: "Attendees", exact: true }).click();

    const main = page.getByRole("main");
    const sidebar = page
      .getByRole("complementary")
      .filter({ has: page.getByRole("navigation", { name: "Main navigation" }) });
    const database = page.getByRole("region", {
      name: "Attendee database",
    });

    // Procedure 1: Wait for the attendee directory and its data to load.
    await expect(
      page.getByRole("heading", { name: "Attendees", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(/Showing \d+.* of \d+ attendees/),
    ).toBeVisible({ timeout: UI_TIMEOUT });
    await expect(page.getByText("Total attendees", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "All attendees", exact: true }),
    ).toBeVisible();

    // Procedure 2: Check the directory controls and table content.
    await expect(
      page.getByPlaceholder(/Search names, email, location, tradeshow/i),
    ).toBeVisible();
    const tradeshowFilter = page.getByRole("combobox", {
      name: "Filter by tradeshow",
    });
    await expect(tradeshowFilter).toBeVisible();

    const table = database.locator("table").first();
    await expect(table.getByRole("columnheader", { name: "First name" })).toBeVisible();
    await expect(table.getByRole("columnheader", { name: "Last name" })).toBeVisible();
    await expect(table.getByRole("columnheader", { name: "Email" })).toBeVisible();
    await expect(table.getByRole("columnheader", { name: "Actions" })).toBeVisible();
    const firstAttendeeRow = table.locator("tbody tr").first();
    await expect(firstAttendeeRow).toBeVisible();
    await expect(firstAttendeeRow.getByRole("button").first()).toBeVisible();

    // Procedure 3: Confirm the table can scroll without widening the page.
    const pageWidths = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }));
    expect(pageWidths.document).toBeLessThanOrEqual(pageWidths.viewport);
    expect(pageWidths.body).toBeLessThanOrEqual(pageWidths.viewport);

    const tableScroll = await table.evaluate((element) => {
      const scroller = element.parentElement;
      if (!scroller) {
        throw new Error("The attendee table has no scroll container.");
      }

      return {
        clientWidth: scroller.clientWidth,
        scrollWidth: scroller.scrollWidth,
        overflowX: getComputedStyle(scroller).overflowX,
      };
    });
    if (tableScroll.scrollWidth > tableScroll.clientWidth) {
      expect(tableScroll.overflowX).toMatch(/auto|scroll/);
    }

    const [mainBox, sidebarBox] = await Promise.all([
      main.boundingBox(),
      sidebar.boundingBox(),
    ]);
    expect(mainBox, "Main content should have a bounding box").not.toBeNull();
    expect(sidebarBox, "Navigation sidebar should have a bounding box").not.toBeNull();
    if (!mainBox || !sidebarBox) {
      throw new Error("A visible page region has no bounding box.");
    }
    expect(mainBox.x).toBeGreaterThanOrEqual(0);
    expect(mainBox.x + mainBox.width).toBeLessThanOrEqual(viewport.width + 1);
    if (viewport.width < 768) {
      expect(sidebarBox.x + sidebarBox.width).toBeLessThanOrEqual(1);
      expect(mainBox.x).toBe(0);
    } else {
      expect(sidebarBox.x + sidebarBox.width).toBeLessThanOrEqual(
        mainBox.x + 1,
      );
    }

    await database.scrollIntoViewIfNeeded();
    const occludedColumns = await table.evaluate((element) => {
      const headers = Array.from(element.querySelectorAll("thead th"));
      const row = element.querySelector("tbody tr");
      const cells = row ? Array.from(row.querySelectorAll("td")) : [];
      const actionsIndex = headers.findIndex(
        (header) => header.innerText.trim() === "Actions",
      );
      const actionsCell = cells[actionsIndex];
      const scrollViewport = element.parentElement;

      if (!actionsCell || !scrollViewport) {
        throw new Error("The attendee table action column is missing.");
      }

      const actionBox = actionsCell.getBoundingClientRect();
      const viewportBox = scrollViewport.getBoundingClientRect();
      const hiddenLabels: string[] = [];

      cells.forEach((cell, index) => {
        if (index === actionsIndex) {
          return;
        }

        const range = document.createRange();
        range.selectNodeContents(cell);
        const textRects = Array.from(range.getClientRects());
        const isOccluded = textRects.some((textBox) => {
          const left = Math.max(textBox.left, actionBox.left, viewportBox.left);
          const right = Math.min(
            textBox.right,
            actionBox.right,
            viewportBox.right,
          );
          const top = Math.max(textBox.top, actionBox.top, viewportBox.top);
          const bottom = Math.min(
            textBox.bottom,
            actionBox.bottom,
            viewportBox.bottom,
          );
          if (right <= left || bottom <= top) {
            return false;
          }

          const overlay = document.elementFromPoint(
            (left + right) / 2,
            (top + bottom) / 2,
          );
          return overlay !== null && actionsCell.contains(overlay);
        });

        if (isOccluded) {
          hiddenLabels.push(headers[index]?.innerText.trim() || `Column ${index + 1}`);
        }
      });

      return hiddenLabels;
    });

    // Procedure 4: Verify the add-attendee dialog fits and remains scrollable.
    await page.screenshot({
      path: testInfo.outputPath(`attendees-${viewport.name}.png`),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Add attendee", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add attendee" });
    await expect(dialog).toBeVisible();

    for (const field of [
      "First name",
      "Last name",
      "Email",
      "Company",
      "City",
      "State",
      "Country",
    ]) {
      await expect(dialog.getByLabel(field)).toBeVisible();
    }

    const dialogBox = await dialog.boundingBox();
    expect(dialogBox, "Add attendee dialog should have a bounding box").not.toBeNull();
    if (!dialogBox) {
      throw new Error("The visible add-attendee dialog has no bounding box.");
    }
    expect(dialogBox.x).toBeGreaterThanOrEqual(0);
    expect(dialogBox.y).toBeGreaterThanOrEqual(0);
    expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(
      viewport.width + 1,
    );
    expect(dialogBox.y + dialogBox.height).toBeLessThanOrEqual(
      viewport.height + 1,
    );

    const dialogScroll = await dialog.evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      overflowY: getComputedStyle(element).overflowY,
    }));
    if (dialogScroll.scrollHeight > dialogScroll.clientHeight) {
      expect(dialogScroll.overflowY).toMatch(/auto|scroll/);
    }

    const submitButton = dialog.getByRole("button", {
      name: "Add attendee",
      exact: true,
    });
    await submitButton.scrollIntoViewIfNeeded();
    const submitBox = await submitButton.boundingBox();
    expect(submitBox, "Add attendee button should have a bounding box").not.toBeNull();
    if (!submitBox) {
      throw new Error("The add-attendee button has no bounding box.");
    }
    expect(submitBox.x).toBeGreaterThanOrEqual(0);
    expect(submitBox.y).toBeGreaterThanOrEqual(0);
    expect(submitBox.x + submitBox.width).toBeLessThanOrEqual(
      viewport.width + 1,
    );
    expect(submitBox.y + submitBox.height).toBeLessThanOrEqual(
      viewport.height + 1,
    );

    await page.screenshot({
      path: testInfo.outputPath(`attendees-dialog-${viewport.name}.png`),
      fullPage: true,
    });
    await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();

    expect(
      occludedColumns,
      `The sticky Actions column must not cover attendee data at ${viewport.width}px`,
    ).toEqual([]);
  });
}
