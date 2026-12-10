import { expect, test, type Locator, type Page } from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
const CONTACTS_API_URL = new URL("/api/contacts", APP_URL).toString();

type Attendee = {
  first_name: string;
  last_name: string;
  email: string;
  company: string;
  city: string;
  state: string;
  country: string;
  name: string;
  tradeshows: unknown[];
  tags: unknown[];
};

type ContactsResponse = {
  contacts: Attendee[];
  total: number;
  tradeshows: string[];
};

test.use({ trace: "off" });

// Check that the response value is an object before reading its fields.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Check the attendee fields and lists needed by the search assertions.
function isAttendee(value: unknown): value is Attendee {
  if (!isRecord(value)) {
    return false;
  }

  const stringFields = [
    "first_name",
    "last_name",
    "email",
    "company",
    "city",
    "state",
    "country",
    "name",
  ];

  return (
    stringFields.every((field) => typeof value[field] === "string") &&
    Array.isArray(value.tradeshows) &&
    Array.isArray(value.tags)
  );
}

// Check the response structure before using it to calculate expected results.
function isContactsResponse(value: unknown): value is ContactsResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.contacts) &&
    value.contacts.every(isAttendee) &&
    typeof value.total === "number" &&
    Array.isArray(value.tradeshows) &&
    value.tradeshows.every((tradeshow) => typeof tradeshow === "string")
  );
}

// Match names, email, location, and tradeshows without case differences or outer spaces.
function matchesSearch(attendee: Attendee, searchTerm: string) {
  const normalizedTerm = searchTerm.trim().toLowerCase();
  if (!normalizedTerm) {
    return true;
  }

  const searchableFields = [
    attendee.first_name,
    attendee.last_name,
    attendee.name,
    attendee.email,
    attendee.city,
    attendee.state,
    attendee.country,
    ...attendee.tradeshows,
  ];

  return searchableFields.some(
    (field) =>
      typeof field === "string" &&
      field.toLowerCase().includes(normalizedTerm),
  );
}

// Keep only attendees that match both the search text and the chosen tradeshow.
function expectedResults(
  attendees: Attendee[],
  searchTerm: string,
  tradeshow: string,
) {
  return attendees.filter(
    (attendee) =>
      matchesSearch(attendee, searchTerm) &&
      (!tradeshow || attendee.tradeshows.includes(tradeshow)),
  );
}

