/**
 * Draws Portik's own windows in a browser with made-up data, for the website (site/img).
 *
 *   node scripts/site-shots.mjs                 all pictures, Turkish and English
 *   node scripts/site-shots.mjs dock search     only some of them
 *
 * The data is in site/demo.js, which the website also uses for the windows that can be clicked there.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

const OUT = "site/img";
process.env.TZ = "Europe/Istanbul"; // the times in the data are in the pages' own time zone
const NOW = new Date(2027, 2, 18, 14, 25).getTime(); // a Thursday

/** Segoe UI's lines are taller than most fonts': off Windows another font stands in, with the same line height. */
const FONT = process.platform === "win32" ? "" : ["Segoe UI Variable Display", "Segoe UI", "Segoe UI Variable Text"].flatMap((family) => [[300, "Light"], [400, "Regular"], [500, "Medium"], [600, "SemiBold"], [700, "Bold"]].map(([weight, name]) =>
  `@font-face { font-family: "${family}"; font-weight: ${weight}; src: local("Inter ${name}"), local("Arial"), local("Liberation Sans"); ascent-override: 107.9%; descent-override: 25.1%; line-gap-override: 0%; }`)).join("\n");

const openNotch = (page, index) => async () => {
  await page.mouse.move(page.viewportSize().width / 2, 12);
  await page.waitForTimeout(700);
  if (index !== undefined) {
    await page.locator(".panel-tab").nth(index).click({ timeout: 3000 });
    await page.waitForTimeout(500);
  }
  await page.mouse.move(page.viewportSize().width / 2, 3);
  await page.clock.runFor(35_000); // the small graphs fill
  await page.waitForTimeout(900);
};
const notch = (index) => ({ url: "index.html", label: "main", w: 860, h: 420, act: (page) => openNotch(page, index)(), trim: true });
const popup = (url, w, h, act, more = {}) => ({ url, label: url.replace(".html", ""), w, h, act, back: "#1b2126", ...more });
const type = (tr, en) => async (page, l) => { await page.keyboard.type(l(tr, en)); await page.waitForTimeout(600); };

const json = async (page) => {
  await page.locator(".dt textarea").first().fill('{"name":"Portik","version":"1.0.2","shortcuts":{"search":"Alt+Space","ask":"Alt+Shift+A"},"widgets":16}');
  await page.waitForTimeout(500);
};

const widget = (kind, w, h) => ({ url: `widget.html?kind=${kind}&id=t&w=${w}&h=${h}`, label: "widget-t", w: w + 20, h: h + 20, trim: true, act: async (page) => { await page.clock.runFor(35_000); await page.waitForTimeout(500); } });

/** The screenshot tool over a made-up page: a region with an arrow, two steps and a blurred name. */
async function markUp(page) {
  await page.waitForTimeout(300);
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2); await page.mouse.move(x1, y1); await page.mouse.up(); };
  const pick = (n) => page.locator(".shot-bar > button").nth(n).click({ timeout: 3000 });
  await drag(150, 70, 970, 510);
  await pick(4);
  await drag(628, 180, 916, 468);
  await pick(3);
  await drag(480, 330, 612, 300);
  await pick(7);
  await page.mouse.click(215, 278);
  await page.mouse.click(215, 338);
  await pick(8);
  await drag(204, 405, 446, 445);
  await page.mouse.move(560, 620);
}

const SHOTS = {
  dock: { url: "dock.html", label: "dock", w: 1720, h: 130, trim: true },
  "notch-control": notch(0), "notch-summary": notch(2), "notch-system": notch(3), "notch-music": notch(1), "notch-calendar": notch(4),
  "notch-translate": { ...notch(10), act: async (page, l) => {
    await openNotch(page, 10)();
    await page.keyboard.type(l("Toplantı saat kaçta başlıyor?", "What time does the meeting start?"));
    await page.clock.runFor(3000);
    await page.waitForTimeout(600);
  } },
  "widget-weather": widget("weather", 320, 200), "widget-clock": widget("clock", 230, 120), "widget-todo": widget("todo", 230, 200), "widget-system": widget("system", 450, 270), "widget-music": widget("music", 380, 236),
  shot: { url: "shot.html", label: "shot", w: 1120, h: 640, act: markUp },
  search: popup("search.html", 640, 420, type("ar", "co")),
  clipboard: popup("clipboard.html", 440, 620),
  downloads: popup("downloads.html", 900, 600),
  calendar: popup("calendar.html", 1020, 680, undefined, { store: { "portik-calendar-window-view": "month" } }),
  assistant: popup("assistant.html", 930, 620),
  toolbox: popup("devtools.html", 930, 620, json, {}),
};

