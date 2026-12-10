import { accessSync, constants } from "node:fs";
import { resolve } from "node:path";
import { test, expect, type Locator, type Page } from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
// Verified from the company form and its shared /api client prefix.
const COMPANIES_API_URL = new URL("/api/companies", APP_URL).href;
// Keep the original fixture unless a different QA name is explicitly supplied.
const COMPANY_NAME = process.env.QA_COMPANY_NAME || "CKT Testing Company (Playwright-1)";
const LOGO_NAME = "Dynamic CKT Tech Logo.png";
const LOGO_PATH = resolve(__dirname, "../../test-images", LOGO_NAME);
const UI_TIMEOUT = 15000;

// A retry could repeat an upload or save after a partial failure.
test.describe.configure({ retries: 0 });
// Keep credentials and signed media URLs out of traces and videos.
test.use({ trace: "off", video: "off" });

// Other CDB specs use local login helpers, so follow the same pattern here.
async function signIn(page: Page) {
  const username = process.env.QACDB_USERNAME;
  const password = process.env.QACDB_PASSWORD;
  if (!username || !password) {
    throw new Error(
      "Set QACDB_USERNAME and QACDB_PASSWORD in the root .env file.",
    );
  }
  await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: "Log in", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Email address", exact: true })
    .fill(username);
  await page
    .getByRole("textbox", { name: "Password", exact: true })
    .fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page, "Login should open the dashboard").toHaveURL(
    /\/dashboard\/?$/,
    { timeout: UI_TIMEOUT },
  );
}

async function expectLoadedLogo(image: Locator) {
  await expect(
    image,
    "The selected company logo should be visible",
  ).toBeVisible();
  await expect
    .poll(
      () =>
        image.evaluate((element) => {
          const img = element as HTMLImageElement;
          return img.complete && img.naturalWidth > 0;
        }),
      { message: "The company logo should load successfully" },
    )
    .toBe(true);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Keep field names and structure in console evidence, but redact every value.
function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (isRecord(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redact(item)]),
    );
  return value === null || value === undefined ? value : "[redacted]";
}

