import {
  expect,
  test,
  type Page,
  type Response,
  type TestInfo,
} from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
const TRADESHOW_NAME = process.env.QA_TRADESHOW_NAME || "Test Tradeshow - 2";
const YEAR = 2025;
const NOTES = "TEst";
const RESUME_TRADESHOW_ID = process.env.QA_RESUME_TRADESHOW_ID;
const RESUME_EDITION_ID = process.env.QA_RESUME_EDITION_ID;
const ATTENDEES = [
  "Alex Mercer",
  "Maria Garcia",
  "John Bautista",
  "Sofia Castillo",
  "Michael Perez",
] as const;

test.use({ trace: "off", video: "off" });
test.describe.configure({ retries: 0 });

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (isRecord(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redact(item)]),
    );
  return typeof value === "string" ? "[redacted]" : value;
}
function recordId(body: unknown): string {
  if (
    !isRecord(body) ||
    !["string", "number"].includes(typeof body.id) ||
    !String(body.id).trim()
  ) {
    throw new Error("The created record must include a usable ID.");
  }
  return String(body.id);
}

// Capture only the POST triggered by the current recorded action.
async function capturePost(
  page: Page,
  testInfo: TestInfo,
  scenario: string,
  path: string,
  action: () => Promise<unknown>,
  expectedStatus: number,
) {
  const pending = page
    .waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === "POST" &&
        url.origin === new URL(APP_URL).origin &&
        url.pathname === path
      );
    })
    .then(async (response) => ({ response, bytes: await response.body() }));
  // Handle both action and response failures without leaving an unhandled waiter.
  const [, captured] = await Promise.all([action(), pending]);
  const { response, bytes } = captured;
  const request = response.request();
  const contentType = response.headers()["content-type"] ?? "";
  const payload: unknown = request.postDataJSON();
  let body: unknown = null;
  if (bytes.length && /application\/json/i.test(contentType))
    body = JSON.parse(bytes.toString("utf8"));
  const evidence = {
    scenario,
    method: request.method(),
    endpoint: path,
    requestContentType: request.headers()["content-type"],
    payload: redact(payload),
    status: response.status(),
    responseContentType: contentType,
    response: redact(body),
    createdRecordId: isRecord(body) ? body.id : undefined,
  };
  console.info("[Tradeshows POST]", JSON.stringify(evidence));
  await testInfo.attach(scenario + "-post-evidence", {
    body: JSON.stringify(evidence, null, 2),
    contentType: "application/json",
  });
  expect(request.method()).toBe("POST");
  expect(new URL(response.url()).pathname).toBe(path);
  expect(response.ok(), scenario + " must be accepted by the backend").toBe(
    true,
  );
  // Successful 201/200 statuses were observed during this staging Codegen run.
  expect(response.status(), scenario + " must match the observed status").toBe(
    expectedStatus,
  );
  expect(request.headers()["content-type"] ?? "").toMatch(
    /^application\/json(?:;|$)/i,
  );
  if (response.status() !== 204)
    expect(contentType).toMatch(/^application\/json(?:;|$)/i);
  return { response, payload, body };
}