const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const site = { build: { outDir: "node_modules/.site-shots", emptyOutDir: true }, logLevel: "error" };
if (!process.env.KEEP_BUILD) await build(site); // KEEP_BUILD=1 draws again without building
const server = await preview({ ...site, preview: { port: 0, strictPort: false } });
const origin = `http://localhost:${server.httpServer.address().port}`;
const browser = await chromium.launch(process.env.PORTIK_BROWSER ? { executablePath: process.env.PORTIK_BROWSER } : { channel: process.platform === "win32" ? "msedge" : "chrome" });
const tool = await (await browser.newContext()).newPage();

/** PNG to WebP, cut to what is drawn when asked. */
const convert = (png, trim) => tool.evaluate(async ({ png, trim }) => {
  const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
  const c = new OffscreenCanvas(img.width, img.height), g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  let [x0, y0, x1, y1] = [0, 0, img.width, img.height];
  if (trim) {
    const d = g.getImageData(0, 0, img.width, img.height).data;
    [x0, y0, x1, y1] = [img.width, img.height, 0, 0];
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (d[(y * img.width + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
    if (x1 <= x0) [x0, y0, x1, y1] = [0, 0, img.width, img.height];
  }
  const o = new OffscreenCanvas(x1 - x0, y1 - y0);
  o.getContext("2d").drawImage(c, -x0, -y0);
  const bytes = new Uint8Array(await (await o.convertToBlob({ type: "image/webp", quality: 0.9 })).arrayBuffer());
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return { data: btoa(s), size: [o.width, o.height] };
}, { png: png.toString("base64"), trim });

let failed = 0;
async function shoot(name, language) {
  const shot = SHOTS[name];
  const l = (tr, en) => (language === "tr" ? tr : en);
  const context = await browser.newContext({
    viewport: { width: shot.w, height: shot.h }, deviceScaleFactor: 2, locale: l("tr-TR", "en-GB"), timezoneId: "Europe/Istanbul",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.stack)));
  if (process.env.ASKED) page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 400)));
  await page.clock.install({ time: NOW });
  await page.addInitScript((shot) => { window.__shot = shot; }, { lang: language, now: NOW, label: shot.label, store: shot.store ?? {} });
  await page.addInitScript({ path: "site/demo.js" });
  await page.goto(`${origin}/${shot.url}`);
  await page.addStyleTag({ content: FONT + "[data-tooltip]::after { display: none !important; } .lyr-cur { opacity: 1 !important; transform: none !important; }" + (shot.back ? `html { background: ${shot.back} !important; }` : "") });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__emit("splash-done"));
  await page.waitForTimeout(1700);
  await shot.act?.(page, l);
  await page.evaluate(() => window.__emit("audio-visualization", { frequencies: [0.45, 0.85, 0.6, 1, 0.5] }));
  await page.waitForTimeout(250);
  const asked = await page.evaluate(() => Object.keys(window.__asked));
  if (process.env.ASKED) console.log(`${name}: no answer for ${asked.join(" ")}`);
  if (errors.length) { failed++; console.error(`${name}-${language}\n  ${errors.join("\n  ")}`); }
  const { data, size } = await convert(await page.screenshot({ omitBackground: true }), shot.trim);
  writeFileSync(`${OUT}/${name}-${language}.webp`, Buffer.from(data, "base64"));
  console.log(`${name}-${language} ${size.join("x")} ${Math.round((data.length * 0.75) / 1024)} KB`);
  await context.close();
}
const jobs = Object.keys(SHOTS).filter((name) => !only.length || only.includes(name)).flatMap((name) => ["tr", "en"].map((language) => [name, language]));
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job; (job = jobs.shift()); ) await shoot(...job).catch((e) => { failed++; console.error(`${job.join("-")}: ${e.message}`); });
}));
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
