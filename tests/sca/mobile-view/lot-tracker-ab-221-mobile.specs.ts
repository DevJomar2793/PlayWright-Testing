import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

type LayoutResult = { section: string; metrics: unknown; issues: string[]; observations?: string[] };

// Wait for fonts and finite transitions before collecting geometry.
async function measure(root: Locator, section: string, centered = false): Promise<LayoutResult> {
  await root.evaluate(async e => {
    await e.ownerDocument.fonts.ready;
    await Promise.all(e.getAnimations({ subtree: true }).filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => undefined)));
    await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  });
  const result = await root.evaluate((e, centered) => {
    const d = e.ownerDocument, w = d.defaultView!, r = e.getBoundingClientRect();
    const issues: string[] = [], textIssues: { tag: string; index: number; reasons: string[] }[] = [];
    const fragments: {index:number;left:number;right:number;top:number;bottom:number}[] = [];
    const canvas = d.createElement("canvas").getContext("2d")!;
    const visible = (n: Element) => n.getClientRects().length > 0 && w.getComputedStyle(n).visibility !== "hidden";
    const centerOffset = Math.abs((r.left + r.right) / 2 - d.documentElement.clientWidth / 2);
    if (centered && centerOffset > 4) issues.push("Dialog center offset: " + centerOffset.toFixed(1) + "px");
    if (r.left < -1 || r.right > d.documentElement.clientWidth + 1) issues.push("Container exceeds viewport");
    if (e.scrollWidth > e.clientWidth + 1) issues.push("Container requires horizontal scrolling");
    const walker = d.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let node: Node | null, index = 0;
    while ((node = walker.nextNode())) {
      const p = node.parentElement;
      if (!node.textContent?.trim() || !p || !visible(p) || ["SCRIPT", "STYLE"].includes(p.tagName) || p.closest('.sr-only,[role="region"][data-state="closed"]')) continue;
      const range = d.createRange(); range.selectNodeContents(node);
      const box = p.getBoundingClientRect(), reasons = new Set<string>();
      for (const line of Array.from(range.getClientRects())) {
        if (!line.width || !line.height) continue;
        // Font glyphs can exceed a line-height vertically without being clipped.
        if (line.left < box.left - 1 || line.right > box.right + 1) reasons.add("Text exceeds its box");
        const parentStyle = w.getComputedStyle(p);
        if (["hidden","clip"].includes(parentStyle.overflowY) && p.scrollHeight > p.clientHeight+1 && (line.top < box.top-1 || line.bottom > box.bottom+1)) reasons.add("Text is vertically clipped");
        if (Number.parseInt(parentStyle.getPropertyValue("-webkit-line-clamp")) > 0 && p.scrollHeight > p.clientHeight+1) reasons.add("Text is line-clamped");
        // Compare only painted intersections: offscreen rows may share coordinates
        // with a footer while being clipped by their vertical scroll container.
        // Range rectangles include font leading, so adjacent wrapped lines can
        // intersect even when their visible letters do not. Compare ink bounds.
        canvas.font = `${parentStyle.fontStyle} ${parentStyle.fontWeight} ${parentStyle.fontSize} ${parentStyle.fontFamily}`;
        const ink = canvas.measureText(node.textContent!);
        const fontHeight = ink.fontBoundingBoxAscent + ink.fontBoundingBoxDescent;
        const scale = fontHeight ? line.height / fontHeight : 1;
        const inkTop = line.top + (ink.fontBoundingBoxAscent - ink.actualBoundingBoxAscent) * scale;
        const inkBottom = line.top + (ink.fontBoundingBoxAscent + ink.actualBoundingBoxDescent) * scale;
        const painted = {index,left:Math.max(0,line.left),right:Math.min(d.documentElement.clientWidth,line.right),top:Math.max(0,inkTop),bottom:Math.min(w.innerHeight,inkBottom)};
        for (let a:Element|null=p;a;a=a.parentElement) {
          const style=w.getComputedStyle(a), b=a.getBoundingClientRect();
          if (style.overflowX!=="visible") {painted.left=Math.max(painted.left,b.left);painted.right=Math.min(painted.right,b.right);}
          if (style.overflowY!=="visible") {painted.top=Math.max(painted.top,b.top);painted.bottom=Math.min(painted.bottom,b.bottom);}
        }
        if(painted.right>painted.left && painted.bottom>painted.top) fragments.push(painted);
        if (line.left < r.left - 1 || line.right > r.right + 1) reasons.add("Text exceeds dialog width");
        // Vertical scrolling is allowed; horizontal clipping is not.
        for (let a: Element | null = p; a && e.contains(a); a = a.parentElement) {
          const style = w.getComputedStyle(a), b = a.getBoundingClientRect();
          if (style.overflowX !== "visible" && (line.left < b.left - 1 || line.right > b.right + 1)) reasons.add("Text is horizontally clipped");
          if (style.textOverflow === "ellipsis" && a.scrollWidth > a.clientWidth + 1) reasons.add("Text is truncated");
        }
      }
      if (reasons.size) textIssues.push({ tag: p.tagName, index, reasons: [...reasons] });
      index++;
    }
    let overlaps = 0;
    for (let i=0;i<fragments.length;i++) for (let j=i+1;j<fragments.length;j++) {
      const a=fragments[i],b=fragments[j];
      if (a.index!==b.index && Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1) overlaps++;
    }
    // Range and canvas geometry cannot establish whether the UI is readable.
    // Text and status-badge geometry are advisory per the user's review.
    const observations: string[] = [];
    if (textIssues.length) observations.push(textIssues.length + " text geometry candidates for visual review");
    if (overlaps) observations.push(overlaps + " estimated text-bound intersections for visual review");
    const tables = Array.from(e.querySelectorAll("table")).filter(visible).map(t => {
      const b = t.getBoundingClientRect();
      return { left: b.left, right: b.right, scrollWidth: t.scrollWidth, clientWidth: t.clientWidth };
    });
    if (tables.some(t => t.left < r.left-1 || t.right > r.right+1 || t.scrollWidth > t.clientWidth+1)) issues.push("Table exceeds dialog or requires swiping");
    return { metrics: { left:r.left, right:r.right, viewport:d.documentElement.clientWidth, centerOffset, scrollWidth:e.scrollWidth, clientWidth:e.clientWidth, textGeometryCandidates: textIssues, estimatedTextIntersections: overlaps, tables }, issues, observations };
  }, centered);
  return { section, ...result };
}