// Sign in with the QA account before opening the protected attendee directory.
async function signIn(page: Page) {
  const username = process.env.QACDB_USERNAME;
  const password = process.env.QACDB_PASSWORD;

  if (!username || !password) {
    throw new Error(
      "Add QACDB_USERNAME and QACDB_PASSWORD to the root .env file.",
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
  await expect(
    page.getByRole("link", { name: "Attendees", exact: true }),
  ).toBeVisible();
}

// Compare visible rows and counts with the expected attendees, including no-match results.
async function expectResults(
  page: Page,
  table: Locator,
  attendees: Attendee[],
  pageSize: number,
) {
  const emailLinks = table.locator('tbody a[href^="mailto:"]');
  const resultSummary = page.getByText(/Showing \d+.* of \d+ attendees/);
  const emptyState = page.getByText("No attendees found", { exact: true });

  if (attendees.length === 0) {
    await expect(emptyState).toBeVisible();
    await expect(emailLinks).toHaveCount(0);
    await expect(resultSummary).toHaveCount(0);
    return;
  }

  await expect(emptyState).toBeHidden();
  await expect(resultSummary).toContainText(
    `of ${attendees.length} attendees`,
  );
  await expect(emailLinks).toHaveCount(Math.min(attendees.length, pageSize));

  const visibleEmails = (await emailLinks.allTextContents()).map((email) =>
    email.trim(),
  );
  const visibleRecords = await Promise.all(
    visibleEmails.map(async (email, index) => {
      const emailLink = emailLinks.nth(index);
      const row = emailLink.locator("xpath=ancestor::tr");
      const cells = row.getByRole("cell");
      return {
        first_name: (await cells.nth(0).locator("strong").innerText()).trim(),
        last_name: (await cells.nth(1).innerText()).trim(),
        email,
      };
    }),
  );

  // Count repeated records so duplicate names or emails are matched correctly.
  const expectedOccurrences = new Map<string, number>();
  for (const attendee of attendees) {
    const key = JSON.stringify([
      attendee.first_name,
      attendee.last_name,
      attendee.email,
    ]);
    expectedOccurrences.set(key, (expectedOccurrences.get(key) ?? 0) + 1);
  }

  const visibleRowsMatchApi = visibleRecords.every((record) => {
    const key = JSON.stringify([
      record.first_name,
      record.last_name,
      record.email,
    ]);
    const remaining = expectedOccurrences.get(key) ?? 0;
    if (remaining === 0) {
      return false;
    }

    expectedOccurrences.set(key, remaining - 1);
    return true;
  });
  expect(visibleRowsMatchApi).toBe(true);
}

// Check search, tradeshow filters, combined filters, and empty results against the API data.
test("attendee search, tradeshow dropdown, and combined filters return matching results", async ({
  page,
}) => {
  // Procedure 1: Sign in, open Attendees, and load the verified GET data.
  const { attendees, search, tradeshowFilter, table, pageSize, parsedBody } = await test.step("1. Sign in and validate GET data", async () => {
    await signIn(page);
    await page.getByRole("link", { name: "Attendees", exact: true }).click();
    await expect(
      page.getByText(/Showing \d+.* of \d+ attendees/),
    ).toBeVisible();

    const apiResponse = await page.context().request.get(CONTACTS_API_URL);
    expect(apiResponse.url()).toBe(CONTACTS_API_URL);
    expect(apiResponse.status()).toBe(200);
    expect(apiResponse.headers()["content-type"] ?? "").toMatch(
      /^application\/json(?:;|$)/i,
    );

    const parsedBody: unknown = await apiResponse.json();
    const validResponse = isContactsResponse(parsedBody);
    expect(validResponse, "GET /api/contacts should return its observed schema").toBe(
      true,
    );
    if (!validResponse) {
      throw new Error("GET /api/contacts returned an unexpected response shape.");
    }

    const attendees = parsedBody.contacts;
    const search = page.getByRole("textbox", { name: "Search attendees" });
    const tradeshowFilter = page.getByRole("combobox", {
      name: "Filter by tradeshow",
    });
    const table = page
      .getByRole("region", { name: "Attendee database" })
      .getByRole("table")
      .first();
    const tableRows = table.locator("tbody tr");
    const pageSize = await table.locator('tbody a[href^="mailto:"]').count();

    await expect(search).toBeVisible();
    await expect(tradeshowFilter).toBeVisible();
    await expect(tradeshowFilter).toBeEnabled();
    expect(pageSize).toBeGreaterThan(0);

    console.info(
      "Search test data:",
      JSON.stringify({
        method: "GET",
        url: new URL(apiResponse.url()).pathname,
        status: apiResponse.status(),
        attendeeCount: attendees.length,
        tradeshowOptionCount: parsedBody.tradeshows.length,
      }),
    );
    return { attendees, search, tradeshowFilter, table, pageSize, parsedBody };
  });
  // Procedure 2: Verify the native dropdown's options and default selection.
  const { tradeShow } = await test.step("2. Verify dropdown options and defaults", async () => {
    const dropdownOptions = await tradeshowFilter
      .locator("option")
      .evaluateAll((options) =>
        options.map((option) => ({
          label: option.textContent?.trim() ?? "",
          value: (option as HTMLOptionElement).value,
        })),
      );
    expect(dropdownOptions).toEqual([
      { label: "All tradeshows", value: "" },
      ...parsedBody.tradeshows.map((tradeshow) => ({
        label: tradeshow,
        value: tradeshow,
      })),
    ]);
    await expect(tradeshowFilter).toHaveValue("");
    await expectResults(page, table, attendees, pageSize);

    const tradeShow = parsedBody.tradeshows.find(
      (option) => option === "ARA",
    );
    expect(tradeShow).toBeDefined();
    if (!tradeShow) {
      throw new Error("The recorded workflow's ARA tradeshow option is unavailable.");
    }
    return { tradeShow };
  });
  // Procedure 3: Search for the existing Maria record and support Enter.
  const { validSearch } = await test.step("3. Verify valid search and Enter", async () => {
    const validSearch = "maria";
    const validSearchResults = expectedResults(attendees, validSearch, "");
    expect(validSearchResults.length).toBeGreaterThan(0);
    await search.fill(validSearch);
    await expectResults(page, table, validSearchResults, pageSize);
    await search.press("Enter");
    await expectResults(page, table, validSearchResults, pageSize);
    return { validSearch };
  });
  // Procedure 4: Validate partial and whitespace-padded searches.
  await test.step("4. Verify partial and padded searches", async () => {
    const partialSearch = validSearch.slice(0, 3);
    await search.fill(partialSearch);
    await expectResults(
      page,
      table,
      expectedResults(attendees, partialSearch, ""),
      pageSize,
    );
    const paddedSearch = `  ${validSearch}  `;
    await search.fill(paddedSearch);
    await expectResults(
      page,
      table,
      expectedResults(attendees, paddedSearch, ""),
      pageSize,
    );
  });
  // Procedure 5: Combine the search with the tradeshow filter.
  await test.step("5. Verify combined filters", async () => {
    await search.fill(validSearch);
    await tradeshowFilter.selectOption(tradeShow);
    await expect(tradeshowFilter).toHaveValue(tradeShow);
    const combinedResults = expectedResults(
      attendees,
      validSearch,
      tradeShow,
    );
    await expectResults(page, table, combinedResults, pageSize);
  });
  // Procedure 6: Open a tradeshow-filtered URL and check the selected option and results.
  const { tradeShowResults } = await test.step("6. Verify filtered URL", async () => {
    const filteredUrl = new URL("/contacts", APP_URL);
    filteredUrl.searchParams.set("tradeshow", tradeShow);
    await page.goto(filteredUrl.toString(), { waitUntil: "domcontentloaded" });
    await expect(
      page.getByText(/Showing \d+.* of \d+ attendees/),
    ).toBeVisible();
    await expect(tradeshowFilter).toHaveValue(tradeShow);
    await expect(search).toHaveValue("");
    const tradeShowResults = expectedResults(attendees, "", tradeShow);
    await expectResults(page, table, tradeShowResults, pageSize);
    return { tradeShowResults };
  });
  // Procedure 7: Reject special and nonexistent searches without stale rows.
  await test.step("7. Verify no-match searches", async () => {
    for (const invalidSearch of ["@@@###", "no-attendee-match-92831"]) {
      await search.fill(invalidSearch);
      await expectResults(
        page,
        table,
        expectedResults(attendees, invalidSearch, tradeShow),
        pageSize,
      );
    }
  });
  // Procedure 8: Clearing search keeps the active tradeshow filter.
  await test.step("8. Verify clearing preserves filter", async () => {
    await search.fill("");
    await expect(tradeshowFilter).toHaveValue(tradeShow);
    await expectResults(page, table, tradeShowResults, pageSize);
  });

});
