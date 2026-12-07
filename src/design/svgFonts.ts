/** @font-face rules (fonts inlined as data: URIs) for the families a live-text SVG uses, so it looks the same on a computer that does not have them.
 *  Works from the font files the app already bundles (read through the page's own style sheets). Families not bundled (system or "your fonts")
 *  cannot be embedded here: they are returned in `missing` and must be installed where the SVG is opened. */
export async function embedFontCss(families: string[]): Promise<{ css: string; missing: string[] }> {
  const want = new Set(families), found = new Set<string>(), rules: { family: string; text: string; src: string }[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let list: CSSRuleList; try { list = sheet.cssRules; } catch { continue; }
    for (const r of Array.from(list)) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const family = r.style.getPropertyValue('font-family').replace(/^["']|["']$/g, '').trim(); if (!want.has(family)) continue;
      const m = /url\(["']?([^"')]+)["']?\)/.exec(r.style.getPropertyValue('src')); if (!m) continue;
      rules.push({ family, text: r.cssText, src: m[1] }); found.add(family);
    }
  }
  const cache = new Map<string, string>(); let css = '';
  for (const r of rules) {
    if (!cache.has(r.src)) {
      const res = await fetch(r.src); const buf = new Uint8Array(await res.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      cache.set(r.src, `data:font/woff2;base64,${btoa(bin)}`);
    }
    css += r.text.replace(/url\(["']?[^"')]+["']?\)/, `url(${cache.get(r.src)})`) + '\n';
  }
  return { css, missing: [...want].filter(f => !found.has(f)) };
}
