export function inspectTextLayout() {
  const selector = 'header a, footer a, footer p, main h1, main h2, main h3, main p, main a, [role="tab"]';
  const clipped = [];
  const elements = Array.from(document.querySelectorAll(selector));
  for (const element of elements) {
    if (element.closest('[aria-hidden="true"], [role="img"], [aria-label^="Example"], [aria-label^="Illustrative"]')) continue;
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height || style.visibility === 'hidden' || style.display === 'none') continue;
    // Decorative, hidden, and screen-reader-only text is not visible page copy.
    if (box.width <= 1 && box.height <= 1) continue;
    let hidden = false;
    for (let parent = element; parent; parent = parent.parentElement) {
      if (getComputedStyle(parent).opacity === '0') { hidden = true; break; }
    }
    if (hidden) continue;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let node;
    let reason = '';
    while ((node = walker.nextNode()) && !reason) {
      if (!node.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (!rect.width || !rect.height) continue;
        if (rect.left < -1 || rect.right > document.documentElement.clientWidth + 1) {
          reason = 'Text extends past the viewport'; break;
        }
        for (let parent = element; parent && parent !== document.body; parent = parent.parentElement) {
          const parentStyle = getComputedStyle(parent);
          const bounds = parent.getBoundingClientRect();
          if (['hidden','clip'].includes(parentStyle.overflowX) && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1)) {
            reason = 'Text clipped horizontally by ' + parent.tagName.toLowerCase(); break;
          }
          if (['hidden','clip'].includes(parentStyle.overflowY) && (rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1)) {
            reason = 'Text clipped vertically by ' + parent.tagName.toLowerCase(); break;
          }
        }
        if (reason) break;
      }
    }
    if (reason) clipped.push({tag:element.tagName.toLowerCase(),text:element.textContent.trim().replace(/\s+/g,' ').slice(0,140),reason});
  }
  return {viewportWidth:document.documentElement.clientWidth,documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,clipped};
}
