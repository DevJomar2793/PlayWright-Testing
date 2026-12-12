import { expect, test, type Page } from "@playwright/test";

const staging = "https://www-test.scrapcatapp.com";
const apiHost = "scaapi-docker-staging-rpnlb.scrapcatapp.com";
const sizes = [
  [320, 568],
  [375, 812],
  [390, 844],
  [425, 915],
  [576, 900],
  [768, 1024],
  [844, 390],
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
] as const;
const cards = [
  ["See How ScrapCATapp Works!", "/what_is_sca", /What is ScrapCATapp/],
  ["What is the ScrapCATapp Index?", "/what_is_sca_price_index", /Price Index/],
  [
    "Learn more about ScrapCATapp.com",
    "/learn_about_us",
    /Learn More About ScrapCATapp/,
  ],
  ["Sign-Up for a New Account", "/signup", /Sign Up/],
] as const;
const UI_TIMEOUT = 60_000;

async function openLanding(page: Page) {
  const response = await page.goto("/", { waitUntil: "domcontentloaded" });
  expect(response?.status(), "Landing document HTTP status").toBe(200);
  await expect(page.locator("#SignInButton")).toBeVisible();
}

test.describe("Anonymous SCA staging landing page", () => {
  test("LP-01: landing metadata, branding and primary components load", async ({
    page,
  }) => {
    // 1. Open the authorized staging landing page.
    await test.step("Load staging homepage", () => openLanding(page));
    // 2. Check metadata and all primary sections using the inspected DOM.
    await test.step("Verify landing content", async () => {
      await expect(page).toHaveTitle("Welcome to ScrapCATapp.com! - Homepage");
      await expect(page.locator('meta[name="description"]')).toHaveAttribute(
        "content",
        /ScrapCATapp/,
      );
      await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
        "content",
        /width=device-width/,
      );
      await expect(page.locator('img[src*="SCA-Logo-YY"]')).toBeVisible();
      await expect(
        page.getByText("We Do NOT Buy. We Do NOT Sell.", { exact: true }),
      ).toBeVisible();
      for (const [name] of cards)
        await expect(
          page.getByRole("button", { name, exact: true }),
        ).toBeVisible();
      for (const metal of ["PLATINUM", "PALLADIUM", "RHODIUM"])
        await expect(page.getByText(metal, { exact: true })).toBeVisible();
      await expect(
        page.getByRole("heading", {
          name: "ScrapCATapp Marketplace Sales to Date",
        }),
      ).toBeVisible();
      await expect(page.getByText("SINCE 2017", { exact: true })).toBeVisible();
      await expect(
        page
          .getByRole("img", { name: "Auctions Work!" })
          .filter({ visible: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("textbox", { name: "Username", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByPlaceholder("Password", { exact: true }),
      ).toBeVisible();
    });
  });

  for (const [name, path, title] of cards) {
    test(`LP-02: ${name} opens ${path}`, async ({ page }) => {
      // 1. Load the landing page in a fresh anonymous context.
      await test.step("Load landing page", () => openLanding(page));
      // 2. Activate the card and verify its actual destination.
      await test.step("Open card destination", async () => {
        await page.getByRole("button", { name, exact: true }).click();
        await expect(page).toHaveURL(staging + path);
        await expect(page).toHaveTitle(title);
        await expect(page.locator("body")).toContainText(/ScrapCATapp/);
      });
    });
  }

  for (const entry of [
    {
      name: "Forgot Username/Password?",
      path: "/forgot_password",
      mobile: false,
    },
    { name: "Sign up here!", path: "/signup", mobile: false },
    { name: "Contact Us", path: "/contact-us", mobile: false },
    { name: "Contact Us", path: "/contact-us", mobile: true },
  ]) {
    test(`LP-03: ${entry.mobile ? "mobile" : "desktop"} ${entry.name} opens its form`, async ({
      page,
    }) => {
      // 1. Select the viewport and open the landing page.
      await test.step("Load selected layout", async () => {
        if (entry.mobile)
          await page.setViewportSize({ width: 320, height: 568 });
        await openLanding(page);
      });
      // 2. Follow the visible link and verify the destination without submitting.
      await test.step("Verify destination form", async () => {
        await page
          .getByRole("link", { name: entry.name, exact: true })
          .filter({ visible: true })
          .click();
        await expect(page).toHaveURL(staging + entry.path);
        if (entry.path === "/signup")
          await expect(
            page.getByRole("button", { name: "Next", exact: true }),
          ).toBeVisible();
        else if (entry.path === "/contact-us")
          await expect(
            page.getByRole("button", { name: "Submit Message" }),
          ).toBeVisible();
        else
          await expect(
            page.getByPlaceholder("Enter your Email Address Here!", {
              exact: true,
            }),
          ).toBeVisible();
      });
    });
  }

  for (const scenario of [
    {
      id: "LP-04",
      name: "both fields empty",
      username: "",
      password: "",
      message: "Username & Password Required!",
    },
    {
      id: "LP-05",
      name: "username only",
      username: "landing-review-placeholder",
      password: "",
      message: "Password Required!",
    },
    {
      id: "LP-05",
      name: "password only",
      username: "",
      password: "temporary-placeholder",
      message: "Username Required!",
    },
  ]) {
    test(`${scenario.id}: login validates ${scenario.name} locally`, async ({
      page,
    }) => {
      const apiWrites: string[] = [];
      // 1. Block and record API writes so a validation regression cannot sign in.
      await test.step("Guard API writes and load landing", async () => {
        await page.route(`https://${apiHost}/**`, async (route) => {
          if (!["GET", "HEAD", "OPTIONS"].includes(route.request().method())) {
            apiWrites.push(
              route.request().method() +
                " " +
                new URL(route.request().url()).pathname,
            );
            await route.abort();
          } else await route.continue();
        });
        await openLanding(page);
      });
      // 2. Supply only the specified fields and check the local validation.
      await test.step("Verify required-field message", async () => {
        await page
          .getByRole("textbox", { name: "Username", exact: true })
          .fill(scenario.username);
        await page
          .getByPlaceholder("Password", { exact: true })
          .fill(scenario.password);
        await page.getByRole("button", { name: /Log in/ }).click();
        await expect(
          page.getByText(scenario.message, { exact: true }),
        ).toBeVisible();
        await expect(page).toHaveURL(staging + "/");
        expect(apiWrites, "Validation must not submit authentication").toEqual(
          [],
        );
      });
    });
  }

  test("LP-06: password remains masked and has an accurate accessible name", async ({
    page,
  }) => {
    // 1. Load the page and enter a noncredential placeholder without submitting.
    await test.step("Inspect password masking", async () => {
      await openLanding(page);
      const password = page.getByPlaceholder("Password", { exact: true });
      await password.fill("temporary-placeholder");
      await expect(password).toHaveAttribute("type", "password");
      await password.clear();
    });
    // 2. Preserve the accessibility acceptance criterion despite the known defect.
    await test.step("Verify password accessible name", async () => {
      await expect(
        page.getByPlaceholder("Password", { exact: true }),
      ).toHaveAccessibleName("Password");
    });
  });

  test("LP-07: live PGM values and deltas match the page response", async ({
    page,
  }) => {
    // 1. Listen before navigation so the page's own API response is captured.
    const responsePromise = page.waitForResponse(
      (r) =>
        new URL(r.url()).hostname === apiHost &&
        new URL(r.url()).pathname === "/api/v4/pgm_logs/",
    );
    await test.step("Load live metal data", () => openLanding(page));
    // 2. Validate the response structure and compare all three displayed metals.
    await test.step("Compare live response with UI", async () => {
      const response = await responsePromise;
      expect(response.request().method()).toBe("GET");
      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(body.status).toBe(200);
      expect(Array.isArray(body.result)).toBe(true);
      const today = body.result.find(
        (row: { label: string }) => row.label === "Today",
      );
      expect(today, "Today record must be supplied").toBeTruthy();
      for (const metal of ["pt", "pd", "rh"]) {
        expect(typeof today[metal]).toBe("number");
        expect(Number.isFinite(today[metal])).toBe(true);
        expect(typeof today[`${metal}_delta`]).toBe("number");
        await expect(page.locator(`.metal-${metal}`)).toHaveText(
          "$" + today[metal].toLocaleString("en-US"),
        );
        const delta = today[`${metal}_delta`];
        await expect(page.locator(`.pgm-changes-${metal}`)).toHaveText(
          `(${delta >= 0 ? "+" : ""}${delta})`,
        );
      }
    });
  });

  for (const [width, height] of sizes) {
    test(`LP-08: ${width}x${height} keeps controls readable and inside the viewport`, async ({
      page,
    }) => {
      // 1. Select the exact approved viewport and wait for fonts to settle.
      await test.step("Load responsive layout", async () => {
        await page.setViewportSize({ width, height });
        await openLanding(page);
        await page.evaluate(() => document.fonts.ready);
      });
      // 2. Scroll to each control and check viewport containment and hit testing.
      await test.step("Check reachable controls and horizontal overflow", async () => {
        const controls = page
          .locator("a, button, input")
          .filter({ visible: true });
        for (const control of await controls.all()) {
          // Card buttons supply the actual hit area; their parent links are inline wrappers.
          if (await control.locator("button").count()) continue;
          await control.scrollIntoViewIfNeeded();
          await expect.soft(control).toBeVisible();
          const geometry = await control.evaluate((e) => {
            const r = e.getBoundingClientRect();
            const top = document.elementFromPoint(
              r.left + r.width / 2,
              r.top + r.height / 2,
            );
            return {
              left: r.left,
              right: r.right,
              width: r.width,
              height: r.height,
              reachable: !!top && (e === top || e.contains(top)),
            };
          });
          expect.soft(geometry.left).toBeGreaterThanOrEqual(0);
          expect.soft(geometry.right).toBeLessThanOrEqual(width);
          expect.soft(geometry.width).toBeGreaterThan(0);
          expect.soft(geometry.height).toBeGreaterThan(0);
          expect
            .soft(geometry.reachable, "Control center must not be covered")
            .toBe(true);
        }
        await page.evaluate(() => scrollTo(0, 0));
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
      });
    });
  }

  test("LP-09: each navigation card has one keyboard stop and supports Enter", async ({
    page,
  }) => {
    // 1. Open the page and traverse the real browser tab order.
    await test.step("Check card focus stops", async () => {
      await openLanding(page);
      const focusedPaths: string[] = [];
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("Tab");
        focusedPaths.push(
          await page.evaluate(
            () =>
              document.activeElement?.closest("a")?.getAttribute("href") ?? "",
          ),
        );
      }
      for (const [, path] of cards)
        expect
          .soft(
            focusedPaths.filter((p) => p === path),
            `One keyboard stop for ${path}`,
          )
          .toHaveLength(1);
    });
    // 2. Activate the observed card button using the keyboard.
    await test.step("Activate focused card", async () => {
      const card = page.getByRole("button", { name: cards[0][0], exact: true });
      await card.focus();
      await expect(card).toBeFocused();
      await expect
        .poll(() => card.evaluate((e) => getComputedStyle(e).boxShadow))
        .not.toBe("none");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(staging + cards[0][1]);
    });
  });

  test("LP-10: visible landing images load without resource or console errors", async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    const resourceFailures: string[] = [];
    const warnings: string[] = [];
    // 1. Collect diagnostics without request bodies, headers, or query strings.
    await test.step("Collect landing diagnostics", async () => {
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
        if (message.type() === "warning") warnings.push(message.text());
      });
      page.on("response", (response) => {
        if (response.status() >= 400)
          resourceFailures.push(
            `${response.status()} ${new URL(response.url()).pathname}`,
          );
      });
      page.on("requestfailed", (request) =>
        resourceFailures.push(
          `${request.failure()?.errorText} ${new URL(request.url()).pathname}`,
        ),
      );
      await openLanding(page);
      await page.waitForLoadState("load");
    });
    // 2. Verify all visible images and attach captured diagnostics.
    await test.step("Verify loaded resources", async () => {
      for (const img of await page
        .locator("img")
        .filter({ visible: true })
        .all()) {
        await expect
          .poll(() =>
            img.evaluate(
              (e: HTMLImageElement) => e.complete && e.naturalWidth > 0,
            ),
          )
          .toBe(true);
      }
      await testInfo.attach("landing-diagnostics", {
        body: JSON.stringify({ errors, resourceFailures, warnings }, null, 2),
        contentType: "application/json",
      });
      expect.soft(errors).toEqual([]);
      expect(resourceFailures).toEqual([]);
    });
  });

  test("LP-11: static controls remain usable when the PGM request fails", async ({
    page,
  }, testInfo) => {
    let blocked = 0;
    // 1. Abort only the observed PGM endpoint in this isolated browser context.
    await test.step("Simulate PGM transport failure", async () => {
      await page.route(
        `https://${apiHost}/api/v4/pgm_logs/**`,
        async (route) => {
          blocked++;
          await route.abort();
        },
      );
      await openLanding(page);
      await expect.poll(() => blocked).toBeGreaterThan(0);
    });
    // 2. Record the unspecified fallback and verify independent controls still work.
    await test.step("Verify navigation and login fields remain usable", async () => {
      await page
        .getByRole("textbox", { name: "Username", exact: true })
        .fill("landing-review-placeholder");
      await expect(
        page.getByRole("textbox", { name: "Username", exact: true }),
      ).toHaveValue("landing-review-placeholder");
      await page
        .getByPlaceholder("Password", { exact: true })
        .fill("temporary-placeholder");
      await page.getByPlaceholder("Password", { exact: true }).clear();
      await testInfo.attach("pgm-fallback-observation", {
        body: await page
          .locator(".metal-pt, .metal-pd, .metal-rh")
          .allTextContents()
          .then((v) => JSON.stringify(v)),
        contentType: "application/json",
      });
      await page
        .getByRole("button", { name: cards[0][0], exact: true })
        .click();
      await expect(page).toHaveURL(staging + cards[0][1]);
    });
  });

  test("LP-12: observe sales-total loading without assuming masking requirements", async ({
    page,
  }, testInfo) => {
    // 1. Observe the existing request with a bounded response wait.
    const salesResponse = page
      .waitForResponse(
        (r) =>
          new URL(r.url()).hostname === apiHost &&
          new URL(r.url()).pathname === "/api/v1/overall_sold_amount",
        { timeout: 60_000 },
      )
      .then((r) => ({ state: "completed", status: r.status() }))
      .catch(() => ({ state: "no response within 60 seconds" }));
    await test.step("Observe sales loading", async () => {
      await openLanding(page);
      const response = await salesResponse;
      await expect(page.locator(".SCANumbers")).toBeVisible();
      await testInfo.attach("sales-total-observation", {
        body: JSON.stringify(
          {
            response,
            displayed: await page.locator(".SCANumbers").innerText(),
            acceptance: "Numeric value and masking policy remain unconfirmed",
          },
          null,
          2,
        ),
        contentType: "application/json",
      });
    });
    // 2. Mark this as an observation rather than a passed numeric validation.
    testInfo.annotations.push({
      type: "observation",
      description:
        "Sales-total correctness is not asserted pending confirmed requirements.",
    });
  });
});
