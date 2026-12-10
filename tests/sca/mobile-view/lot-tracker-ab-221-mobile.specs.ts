import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

type LayoutResult = { section: string; metrics: unknown; issues: string[] };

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
    if (textIssues.length) issues.push(textIssues.length + " text nodes overflow or are clipped");
    if (overlaps) issues.push(overlaps + " text fragments overlap");
    const tables = Array.from(e.querySelectorAll("table")).filter(visible).map(t => {
      const b = t.getBoundingClientRect();
      return { left: b.left, right: b.right, scrollWidth: t.scrollWidth, clientWidth: t.clientWidth };
    });
    if (tables.some(t => t.left < r.left-1 || t.right > r.right+1 || t.scrollWidth > t.clientWidth+1)) issues.push("Table exceeds dialog or requires swiping");
    return { metrics: { left:r.left, right:r.right, viewport:d.documentElement.clientWidth, centerOffset, scrollWidth:e.scrollWidth, clientWidth:e.clientWidth, textIssues, overlaps, tables }, issues };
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

test.describe("LOT Tracker AB 221-1 and AB 260 mobile UI regressions", () => {
  test("list fits without swiping and timeline text stays in its boxes", async ({page}, info) => {
    const frame = page.frameLocator("#iframenextjs");
    const results: LayoutResult[] = [];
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
        const dialog = frame.getByRole("dialog",{name:"LOTs For Sale",exact:true});
        await expect(dialog.getByRole("cell",{name:"4ULA",exact:true}),"Precondition: lot 4ULA must be available").toBeVisible({timeout:60000});
        for (const name of ["LOT #","Award Date","Seller Name","Units"]) await expect(dialog.getByRole("columnheader",{name,exact:true})).toBeVisible();
        await expect(dialog.getByRole("button",{name:"Close",exact:true})).toBeEnabled();
        await record(dialog,"AB 221-1 LOTs For Sale",true);
      });
      // Procedure 4: Check the same LOT summary and its View Graphic control.
      await test.step("4. LOT 4ULA Transaction Summary", async () => {
        await frame.getByRole("cell",{name:"4ULA",exact:true}).click();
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
        await expect(timeline.getByText("Loading...",{exact:true})).toBeHidden({timeout:60000});
        await expect(timeline.getByRole("button",{name:/^Seller Transaction Agreement Signature/})).toBeVisible();
        await record(timeline,"AB 260 collapsed timeline",true);
        const sections = timeline.locator("button[aria-expanded]");
        const count = await sections.count();
        expect(count,"Expandable timeline sections must exist").toBeGreaterThan(0);
        for (let index=0;index<count;index++) {
          const button = sections.nth(index);
          await button.click();
          await expect(button).toHaveAttribute("aria-expanded","true");
          await record(timeline,"AB 260 expanded section "+(index+1));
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
      console.info("[LOT Tracker layout]",JSON.stringify({project:info.project.name,sections:results.map(r=>({section:r.section,issues:r.issues}))}));
    }
  });
});