test.describe("Tradeshows Codegen POST workflow", () => {
  test("create tradeshow and 2025 edition, link four attendees, and mark them attended", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const directory = page.getByRole("region", {
      name: "Tradeshow directory",
      exact: true,
    });
    const card = directory.getByRole("article", {
      name: "Tradeshow " + TRADESHOW_NAME,
      exact: true,
    });
    let resumableRecord: Record<string, unknown> | undefined;
    const observedPosts: Promise<{
      path: string;
      status: number;
      contentType: string;
      body: unknown;
    }>[] = [];
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (
        response.request().method() !== "POST" ||
        url.origin !== new URL(APP_URL).origin ||
        !url.pathname.startsWith("/api/tradeshows")
      )
        return;
      observedPosts.push(
        (async () => {
          const bytes = await response.body();
          const contentType = response.headers()["content-type"] ?? "";
          const body: unknown =
            bytes.length && /application\/json/i.test(contentType)
              ? JSON.parse(bytes.toString("utf8"))
              : null;
          return {
            path: url.pathname,
            status: response.status(),
            contentType,
            body: redact(body),
          };
        })(),
      );
    });

    // Procedure 1: Authenticate and open the recorded page; guard against duplicate creation.
    await test.step("1. Open Tradeshows using the QA account", async () => {
      const username = process.env.QACDB_USERNAME,
        password = process.env.QACDB_PASSWORD;
      if (!username || !password)
        throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in .env.");
      await page.goto(new URL("/login", APP_URL).href, { waitUntil: "load" });
      await page
        .getByRole("textbox", { name: "Email address", exact: true })
        .fill(username);
      await page
        .getByRole("textbox", { name: "Password", exact: true })
        .fill(password);
      await page.getByRole("button", { name: "Log in", exact: true }).click();
      await expect.poll(() => new URL(page.url()).pathname).toBe("/dashboard");
      // This existing navigation request supplies precondition metadata only.
      const originalData = page
        .waitForResponse(
          (response) =>
            response.request().method() === "GET" &&
            new URL(response.url()).pathname === "/api/tradeshows" &&
            new URL(response.url()).searchParams.get("q") === "",
        )
        .then((response) => response.json());
      await page
        .getByRole("navigation", { name: "Main navigation", exact: true })
        .getByRole("link", { name: "Tradeshows", exact: true })
        .click();
      const data = await originalData;
      if (!isRecord(data) || !Array.isArray(data.tradeshows))
        throw new Error("Cannot safely check for a duplicate tradeshow.");
      if (RESUME_TRADESHOW_ID) {
        resumableRecord = data.tradeshows.find(
          (item) =>
            isRecord(item) &&
            String(item.id) === RESUME_TRADESHOW_ID &&
            item.name === TRADESHOW_NAME,
        );
        if (!resumableRecord)
          throw new Error(
            "Resume ID and QA name must identify the already created record.",
          );
        if (!RESUME_EDITION_ID)
          throw new Error(
            "Set QA_RESUME_EDITION_ID to resume this completed creation.",
          );
        testInfo.annotations.push({
          type: "resume",
          description:
            "Creation POSTs were validated in the initial attempt; continue with the retained tradeshow and edition.",
        });
      }
      test.skip(
        !RESUME_TRADESHOW_ID &&
          data.tradeshows.some(
            (item) =>
              isRecord(item) &&
              typeof item.name === "string" &&
              item.name.trim().toLowerCase() ===
                TRADESHOW_NAME.trim().toLowerCase(),
          ),
        "The requested tradeshow already exists. Supply a unique QA_TRADESHOW_NAME.",
      );
      await expect(
        page.getByText("Loading your tradeshows…", { exact: true }),
      ).toBeHidden();
    });

    // Procedure 2: Replay New tradeshow, the name click/fill, and Add tradeshow.
    const tradeshowId =
      await test.step("2. Create the named QA tradeshow and validate POST", async () => {
        if (resumableRecord) {
          await expect(card).toHaveCount(1);
          return recordId(resumableRecord);
        }
        await page
          .getByRole("button", { name: "New tradeshow", exact: true })
          .click();
        const dialog = page.getByRole("dialog", {
          name: "New tradeshow",
          exact: true,
        });
        const name = dialog.getByRole("textbox", { name: "Tradeshow name" });
        await name.click();
        await name.fill(TRADESHOW_NAME);
        await expect(name).toHaveValue(TRADESHOW_NAME);
        await expect(name).toHaveAttribute("required", "");
        const result = await capturePost(
          page,
          testInfo,
          "create-tradeshow",
          "/api/tradeshows",
          () =>
            dialog
              .getByRole("button", { name: "Add tradeshow", exact: true })
              .click(),
          201,
        );
        expect(result.payload).toEqual({ name: TRADESHOW_NAME });
        if (!isRecord(result.body))
          throw new Error("Tradeshow creation must return its saved record.");
        expect(
          result.body.name === TRADESHOW_NAME,
          "Saved tradeshow name must match",
        ).toBe(true);
        const id = recordId(result.body);
        await expect(dialog).toBeHidden();
        await expect(card).toHaveCount(1);
        await expect(
          card.getByRole("heading", { name: TRADESHOW_NAME, exact: true }),
        ).toBeVisible();
        await testInfo.attach("created-tradeshow", {
          body: JSON.stringify({ id, name: TRADESHOW_NAME }),
          contentType: "application/json",
        });
        return id;
      });

    // Procedure 3: Preserve the recorded card click and unchanged Edit / Save interaction.
    await test.step("3. Open Edit and save the existing name", async () => {
      if (resumableRecord) {
        await expect(
          card.getByRole("heading", { name: TRADESHOW_NAME, exact: true }),
        ).toBeVisible();
        return; // The unchanged Edit/Save action completed in the initial attempt.
      }
      await card.click();
      await card
        .getByRole("button", { name: "Edit " + TRADESHOW_NAME, exact: true })
        .click();
      const dialog = page.getByRole("dialog", {
        name: "Edit tradeshow",
        exact: true,
      });
      await expect(
        dialog.getByRole("textbox", { name: "Tradeshow name" }),
      ).toHaveValue(TRADESHOW_NAME);
      // Preserve the UI action; no PUT/PATCH API validation is added to this POST test.
      await dialog
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(dialog).toBeHidden();
      await expect(
        card.getByRole("heading", { name: TRADESHOW_NAME, exact: true }),
      ).toBeVisible();
    });

    // Procedure 4: Preserve year 2025, empty optional location/dates, and notes TEst.
    const editionId =
      await test.step("4. Add the 2025 edition and validate POST", async () => {
        const editionMetadata = RESUME_EDITION_ID
          ? page
              .waitForResponse(
                (response) =>
                  response.request().method() === "GET" &&
                  new URL(response.url()).pathname ===
                    "/api/tradeshows/" + tradeshowId + "/editions",
              )
              .then((response) => response.json())
          : null;
        await card
          .getByRole("button", {
            name: "View editions for " + TRADESHOW_NAME,
            exact: true,
          })
          .click();
        if (RESUME_EDITION_ID && editionMetadata) {
          const editions: unknown = await editionMetadata;
          const retained =
            Array.isArray(editions) &&
            editions.find(
              (item) => isRecord(item) && String(item.id) === RESUME_EDITION_ID,
            );
          if (
            !isRecord(retained) ||
            retained.year !== YEAR ||
            retained.notes !== NOTES ||
            String(retained.tradeshow_id) !== tradeshowId
          ) {
            throw new Error(
              "Retained edition does not match the completed Codegen creation.",
            );
          }
          await expect(
            page.getByRole("button", {
              name: "View attendees for 2025 edition",
              exact: true,
            }),
          ).toBeVisible();
          return recordId(retained);
        }
        await page
          .getByRole("button", { name: "Add edition", exact: true })
          .click();
        const dialog = page.getByRole("dialog", {
          name: "Add edition",
          exact: true,
        });
        const year = dialog.getByRole("spinbutton", { name: "Edition year" });
        await year.fill(String(YEAR));
        await year.click();
        await dialog
          .getByRole("textbox", { name: "Location (optional)", exact: true })
          .click();
        const notes = dialog.getByRole("textbox", {
          name: "Notes (optional)",
          exact: true,
        });
        await notes.click();
        await notes.fill(NOTES);
        await expect(year).toHaveValue(String(YEAR));
        await expect(notes).toHaveValue(NOTES);
        const result = await capturePost(
          page,
          testInfo,
          "create-edition",
          "/api/tradeshows/" + tradeshowId + "/editions",
          () =>
            dialog
              .getByRole("button", { name: "Add edition", exact: true })
              .click(),
          201,
        );
        if (!isRecord(result.payload) || !isRecord(result.body))
          throw new Error("Edition request and response must be JSON objects.");
        expect(Number(result.payload.year)).toBe(YEAR);
        expect(result.payload.notes).toBe(NOTES);
        expect(
          result.payload.location === "" || result.payload.location === null,
        ).toBe(true);
        expect(result.body.year).toBe(YEAR);
        expect(result.body.notes).toBe(NOTES);
        expect(String(result.body.tradeshow_id)).toBe(tradeshowId);
        expect(
          result.body.location === null || result.body.location === "",
        ).toBe(true);
        const id = recordId(result.body);
        await expect(dialog).toBeHidden();
        await expect(
          page.getByRole("button", {
            name: "View attendees for 2025 edition",
            exact: true,
          }),
        ).toBeVisible();
        await testInfo.attach("created-edition", {
          body: JSON.stringify({ id, tradeshowId, year: YEAR }),
          contentType: "application/json",
        });
        return id;
      });

    // Procedure 5: Replay the four recorded checkbox selections, avoiding fragile email text locators.
    await test.step("5. Link the four recorded attendees and validate POST", async () => {
      await page
        .getByRole("button", {
          name: "View attendees for 2025 edition",
          exact: true,
        })
        .click();
      await page
        .getByRole("button", { name: "Link attendees", exact: true })
        .click();
      const region = page.getByRole("region", {
        name: "Contacts to link",
        exact: true,
      });
      await expect(region).toBeVisible();
      // Container clicks can toggle a checkbox underneath; select only explicit controls.
      for (const name of ATTENDEES) {
        const checkbox = page.getByRole("checkbox", {
          name: "Link " + name,
          exact: true,
        });
        await expect(checkbox).toBeEnabled();
        await checkbox.check();
        await expect(checkbox).toBeChecked();
      }
      for (const name of ATTENDEES)
        await expect(
          page.getByRole("checkbox", { name: "Link " + name, exact: true }),
        ).toBeChecked();
      await expect(
        page.getByRole("button", { name: "Link 4 attendees", exact: true }),
      ).toBeEnabled();
      const result = await capturePost(
        page,
        testInfo,
        "link-attendees",
        "/api/tradeshows/" +
          tradeshowId +
          "/editions/" +
          editionId +
          "/attendees",
        () =>
          page
            .getByRole("button", { name: "Link 4 attendees", exact: true })
            .click(),
        200,
      );
      if (!isRecord(result.payload))
        throw new Error("Link request must be a JSON object.");
      const selections = Object.values(result.payload).find(
        (value) => Array.isArray(value) && value.length === ATTENDEES.length,
      );
      expect(
        Array.isArray(selections),
        "POST must contain four selected attendee references",
      ).toBe(true);
      if (!Array.isArray(selections))
        throw new Error("Selected attendee references are missing.");
      expect(
        new Set(selections.map((item) => JSON.stringify(item))).size,
        "Selected references must not be duplicated",
      ).toBe(ATTENDEES.length);
      const dialog = page.getByRole("dialog");
      for (const name of ATTENDEES)
        await expect(
          dialog.getByRole("article", { name, exact: true }),
        ).toBeVisible();
      await testInfo.attach("linked-attendees", {
        body: JSON.stringify({
          tradeshowId,
          editionId,
          selectedCount: 4,
          uiNamesMatched: true,
        }),
        contentType: "application/json",
      });
    });

    // Procedure 6: Preserve all four recorded attendance clicks and the final close/year-label click.
    await test.step("6. Mark the four linked attendees as attended", async () => {
      const dialog = page.getByRole("dialog");
      await dialog
        .getByRole("article", { name: "Alex Mercer", exact: true })
        .click();
      for (const name of [
        "Alex Mercer",
        "John Bautista",
        "Maria Garcia",
        "Sofia Castillo",
      ]) {
        const attendee = dialog.getByRole("article", { name, exact: true });
        const mark = attendee.getByRole("button", {
          name: "Mark attended: " + name,
          exact: true,
        });
        await mark.click();
        await expect(attendee).toBeVisible();
        await expect(mark).toHaveCount(0);
      }
      await dialog
        .getByRole("button", { name: "Close dialog", exact: true })
        .click();
      await expect(dialog).toBeHidden();
      await card.getByText("Select a year", { exact: true }).click();
      console.info(
        "[Tradeshows POST] Workflow complete:",
        JSON.stringify({
          tradeshowId,
          editionId,
          linkedAttendees: 4,
          markedAttended: 4,
        }),
      );
      const posts = await Promise.all(observedPosts);
      for (const post of posts) {
        expect(
          post.status >= 200 && post.status < 300,
          "Recorded POST action must succeed: " + post.path,
        ).toBe(true);
        if (post.status !== 204)
          expect(post.contentType).toMatch(/^application\/json(?:;|$)/i);
      }
      console.info(
        "[Tradeshows POST] Observed POST actions:",
        JSON.stringify(posts),
      );
      await testInfo.attach("all-recorded-post-actions", {
        body: JSON.stringify(posts, null, 2),
        contentType: "application/json",
      });
    });
  });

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
          fullPage: true,
          mask: [
            page.locator("input"),
            page.locator("article"),
            page.getByRole("region", { name: "Contacts to link", exact: true }),
          ],
        }),
        contentType: "image/png",
      });
    } catch {
      console.info(
        "Failure screenshot unavailable; retaining the original error.",
      );
    }
  });
});
