import {
  expect,
  test,
  type APIResponse,
  type Response,
  type Page,
} from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
const CONTACTS_API_URL = new URL("/api/contacts", APP_URL).toString();
const SAFE_RESPONSE_HEADERS = [
  "content-type",
  "cache-control",
  "etag",
  "last-modified",
  "date",
];

type Attendee = {
  id: string;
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
  color: string;
};

type ContactsResponse = {
  contacts: Attendee[];
  total: number;
  companies: number;
  tags: unknown[];
  tradeshows: unknown[];
  source: string;
};

test.use({ trace: "off" });

// Check that a value is an object rather than null or an array.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Check the fields and value types of one attendee before using the record.
function isAttendee(value: unknown): value is Attendee {
  if (!isRecord(value)) {
    return false;
  }

  const stringFields = [
    "id",
    "first_name",
    "last_name",
    "email",
    "company",
    "city",
    "state",
    "country",
    "name",
    "color",
  ];

  return (
    stringFields.every((field) => typeof value[field] === "string") &&
    Array.isArray(value.tradeshows) &&
    Array.isArray(value.tags)
  );
}

// Check the full response structure, including attendee records and counts.
function isContactsResponse(value: unknown): value is ContactsResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.contacts) &&
    value.contacts.every(isAttendee) &&
    Number.isInteger(value.total) &&
    Number.isInteger(value.companies) &&
    Array.isArray(value.tags) &&
    Array.isArray(value.tradeshows) &&
    typeof value.source === "string"
  );
}

// Include only the listed response headers in the test log.
function getSafeResponseHeaders(response: APIResponse | Response) {
  const headers = response.headers();
  return Object.fromEntries(
    SAFE_RESPONSE_HEADERS.filter((name) => headers[name] !== undefined).map(
      (name) => [name, headers[name]],
    ),
  );
}

// Log a response summary without personal record details or query values.
async function logApiResponse(
  response: APIResponse | Response,
  bodySummary: unknown,
  validationResults: string[],
) {
  const url = new URL(response.url());
  console.info("========== API VALIDATION ==========");
  console.info("Test scenario:", test.info().title);
  console.info("Method:", "request" in response ? response.request().method() : "GET (unauthenticated APIRequestContext.get)");
  console.info("URL:", `${url.origin}${url.pathname}`);
  console.info("Query parameter names:", JSON.stringify([...url.searchParams.keys()]));
  console.info("Status:", response.status());
  console.info("Response headers:", JSON.stringify(getSafeResponseHeaders(response)));
  console.info(
    "Response body (PII-redacted summary):",
    JSON.stringify(bodySummary),
  );
  console.info(
    "Validation results:",
    validationResults.length > 0 ? validationResults.join("; ") : "failed",
  );
  console.info("====================================");
  await test.info().attach("sanitized-get-evidence", {
    body: JSON.stringify({ scenario: test.info().title, method: "GET", endpoint: url.pathname, queryParameterNames: [...url.searchParams.keys()], status: response.status(), headers: getSafeResponseHeaders(response), body: bodySummary, validationResults }, null, 2),
    contentType: "application/json",
  });
}

// Sign in with the QA account and wait for authenticated navigation to appear.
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