async function screenshot(page: Page, info: TestInfo, section: string, root: Locator) {
  const contacts = root.locator("tr").filter({hasText: /(?:Seller|Buyer) (?:Email|Mobile)/}).locator("td:last-child");
  await info.attach(section.replace(/[^a-z0-9]+/gi,"-"), {
    body: await page.screenshot({animations:"disabled", timeout:10000, mask:[page.locator('input[type="password"]'),contacts]}),
    contentType:"image/png",
  });
}

// This targeted check uses badge and card boxes, not estimated font bounds.
async function measureStatusBadge(card: Locator, section: string) {
  const result = await card.evaluate(element => {
    const win = element.ownerDocument.defaultView!;
    const tolerance = 1; // Allow fractional CSS-pixel rounding only.
    const visible = (e: Element) => e.getClientRects().length > 0 && win.getComputedStyle(e).visibility !== "hidden";
    const bounds = (e: Element) => {
      const r = e.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const cardBounds = bounds(element);
    const descendants = Array.from(element.querySelectorAll("*"));
    const badges = descendants.filter(e => visible(e) && e.textContent?.trim() === "Not Found" &&
      !Array.from(e.children).some(child => child.textContent?.trim() === "Not Found"));
    const observations: string[] = [];
    if (badges.length !== 1) observations.push(`Expected one visible Not Found status, found ${badges.length}`);
    const measurements = badges.map(badge => {
      const box = bounds(badge);
      const overflow = {
        left: Math.max(0, cardBounds.left - box.left), right: Math.max(0, box.right - cardBounds.right),
        top: Math.max(0, cardBounds.top - box.top), bottom: Math.max(0, box.bottom - cardBounds.bottom),
      };
      for (const [edge, pixels] of Object.entries(overflow)) {
        if (pixels > tolerance) observations.push(`Not Found status exceeds the card ${edge} edge by ${pixels.toFixed(2)}px`);
      }
      if (badge.scrollWidth > badge.clientWidth + tolerance || badge.scrollHeight > badge.clientHeight + tolerance) {
        observations.push("Not Found text does not fit inside its status badge");
      }
      const peers = descendants.filter(e => e !== badge && !e.contains(badge) && !badge.contains(e) && visible(e) &&
        ((e.children.length === 0 && !!e.textContent?.trim()) || e.matches("input,select,textarea,button,a")));
      const overlaps: { peerTag: string; peerIndex: number; width: number; height: number }[] = [];
      for (const [peerIndex, peer] of peers.entries()) {
        const other = bounds(peer);
        const width = Math.min(box.right, other.right) - Math.max(box.left, other.left);
        const height = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
        if (width > tolerance && height > tolerance) overlaps.push({ peerTag: peer.tagName, peerIndex, width, height });
      }
      if (overlaps.length) observations.push(`Not Found status overlaps ${overlaps.length} neighboring text/control boxes`);
      return { bounds: box, overflow, overlaps };
    });
    return {
      cardTitle: element.querySelector("button[aria-expanded] h3")?.textContent?.trim() ?? "Timeline card",
      cardBounds, badgeCount: badges.length, badges: measurements, observations,
    };
  });
  return { section, ...result };
}

test.describe("LOT Tracker AB 221-1 and AB 260 mobile UI regressions", () => {
  test("list fits without swiping and timeline sections can be opened", async ({page}, info) => {
    info.annotations.push({ type: "visual-review", description: "The user requested that 320px Not Found status-badge findings be informational, not test failures. Navigation, centering, viewport fit, and timeline interactions remain asserted." });
    const frame = page.frameLocator("#iframenextjs");
    const lotsForSale = frame.getByRole("dialog", { name: "LOTs For Sale", exact: true });
    // Warning badges can prefix the visible code with ! on wider screens.
    const lot4ulaCell = lotsForSale.getByRole("cell").filter({ hasText: "4ULA" });
    const results: LayoutResult[] = [];
    const badgeResults: Awaited<ReturnType<typeof measureStatusBadge>>[] = [];
    const networkIssues: { path: string; status?: number; failure?: string }[] = [];
    page.on("requestfailed", request => networkIssues.push({ path: new URL(request.url()).origin + new URL(request.url()).pathname, failure: request.failure()?.errorText }));
    page.on("response", response => { if (response.status() >= 400) networkIssues.push({ path: new URL(response.url()).origin + new URL(response.url()).pathname, status: response.status() }); });
    const record = async (root: Locator, section: string, centered = false) => {
      const result = await measure(root, section, centered);
      results.push(result);
      await screenshot(page, info, section, root);
      expect.soft(result.issues, section + ": inspect attached measurements and screenshot").toEqual([]);
    };
    try {
      // Procedure 1: Preserve the existing login and Appraisal Boss navigation.
      await test.step("1. Sign in and open LOT Tracker", async () => {
        const username = process.env.QA_USERNAME, password = process.env.QA_PASSWORD;
        if (!username || !password) throw new Error("Set QA_USERNAME and QA_PASSWORD in .env.");
        await page.goto("https://www-test.scrapcatapp.com/", {waitUntil:"load"});
        await page.getByRole("textbox",{name:"Username",exact:true}).fill(username);
        await page.getByRole("textbox",{name:"UserPasswordname",exact:true}).fill(password);
        await expect(page.getByRole("textbox",{name:"Username",exact:true})).toHaveValue(username);
        await expect(page.getByRole("textbox",{name:"UserPasswordname",exact:true})).toHaveValue(password);
        await page.getByRole("button",{name:/Log in/i}).click();
        await expect(page.getByText("Appraisal Boss",{exact:true})).toBeVisible({timeout:30000});
        await page.getByText("Appraisal Boss",{exact:true}).click();
        await expect(page.getByText("Appraiser Boss Dashboard",{exact:true})).toBeVisible();
        const link = page.getByRole("link",{name:"LOT Tracker",exact:true});
        if (!await link.isVisible()) await page.locator(".ExpanderImg").click();
        await link.click();
        await page.waitForLoadState("load");
        await expect(frame.getByText("LOTs",{exact:true}).first()).toBeVisible({timeout:60000});
      });
      // Procedure 2: Measure both documents and the iframe within the physical viewport.
      await test.step("2. Check outer page and iframe bounds", async () => {
        for (const [section,root] of [["Outer page",page.locator("body")],["Tracker document",frame.locator("body")]] as const) {
          const metrics = await root.evaluate(e => ({width:Math.max(e.scrollWidth,e.ownerDocument.documentElement.scrollWidth),viewport:e.ownerDocument.documentElement.clientWidth,scrollX:e.ownerDocument.defaultView!.scrollX}));
          const issues = metrics.width > metrics.viewport+1 ? ["Document has horizontal overflow"] : [];
          results.push({section,metrics,issues});
          expect.soft(issues,section).toEqual([]);
        }
        const box = await page.locator("#iframenextjs").boundingBox();
        expect.soft(!!box && box.x>=-1 && box.x+box.width<=page.viewportSize()!.width+1,"Iframe fits physical viewport").toBe(true);
      });
      // Procedure 3: Wait for real rows before checking centering and all four columns.
      await test.step("3. AB 221-1: LOTs For Sale fits without swiping", async () => {
        const card = frame.locator("div.cursor-pointer").filter({has:frame.getByText("AB-221",{exact:true})});
        await expect(card).toHaveCount(1);
        const count = card.getByText(/^\d+$/).first();
        await expect(count, "Wait for the tracker data and interactive card to load").toBeVisible({timeout:60000});
        await count.click();
        const dialog = lotsForSale;
        await expect(lot4ulaCell, "LOT 4ULA must match uniquely, including its warning badge").toHaveCount(1, {timeout:60000});
        await expect(lot4ulaCell,"Precondition: lot 4ULA must be available").toBeVisible({timeout:60000});
        const matchedCell = { project: info.project.name, count: await lot4ulaCell.count(), text: (await lot4ulaCell.innerText()).trim() };
        console.info("[LOT 4ULA locator]", JSON.stringify(matchedCell));
        await info.attach("lot-4ula-locator", { body: JSON.stringify(matchedCell, null, 2), contentType: "application/json" });
        for (const name of ["LOT #","Award Date","Seller Name","Units"]) await expect(dialog.getByRole("columnheader",{name,exact:true})).toBeVisible();
        await expect(dialog.getByRole("button",{name:"Close",exact:true})).toBeEnabled();
        await record(dialog,"AB 221-1 LOTs For Sale",true);
      });
      // Procedure 4: Check the same LOT summary and its View Graphic control.
      await test.step("4. LOT 4ULA Transaction Summary", async () => {
        await lot4ulaCell.click();
        const summary = frame.getByRole("dialog",{name:/LOT # 4ULA.*Transaction Summary/});
        await expect(summary).toBeVisible();
        await expect(summary.getByRole("cell",{name:"smartAR",exact:true})).toBeVisible({timeout:60000});
        await expect(summary.getByRole("button",{name:"View Graphic",exact:true})).toBeEnabled();
        await record(summary,"LOT 4ULA Transaction Summary",true);
      });
      // Procedure 5: Check every timeline box collapsed and each expanded section.
      await test.step("5. AB 260: timeline text containment", async () => {
        await frame.getByRole("button",{name:"View Graphic",exact:true}).click();
        const timeline = frame.getByRole("dialog",{name:/LOT # 4ULA.*Transaction Timeline/});
        await expect(timeline).toBeVisible();
        const sections = timeline.locator("button[aria-expanded]");
        // Later cards are hidden by scroll-reveal until brought into view.
        await expect(sections.first()).toBeVisible({timeout:60000});
        await expect(timeline.getByText("Loading...",{exact:true})).toBeHidden({timeout:60000});
        await record(timeline,"AB 260 collapsed timeline",true);
        const count = await sections.count();
        expect(count,"Expandable timeline sections must exist").toBeGreaterThan(0);
        for (let index=0;index<count;index++) {
          const button = sections.nth(index);
          const card = button.locator('xpath=ancestor::div[contains(@class,"vertical-timeline-element-content")][1]');
          const checkStatus = async (state: string) => {
            if (page.viewportSize()?.width !== 320) return;
            const result = await measureStatusBadge(card, `AB 260 ${state} section ${index + 1}`);
            badgeResults.push(result);
            console.info("[AB 260 status observation]", JSON.stringify({ section: result.section, card: result.cardTitle, badgeCount: result.badgeCount, observations: result.observations }));
          };
          await button.scrollIntoViewIfNeeded();
          await expect(button).toBeVisible();
          await record(timeline,"AB 260 collapsed section "+(index+1));
          await checkStatus("collapsed");
          await button.click();
          await expect(button).toHaveAttribute("aria-expanded","true");
          await record(timeline,"AB 260 expanded section "+(index+1));
          await checkStatus("expanded");
          await button.click();
          await expect(button).toHaveAttribute("aria-expanded","false");
          await timeline.evaluate(async e=>{await Promise.all(e.getAnimations({subtree:true}).filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>undefined)));});
        }
        await timeline.getByRole("button",{name:"Close",exact:true}).click();
        await expect(timeline).toBeHidden();
      });
    } finally {
      await info.attach("loading-diagnostics",{body:JSON.stringify({frames:page.frames().map(f=>{try {const u=new URL(f.url());return u.origin+u.pathname;}catch{return "unloaded";}}),networkIssues},null,2),contentType:"application/json"});
      if (info.errors.length) {
        try {
          await info.attach("failure-screen",{body:await page.screenshot({animations:"disabled",timeout:5000,mask:[page.locator("input"),frame.locator("input"),frame.locator("tr").filter({hasText:/(?:Seller|Buyer) (?:Email|Mobile)/}).locator("td:last-child")]}),contentType:"image/png"});
        } catch { console.info("Failure screenshot unavailable; preserving the original error."); }
      }
      await info.attach("layout-measurements",{body:JSON.stringify({project:info.project.name,viewport:page.viewportSize(),results},null,2),contentType:"application/json"});
      await info.attach("status-badge-measurements", { body: JSON.stringify({ classification: "Informational per user request; not a test failure", viewport: page.viewportSize(), toleranceCssPixels: 1, results: badgeResults }, null, 2), contentType: "application/json" });
      console.info("[LOT Tracker layout]",JSON.stringify({project:info.project.name,sections:results.map(r=>({section:r.section,issues:r.issues,observations:r.observations??[]}))}));
    }
  });
});
