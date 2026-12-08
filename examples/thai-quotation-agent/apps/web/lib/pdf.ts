/**
 * Turns a page of this site into a PDF with headless Chromium. The browser lays out the Thai
 * text, so tone marks, vowels and line breaks come out the same as when a person prints the page.
 *
 * On Vercel the Chromium build comes from `@sparticuz/chromium`. Elsewhere set CHROME_PATH to a
 * Chrome or Chromium binary, or install Google Chrome in its usual place.
 */
import { existsSync } from "node:fs";

import type { Browser } from "puppeteer-core";

const LOCAL_CHROME = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

async function launch(): Promise<Browser> {
  const puppeteer = await import("puppeteer-core");
  if (process.env.VERCEL) {
    const chromium = (await import("@sparticuz/chromium")).default;
    return puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true });
  }
  const executablePath = process.env.CHROME_PATH ?? LOCAL_CHROME.find((path) => existsSync(path));
  if (!executablePath) throw new Error("No Chrome found to make the PDF. Set CHROME_PATH.");
  return puppeteer.launch({ executablePath, headless: true });
}

/** The page at `url` as an A4 PDF, laid out with its print styles. */
export async function pagePdf(url: URL): Promise<Uint8Array> {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.emulateMediaType("print");
    // A preview deployment sits behind Vercel Authentication; with Protection Bypass for
    // Automation turned on, its secret lets Chromium open the page there too.
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    if (bypass) await page.setExtraHTTPHeaders({ "x-vercel-protection-bypass": bypass });
    const response = await page.goto(url.href, { waitUntil: "networkidle0", timeout: 30_000 });
    if (!response?.ok()) throw new Error(`The page answered ${response?.status() ?? "nothing"}.`);
    // The document's face (Sarabun) is a web font: lay out only once it has loaded.
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await browser.close();
  }
}