// Reuse the shared Dynamic CKT logo, uploading it only if missing, then submit the company.
test("add a company with the Dynamic CKT logo and validate its creation POST", async ({
  page,
}) => {
  // Procedure 1: Sign in before using the recorded workspace navigation.
  await test.step("1. Sign in to the CDB workspace", async () => {
    await signIn(page);
  });

  const navigation = page.getByRole("navigation", {
    name: "Main navigation",
    exact: true,
  });
  const directory = page.getByRole("region", {
    name: "Company directory",
    exact: true,
  });
  const addCompany = page
    .getByRole("main")
    .getByRole("button", { name: "Add company", exact: true });
  let uploadedLogoPath = process.env.QA_COMPANY_LOGO_PATH || "";

  // Procedure 2: Prepare a shared logo without uploading another copy unnecessarily.
  await test.step("2. Reuse the Dynamic CKT logo or upload it if missing", async () => {
    const mediaLoaded = page.waitForResponse(response =>
      response.request().method() === "GET" &&
      new URL(response.url()).origin === new URL(APP_URL).origin &&
      new URL(response.url()).pathname === "/api/media"
    ).then(async response => {
      const error = await response.finished();
      if (error) throw new Error("Media Library did not finish loading.");
    });
    await page.getByRole("link", { name: "Media Library" }).click();
    await mediaLoaded;
    const uploadButton = page.getByRole("button", {
      name: "Upload Images",
      exact: true,
    });
    await expect(uploadButton).toBeVisible();
    const uploadedImages = page.getByRole("img", { name: LOGO_NAME, exact: true });
    if (uploadedLogoPath) {
      // Resume a completed upload without creating another media record.
      if (!/^\/api\/media\/files\/[a-f0-9]+\.png$/.test(uploadedLogoPath)) throw new Error("Invalid retained logo path.");
      await expect.poll(async () => uploadedImages.evaluateAll(images => images.map(image => new URL((image as HTMLImageElement).src).pathname)))
        .toContain(uploadedLogoPath);
      return;
    }
    if (await uploadedImages.count() > 0) {
      // A logo is shared media: several companies can use this same asset.
      const reusableLogo = uploadedImages.first();
      await expectLoadedLogo(reusableLogo);
      uploadedLogoPath = await reusableLogo.evaluate(image => new URL((image as HTMLImageElement).src).pathname);
      return;
    }
    accessSync(LOGO_PATH, constants.R_OK);
    const previousSources = new Set(await uploadedImages.evaluateAll(images => images.map(image => new URL((image as HTMLImageElement).src).pathname)));
    // Intercept the chooser before clicking so the system file dialog stays closed.
    const [fileChooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: UI_TIMEOUT }),
      uploadButton.click(),
    ]);
    await fileChooser.setFiles(LOGO_PATH);
    await expect(
      page.getByText("1 image uploaded.", { exact: true }),
      "Media Library should confirm the image upload",
    ).toBeVisible({ timeout: UI_TIMEOUT });
    await expect(
      uploadButton,
      "Uploading should finish before leaving the library",
    ).toBeEnabled({ timeout: UI_TIMEOUT });
    let newSources: string[] = [];
    await expect.poll(async () => {
      const sources = await uploadedImages.evaluateAll(images => images.map(image => new URL((image as HTMLImageElement).src).pathname));
      newSources = sources.filter(source => !previousSources.has(source));
      return newSources.length;
    }, { message: "Exactly one newly uploaded logo must be identified" }).toBe(1);
    uploadedLogoPath = newSources[0];
  });

  // Procedure 3: Skip company creation when the requested company already exists.
  await test.step("3. Check whether the company already exists", async () => {
    // Read duplicate-check metadata from the existing navigation request.
    const directoryDataPromise = page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === "GET" &&
        url.origin === new URL(APP_URL).origin && url.pathname === "/api/companies" &&
        url.searchParams.get("q") === "";
    }).then(response => response.json());
    await navigation
      .getByRole("link", { name: "Companies", exact: true })
      .click();
    const directoryData: unknown = await directoryDataPromise;
    if (!isRecord(directoryData) || !Array.isArray(directoryData.companies)) {
      throw new Error("Cannot safely check for an existing company from the directory data.");
    }
    await expect(addCompany).toBeEnabled({ timeout: UI_TIMEOUT });
    await expect(directory.getByRole("status")).toBeHidden({
      timeout: UI_TIMEOUT,
    });
    const search = directory.getByRole("textbox", {
      name: "Search companies",
      exact: true,
    });
    await search.fill(COMPANY_NAME);
    await expect(search).toHaveValue(COMPANY_NAME);
    // Use the form's case-insensitive name comparison to detect existing records.
    const names = directoryData.companies.map(company => {
      if (!isRecord(company) || typeof company.name !== "string") throw new Error("Company name unavailable for duplicate detection.");
      return company.name;
    });
    const normalize = (name: string) =>
      name.trim().replace(/\s+/g, " ").toLowerCase();
    test.skip(
      names.some((name) => normalize(name) === normalize(COMPANY_NAME)),
      "The requested company already exists; skip company creation to avoid a duplicate. The shared logo remains reusable.",
    );
  });

  const dialog = page.getByRole("dialog", { name: "Add company", exact: true });
  let selectedLogoSource: string | null = null;

  // Procedure 4: Open the form, enter the recorded name, and check the required field.
  await test.step("4. Open Add company and enter the company name", async () => {
    await navigation
      .getByRole("link", { name: "Companies", exact: true })
      .click();
    await expect(addCompany).toBeEnabled({ timeout: UI_TIMEOUT });
    await addCompany.click();
    await expect(dialog).toBeVisible();
    const nameInput = dialog.getByRole("textbox", {
      name: "Company name",
      exact: true,
    });
    await expect(nameInput).toBeVisible();
    await expect(nameInput).toBeEnabled();
    await expect(nameInput).toHaveAttribute("required", "");
    await nameInput.fill(COMPANY_NAME);
    await expect(nameInput).toHaveValue(COMPANY_NAME);
  });

  // Procedure 5: Choose the prepared shared asset and verify its form preview.
  await test.step("5. Select the shared Dynamic CKT company logo", async () => {
    await dialog
      .getByRole("button", { name: "Media Library", exact: true })
      .click();
    const picker = page.getByRole("dialog", {
      name: "Choose company logo",
      exact: true,
    });
    await expect(picker).toBeVisible();
    const useLogo = picker.getByRole("button", {
      name: `Use ${LOGO_NAME}`,
      exact: true,
    }).filter({ has: page.locator(`img[src*="${uploadedLogoPath}"]`) });
    await expect(useLogo, "Select the prepared shared asset rather than another image with the same name").toHaveCount(1);
    await expectLoadedLogo(useLogo.locator("img"));
    const pickerSource = await useLogo.locator("img").getAttribute("src");
    await useLogo.click();
    await expect(picker).toBeHidden();
    await expect(
      dialog.getByRole("button", { name: "Remove logo", exact: true }),
    ).toBeVisible();
    const logo = dialog.locator("img");
    await expectLoadedLogo(logo);
    selectedLogoSource = await logo.getAttribute("src");
    expect(selectedLogoSource, "A logo source should be selected").toBeTruthy();
    expect(
      new URL(selectedLogoSource!, APP_URL).pathname ===
        new URL(pickerSource!, APP_URL).pathname,
      "The form preview should match the image chosen in the picker",
    ).toBe(true);
  });

  // Procedure 6: Observe only the real company creation POST triggered by the form.
  await test.step("6. Submit the company and validate the POST response", async () => {
    const submit = dialog.getByRole("button", {
      name: "Add company",
      exact: true,
    });
    await expect(submit).toBeVisible();
    await expect(submit).toBeEnabled();
    let payload: unknown;
    let responseBody: unknown;
    let status: number | undefined;
    let requestContentType: string | undefined;
    let responseContentType: string | undefined;
    let createdRecordId: string | number | undefined;
    let validationResult = "failed";
    try {
      const responsePromise = page.waitForResponse(
        (response) =>
          response.url() === COMPANIES_API_URL &&
          response.request().method() === "POST",
      );
      const [response] = await Promise.all([responsePromise, submit.click()]);
      const request = response.request();
      status = response.status();
      requestContentType = request.headers()["content-type"];
      responseContentType = response.headers()["content-type"];
      expect(requestContentType, "Company creation must send JSON").toMatch(/^application\/json(?:;|$)/i);
      expect(request.method(), "Company creation should use POST").toBe("POST");
      payload = request.postDataJSON();
      expect(
        isRecord(payload),
        "Company creation should send a JSON object",
      ).toBe(true);
      if (!isRecord(payload))
        throw new Error("The company request payload is not an object.");
      expect(
        payload.name === COMPANY_NAME,
        "The POST should contain the entered company name",
      ).toBe(true);
      expect(
        typeof payload.logo_filename === "string" &&
          payload.logo_filename.trim().length > 0,
        "The POST should include a stored logo filename",
      ).toBe(true);
      // HTTP 201 was observed on the successful staging creation on 2026-12-10.
      expect(
        response.status(),
        "Company creation should return its observed HTTP 201 status",
      ).toBe(201);
      expect(
        response.headers()["content-type"] ?? "",
        "Company creation should return JSON",
      ).toContain("application/json");
      responseBody = await response.json();
      expect(
        isRecord(responseBody),
        "The saved company should be a JSON object",
      ).toBe(true);
      if (!isRecord(responseBody))
        throw new Error("The saved company response is not an object.");
      expect(
        responseBody.name === COMPANY_NAME,
        "The saved name should match the form",
      ).toBe(true);
      const id = responseBody.id;
      if (typeof id === "string" || typeof id === "number") createdRecordId = id;
      expect(
        (typeof id === "string" && id.trim().length > 0) ||
          (typeof id === "number" && Number.isFinite(id) && id > 0),
        "The saved company should have an ID",
      ).toBe(true);
      // The client uses logo_url to render the created company card.
      expect(
        typeof responseBody.logo_url === "string" &&
          responseBody.logo_url.length > 0,
        "The saved company should include its logo URL",
      ).toBe(true);
      expect(
        new URL(String(responseBody.logo_url), APP_URL).pathname ===
          new URL(selectedLogoSource!, APP_URL).pathname,
        "The saved logo URL should match the selected image",
      ).toBe(true);
      if (responseBody.logo_filename !== undefined) {
        expect(
          responseBody.logo_filename === payload.logo_filename,
          "The returned logo filename should match the submitted filename",
        ).toBe(true);
      }
      validationResult = "passed";
    } finally {
      console.info(
        "Company creation API validation:",
        JSON.stringify(
          {
            endpoint: COMPANIES_API_URL,
            method: "POST",
            requestPayload: redact(payload) ?? "not captured",
            httpStatus: status ?? "not captured",
            responseBody: redact(responseBody) ?? "not captured",
            createdRecordId,
            validationResult,
          },
          null,
          2,
        ),
      );
      await test.info().attach("sanitized-company-post", {
        body: JSON.stringify({ scenario: test.info().title, endpoint: COMPANIES_API_URL, method: "POST",
          requestContentType, payload: redact(payload), status, responseContentType,
          response: redact(responseBody), createdRecordId, validationResult }, null, 2),
        contentType: "application/json",
      });
    }
  });

  // Procedure 7: Check the success notification and the saved company card.
  await test.step("7. Verify the created company profile", async () => {
    await expect(
      dialog,
      "The add dialog should close after saving",
    ).toBeHidden();
    await expect(
      page.getByRole("status"),
      "Creation should show a success notification",
    ).toContainText(`${COMPANY_NAME} added successfully.`);
    const card = directory.getByRole("article", {
      name: `Company ${COMPANY_NAME}`,
      exact: true,
    });
    await expect(
      card.getByRole("heading", { name: COMPANY_NAME, exact: true }),
    ).toBeVisible();
    const logo = card.locator("img");
    await expectLoadedLogo(logo);
    // Compare paths rather than signed query values that may change between renders.
    const savedSource = await logo.getAttribute("src");
    expect(
      new URL(savedSource!, APP_URL).pathname ===
        new URL(selectedLogoSource!, APP_URL).pathname,
      "The saved card should display the selected logo",
    ).toBe(true);
  });
});

// Attach failure evidence only after login, keeping login details out of screenshots.
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus || page.isClosed()) return;
  const url = new URL(page.url());
  if (
    url.origin !== new URL(APP_URL).origin ||
    !/^\/(dashboard|companies|media-library)\/?$/.test(url.pathname)
  )
    return;
  try {
    await testInfo.attach("company-creation-failure", {
      body: await page.screenshot({ fullPage: true, animations: "disabled" }),
      contentType: "image/png",
    });
  } catch {
    // Preserve the original failure if the browser is already closing.
  }
});
