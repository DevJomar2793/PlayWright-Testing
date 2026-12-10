import { expect, test } from "@playwright/test";

const APP_URL = "https://cdb.dev.ckt.ph/";
const ENDPOINT = new URL("/api/tradeshows", APP_URL);

type Edition = { id: string; year: number };
type Tradeshow = { id: string; name: string; attendees: number; editions: Edition[] };
type DirectoryData = { tradeshows: Tradeshow[]; total: number; attendees: number; unassigned: number; source: string };

test.use({ trace: "off", video: "off" });

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function expectCount(value: unknown, label: string) {
  expect(typeof value === "number" && Number.isInteger(value) && value >= 0, label + " must be a nonnegative integer").toBe(true);
}

function validateData(value: unknown): asserts value is DirectoryData {
  if (!isRecord(value) || !Array.isArray(value.tradeshows)) throw new Error("Response must contain a tradeshows array.");
  for (const field of ["total", "attendees", "unassigned"]) expectCount(value[field], field);
  expect(typeof value.source).toBe("string");
  expect(value.total).toBe(value.tradeshows.length);
  const ids = new Set<string>();
  for (const record of value.tradeshows) {
    if (!isRecord(record)) throw new Error("Each tradeshow must be an object.");
    expect(typeof record.id === "string" && record.id.length > 0, "Tradeshow ID must be a nonempty string").toBe(true);
    expect(ids.has(record.id as string), "Tradeshow IDs must be unique").toBe(false);
    ids.add(record.id as string);
    expect(typeof record.name === "string" && record.name.trim().length > 0, "Tradeshow name must be present").toBe(true);
    expectCount(record.attendees, "Tradeshow attendees");
    if (!Array.isArray(record.editions)) throw new Error("Each tradeshow must contain an editions array.");
    const editionIds = new Set<string>();
    for (const edition of record.editions) {
      if (!isRecord(edition)) throw new Error("Each edition must be an object.");
      expect(typeof edition.id === "string" && edition.id.length > 0, "Edition ID must be present").toBe(true);
      expect(editionIds.has(edition.id as string), "Edition IDs must be unique within the tradeshow").toBe(false);
      editionIds.add(edition.id as string);
      expect(typeof edition.year === "number" && Number.isInteger(edition.year), "Edition year must be an integer").toBe(true);
    }
  }
}

function sanitized(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitized);
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitized(item)]));
  return typeof value === "string" ? "[redacted]" : value;
}

