// Renders the app icons (public/icons/*.png) from public/icons/icon.svg.
// Run from apps/client after changing the SVG: `node scripts/icons.mjs`.
// Needs Playwright with Chromium (not a project dependency: `npx playwright install chromium`).
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

// require() also finds a globally installed Playwright, unlike import.
const { chromium } = createRequire(import.meta.url)("playwright");

const dir = new URL("../public/icons/", import.meta.url);
const svg = await readFile(new URL("icon.svg", dir), "utf8");
const sizes = { "icon-192.png": 192, "icon-512.png": 512, "apple-touch-icon.png": 180 };

const browser = await chromium.launch();
for (const [file, size] of Object.entries(sizes)) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  await page.screenshot({ path: new URL(file, dir).pathname, omitBackground: false });
  await page.close();
}
await browser.close();