test.describe("Attendee GET API and UI consistency", () => {

// Check that the attendee API data matches the directory counts and visible rows.
test("authenticated GET validates attendee cards and table data", async ({
  page,
}) => {
  await test.step("1–6. Capture and validate the UI GET and attendee data", async () => {
  // Procedure 1: Sign in and open the attendee directory.
  await signIn(page);
  const getResponsePromise = page.waitForResponse(response =>
    response.request().method() === "GET" &&
    response.url() === CONTACTS_API_URL
  ).then(async response => ({ response, body: await response.json() as unknown }));
  await page.getByRole("link", { name: "Attendees", exact: true }).click();
  await expect(
    page.getByText(/Showing \d+.* of \d+ attendees/),
  ).toBeVisible();

  // Procedure 2: Read visible rows as test data without hardcoding PII.
  const table = page
    .getByRole("region", { name: "Attendee database" })
    .getByRole("table")
    .first();
  const tableRows = table.locator("tbody tr");
  await expect(tableRows.first()).toBeVisible();
  const tableRowCount = await tableRows.count();
  const expectedTableRows = await Promise.all(
    Array.from({ length: tableRowCount }, async (_, index) => {
      const cells = tableRows.nth(index).getByRole("cell");
      return {
        first_name: (await cells.nth(0).locator("strong").innerText()).trim(),
        last_name: (await cells.nth(1).innerText()).trim(),
        email: (await cells.nth(2).getByRole("link").innerText()).trim(),
      };
    }),
  );

  // Procedure 3: This GET supplies both card counts and attendee table data.
  const captured = await getResponsePromise;
  const apiResponse = captured.response;
  const validationResults: string[] = [];
  let bodySummary: unknown = "not parsed";

  try {
    expect(apiResponse.request().method()).toBe("GET");
    expect(apiResponse.url()).toBe(CONTACTS_API_URL);
    validationResults.push("GET endpoint: passed");
    expect(new URL(apiResponse.url()).search).toBe("");
    validationResults.push("Query parameters: none");
    expect(apiResponse.status()).toBe(200);
    validationResults.push("HTTP status: passed");

    const contentType = apiResponse.headers()["content-type"] ?? "";
    expect(contentType).toMatch(/^application\/json(?:;|$)/i);
    validationResults.push("Content type: JSON");

    // Procedure 4: Validate JSON structure, types, and empty-string handling.
    const parsedBody: unknown = captured.body;
    const isValidBody = isContactsResponse(parsedBody);
    expect(isValidBody, "GET response should match the observed contacts schema").toBe(
      true,
    );
    if (!isValidBody) {
      throw new Error("GET /api/contacts returned an unexpected JSON structure.");
    }

    expect(parsedBody.contacts.length).toBeGreaterThan(0);
    expect(parsedBody.total).toBe(parsedBody.contacts.length);
    validationResults.push("JSON schema, record fields, and counts: passed");

    bodySummary = {
      rootFields: Object.keys(parsedBody),
      total: parsedBody.total,
      companies: parsedBody.companies,
      tradeshows: parsedBody.tradeshows.length,
      contactCount: parsedBody.contacts.length,
      contactFields: Object.keys(parsedBody.contacts[0]),
      emptyStateCount: parsedBody.contacts.filter(
        (attendee) => attendee.state === "",
      ).length,
      emptyCountryCount: parsedBody.contacts.filter(
        (attendee) => attendee.country === "",
      ).length,
    };

    // Procedure 5: Match the API counts to the attendee directory cards.
    const cardValue = (label: string) =>
      page
        .getByRole("main")
        .getByText(label, { exact: true })
        .locator("xpath=../..")
        .locator("strong");

    await expect(cardValue("Total attendees")).toHaveText(
      String(parsedBody.total),
    );
    await expect(cardValue("Companies")).toHaveText(
      String(parsedBody.companies),
    );
    await expect(cardValue("Tradeshows")).toHaveText(
      String(parsedBody.tradeshows.length),
    );
    validationResults.push("Attendee, company, and tradeshow cards match API");

    // Procedure 6: Match every visible table row to the API response.
    const seenRows = new Map<string, number>();
    for (const expectedAttendee of expectedTableRows) {
      const key = JSON.stringify(expectedAttendee);
      const occurrences = (seenRows.get(key) ?? 0) + 1;
      seenRows.set(key, occurrences);
      const apiOccurrences = parsedBody.contacts.filter(attendee =>
        Object.entries(expectedAttendee).every(([field, value]) => attendee[field as keyof Attendee] === value)
      ).length;
      expect(occurrences <= apiOccurrences, "Visible rows must not contain unexpected duplicates").toBe(true);
      const matchingAttendee = parsedBody.contacts.find(
        (attendee) => attendee.email === expectedAttendee.email,
      );
      expect(
        matchingAttendee,
        "Each visible table row should exist in the API response",
      ).toBeDefined();
      if (!matchingAttendee) {
        throw new Error("A visible attendee was not present in the API response.");
      }
      expect(Object.entries(expectedAttendee).every(([key, value]) => matchingAttendee[key as keyof Attendee] === value), "Visible row fields must match the API record").toBe(true);
    }
    validationResults.push(
      `${expectedTableRows.length} visible table rows match API records`,
    );
    const summaryText = await page.getByText(/Showing \d+.* of \d+ attendees/).innerText();
    const range = (summaryText.match(/\d+/g) ?? []).map(Number);
    expect(range.length, "Pagination summary must contain start, end, and total").toBe(3);
    expect(range[1] - range[0] + 1, "Pagination range must match the visible row count").toBe(expectedTableRows.length);
    expect(range[2], "Pagination total must match the API total").toBe(parsedBody.total);
    validationResults.push("Pagination summary and duplicate occurrence counts: passed");
  } finally {
    await logApiResponse(apiResponse, bodySummary, validationResults);
  }
  });
});

// Check that requesting attendees without signing in returns a JSON error with status 401.
test("unauthenticated GET is rejected with a JSON 401 response", async ({
  request,
}) => {
  await test.step("1–2. Validate unauthenticated GET rejection", async () => {
  // Procedure 1: Request the verified endpoint without browser authentication.
  const apiResponse = await request.get(CONTACTS_API_URL);
  const validationResults: string[] = [];
  let bodySummary: unknown = "not parsed";

  try {
    expect(apiResponse.url()).toBe(CONTACTS_API_URL);
    validationResults.push("GET endpoint: passed");
    expect(apiResponse.status()).toBe(401);
    validationResults.push("HTTP status: 401");
    expect(apiResponse.headers()["content-type"] ?? "").toMatch(
      /^application\/json(?:;|$)/i,
    );

    // Procedure 2: Validate the observed JSON error shape without logging details.
    const errorBody: unknown = await apiResponse.json();
    expect(isRecord(errorBody)).toBe(true);
    if (!isRecord(errorBody)) {
      throw new Error("Unauthenticated response should be a JSON object.");
    }

    expect(typeof errorBody.detail).toBe("string");
    bodySummary = {
      fields: Object.keys(errorBody),
      detailType: typeof errorBody.detail,
    };
    validationResults.push("JSON error body: passed");
  } finally {
    await logApiResponse(apiResponse, bodySummary, validationResults);
  }
  });
});

});
