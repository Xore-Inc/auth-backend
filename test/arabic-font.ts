import { readFileSync } from 'node:fs';
import { expect, Page } from '@playwright/test';

// The theme's typefaces carry Latin only, so Arabic is set in whatever Arabic
// font the machine has, and a right-to-left picture would be that machine's.
// The test gives the page one Arabic face under the theme's own family names,
// from the pinned package beside the suite. The theme ships none of this.
const FILE = require.resolve(
  '@fontsource-variable/noto-sans-arabic/files/noto-sans-arabic-arabic-wght-normal.woff2',
);
const FAMILIES = ['Schibsted Grotesk Variable', 'Atkinson Hyperlegible Mono Variable'];
const ARABIC = 'U+0600-06FF, U+0750-077F, U+0870-08FF, U+FB50-FDFF, U+FE70-FEFF';

// Declared as @font-face rules like the theme's own, with the theme's own
// weights and style: only faces that agree in those share one family, split by
// unicode-range. Anything else would hide the theme's Latin faces.
export async function useFixedArabicFont(page: Page) {
  const src = `url(data:font/woff2;base64,${readFileSync(FILE).toString('base64')})`;
  const css = await page.evaluate(
    ({ families, src, unicodeRange }) => {
      const theme = [...document.styleSheets]
        .flatMap((sheet) => [...sheet.cssRules])
        .filter((rule): rule is CSSFontFaceRule => rule instanceof CSSFontFaceRule);
      return families.map((family) => {
        const face = theme.find((rule) => rule.style.getPropertyValue('font-family').includes(family));
        if (!face) throw new Error(`the theme declares no face named ${family}`);
        const weight = face.style.getPropertyValue('font-weight');
        const style = face.style.getPropertyValue('font-style');
        return `@font-face { font-family: '${family}'; font-style: ${style}; font-weight: ${weight}; src: ${src}; unicode-range: ${unicodeRange}; }`;
      });
    },
    { families: FAMILIES, src, unicodeRange: ARABIC },
  );
  await page.addStyleTag({ content: css.join('\n') });
  await page.evaluate(async (families) => {
    // Both of a family's scripts, so that nothing is read while a fallback
    // still stands in: Latin from the theme, U+0627 (alef) from above.
    await Promise.all(families.map((family) => document.fonts.load(`16px "${family}"`, 'A\u0627')));
    await document.fonts.ready;
  }, FAMILIES);
}

// The names of the fonts that drew text on this page and came from the machine
// rather than from a web font. Any of them makes the picture machine-bound.
export async function machineFonts(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const found = new Set<string>();
  let drawn = 0;
  const walk = async (node: typeof root) => {
    if (node.children?.some((c) => c.nodeName === '#text' && c.nodeValue.trim())) {
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId: node.nodeId });
      for (const font of fonts) {
        drawn += font.glyphCount;
        if (!font.isCustomFont) found.add(font.familyName);
      }
    }
    for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) await walk(child);
  };
  await walk(root);
  await cdp.detach();
  // Nothing drawn would mean nothing was looked at.
  expect(drawn).toBeGreaterThan(0);
  return [...found];
}