test.describe("Tradeshows GET API and UI consistency", () => {
  test("UI-triggered GET matches tradeshow summaries, cards, editions, and pagination", async ({ page }, testInfo) => {
    const main = page.getByRole("main");
    const directory = main.getByRole("region", { name: "Tradeshow directory", exact: true });

    // Procedure 1: Follow the existing Tradeshows UI login procedure.
    await test.step("1. Sign in to the staging workspace", async () => {
      const username = process.env.QACDB_USERNAME, password = process.env.QACDB_PASSWORD;
      if (!username || !password) throw new Error("Set QACDB_USERNAME and QACDB_PASSWORD in .env.");
      await page.goto(new URL("/login", APP_URL).href, { waitUntil: "load" });
      await page.getByRole("textbox", { name: "Email address", exact: true }).fill(username);
      await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
      await page.getByRole("button", { name: "Log in", exact: true }).click();
      await expect.poll(() => new URL(page.url()).pathname).toBe("/dashboard");
    });

    // Procedure 2: Arm the listener before navigation and buffer the actual GET body.
    const data = await test.step("2. Open Tradeshows and validate its GET response", async () => {
      const capture = page.waitForResponse(response => {
        const url = new URL(response.url());
        return response.request().method() === "GET" && url.origin === ENDPOINT.origin &&
          url.pathname === ENDPOINT.pathname && url.searchParams.get("q") === "" &&
          [...url.searchParams].length === 1;
      }).then(async response => ({ response, bytes: await response.body() }));
      await page.getByRole("navigation", { name: "Main navigation", exact: true })
        .getByRole("link", { name: "Tradeshows", exact: true }).click();
      const { response, bytes } = await capture;
      const url = new URL(response.url());
      const metadata = {
        scenario: testInfo.title, method: response.request().method(), endpoint: url.pathname,
        query: [...url.searchParams], status: response.status(),
        contentType: response.headers()["content-type"],
      };
      console.info("[Tradeshows GET]", JSON.stringify(metadata));
      expect(metadata.method).toBe("GET");
      expect(url.origin + url.pathname).toBe(ENDPOINT.href);
      expect([...url.searchParams]).toEqual([["q", ""]]);
      expect(response.status(), "HTTP 200 was observed in staging").toBe(200);
      expect(metadata.contentType ?? "").toMatch(/^application\/json(?:;|$)/i);
      const body: unknown = JSON.parse(bytes.toString("utf8"));
      await testInfo.attach("sanitized-get-response", {
        body: JSON.stringify({ ...metadata, body: sanitized(body) }, null, 2),
        contentType: "application/json",
      });
      validateData(body);
      console.info("[Tradeshows GET] Schema validated:", JSON.stringify({
        total: body.total, linkedAttendees: body.attendees, unassigned: body.unassigned,
        editions: body.tradeshows.reduce((count, item) => count + item.editions.length, 0),
      }));
      return body;
    });

    // Procedure 3: Match summary cards without summing per-event attendee counts.
    await test.step("3. Compare the summary cards with the API data", async () => {
      await expect(page).toHaveURL(new URL("/tradeshows", APP_URL).href);
      await expect(directory).toBeVisible();
      await expect(page.getByText("Loading your tradeshows…", { exact: true })).toBeHidden();
      for (const [label, count] of [["Total tradeshows", data.total], ["Linked attendees", data.attendees], ["No tradeshow", data.unassigned]] as const) {
        const card = main.locator(".stat-card").filter({ has: page.getByText(label, { exact: true }) });
        await expect(card.locator("strong"), label + " must match the response").toHaveText(String(count));
      }
    });

    // Procedure 4: Compare only the current page, respecting UI sorting and pagination.
    await test.step("4. Compare records, editions, links, and pagination", async () => {
      expect(data.tradeshows.length, "This positive scenario requires existing QA tradeshow data").toBeGreaterThan(0);
      await expect(directory.getByRole("textbox", { name: "Search tradeshows", exact: true })).toHaveValue("");
      await expect(directory.getByRole("combobox", { name: "Sort tradeshows", exact: true })).toHaveValue("name-asc");
      const summary = directory.getByText(/Showing\s+\d+\s*[–-]\s*\d+\s+of\s+\d+\s+tradeshows/);
      await expect(summary).toBeVisible();
      const range = ((await summary.innerText()).match(/\d+/g) ?? []).map(Number);
      expect(range.length).toBe(3);
      expect(range[0]).toBe(1);
      expect(range[1]).toBeLessThanOrEqual(data.total);
      expect(range[2]).toBe(data.total);
      const expected = [...data.tradeshows].sort((a, b) => a.name.localeCompare(b.name)).slice(range[0] - 1, range[1]);
      const cards = directory.getByRole("article");
      await expect(cards).toHaveCount(expected.length);
      await expect(cards.getByRole("heading", { level: 3 })).toHaveText(expected.map(item => item.name));
      for (const [index, item] of expected.entries()) {
        const card = cards.nth(index);
        await expect(card).toHaveAccessibleName("Tradeshow " + item.name);
        await expect(card.locator("strong")).toHaveText(item.attendees.toLocaleString());
        await expect(card.getByRole("link", { name: `View ${item.attendees} attendees at ${item.name}`, exact: true }))
          .toHaveAttribute("href", "/contacts?tradeshow=" + encodeURIComponent(item.name));
        for (const edition of item.editions) await expect(card.getByText(String(edition.year), { exact: true })).toBeVisible();
      }
      await testInfo.attach("ui-api-consistency", {
        body: JSON.stringify({ status: "PASS", totalRecords: data.total, visibleRecords: expected.length, pagination: range,
          cardsMatch: true, editionYearsMatch: true, attendeeLinksMatch: true }, null, 2),
        contentType: "application/json",
      });
      console.info("[Tradeshows GET] UI/API consistency: PASS; visible records:", expected.length);
    });
  });

  test.afterEach(async ({ page }, testInfo) => {
    if (testInfo.status === testInfo.expectedStatus || page.isClosed()) return;
    const url = new URL(page.url());
    if (url.origin !== new URL(APP_URL).origin || url.pathname !== "/tradeshows") return;
    try {
      await testInfo.attach("failure-screenshot", {
        body: await page.screenshot({ fullPage: true, animations: "disabled" }), contentType: "image/png",
      });
    } catch {
      console.info("Screenshot unavailable; retaining the original failure.");
    }
  });
});
