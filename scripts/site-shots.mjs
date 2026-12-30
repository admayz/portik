/**
 * Draws Portik's own windows in a browser with made-up data, for the website (site/img) and the READMEs (docs/screenshots
 * for what only they show).
 *
 *   node scripts/site-shots.mjs                 all pictures, Turkish and English
 *   node scripts/site-shots.mjs dock search     only some of them
 *
 * The data is in site/demo.js, which the website also uses for the windows that can be clicked there.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

const OUT = "site/img", VERSION = JSON.parse(readFileSync("package.json", "utf8")).version;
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
/** A window: by day and, as `<name>-dark`, by night. */
const popup = (url, w, h, act, more = {}) => ({ url, label: url.replace(".html", ""), w, h, act, night: true, ...more });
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

/** The phone's page (src-tauri/src/phone.html), with the answers phone_server.rs would give it. */
async function phonePage(page, l, language, dark) {
  const ask = (cmd, args) => page.evaluate(([cmd, args]) => window.__TAURI_INTERNALS__.invoke(cmd, args), [cmd, args]);
  const song = await ask("get_media_info"), pinned = (await ask("load_pinned_apps")).slice(0, 8);
  const pictures = { art: song.artwork[0], ...Object.fromEntries(pinned.map((a, i) => [`app/${i}`, a.icon])) };
  const state = {
    sent: [], kept: true, phone: "1",
    now: {
      title: song.title, artist: song.artist, playing: true, art: "a", volume: 60, brightness: 80, cpu: 23, gpu: 18, ram: 54, apps: pinned.map((a, i) => ({ name: a.name, icon: `i${i}` })), calls: {},
      desk: { hour12: false, focus: false, weather: { text: l("17° İzmir", "17° Lisbon"), sky: "cloud" }, events: [{ title: l("Diş hekimi", "Dentist"), start: NOW + 65 * 60_000, end: NOW + 125 * 60_000, allDay: false }] },
    },
  };
  const words = JSON.parse(readFileSync(`src/locales/${language}.json`, "utf8")), font = (f) => readFileSync(`src/fonts/${f}.woff2`).toString("base64");
  const texts = Object.fromEntries(Object.entries(words).filter(([k]) => /^(phone\.page|agent)\./.test(k)).map(([k, v]) => [k.replace("phone.page.", "").replace("agent.", "agent_"), v]));
  const html = Object.entries({ lang: language, dir: "ltr", nonce: "", latin: font("latin"), latinExt: font("latin-ext"), texts: JSON.stringify(texts) }).reduce((all, [k, v]) => all.replaceAll(`{{${k}}}`, v), readFileSync("src-tauri/src/phone.html", "utf8"));
  await page.route("http://phone.test/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    if (path === "/state") return route.fulfill({ json: state });
    const picture = pictures[path.replace("/picture/", "")];
    return picture ? route.fulfill({ body: picture }) : route.fulfill({ status: 404 });
  });
  await page.addInitScript(() => { try { localStorage.setItem("portik", "sample"); } catch { /* not that page */ } });
  await page.emulateMedia({ colorScheme: dark ? "dark" : "light" });
  await page.goto("http://phone.test/");
  await page.waitForTimeout(1500);
}

/** A picture only the READMEs show. */
const readme = (shot) => ({ ...shot, out: "docs/screenshots" });
const click = (selector, tr, en) => async (page, l) => {
  await page.locator(selector, { hasText: l(tr, en) }).first().click({ timeout: 3000 });
  await page.waitForTimeout(700);
};
const fill = (texts) => async (page, l) => {
  for (const [i, text] of texts(l).entries()) await page.locator("main input, main textarea").nth(i).fill(text);
  await page.waitForTimeout(500);
};
const tool = (id, act) => readme(popup("devtools.html", 930, 620, act, { store: { "portik-tool": id } }));
/** What a click on a part of the dock opens; the dock itself is left out. */
const dockPart = (selector, only, button = "left") => readme({ url: "dock.html", label: "dock", w: 1720, h: 720, trim: true, only, act: async (page) => {
  await page.locator(selector).click({ button, timeout: 3000 });
  await page.waitForTimeout(900);
} });

const SHOTS = {
  phone: { url: "dock.html", label: "dock", w: 844, h: 390, act: phonePage, night: true },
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

  "notch-closed": readme({ url: "index.html", label: "main", w: 860, h: 120, trim: true }),
  "notch-apps": readme(notch(7)),
  "notch-ask": readme({ ...notch(9), act: async (page, l) => {
    await openNotch(page, 9)();
    await page.evaluate((text) => {
      const real = window.__TAURI_INTERNALS__.invoke;
      window.__TAURI_INTERNALS__.invoke = (cmd, ...rest) => (cmd === "ask" ? Promise.resolve({ text, session: "" }) : real(cmd, ...rest));
    }, l("Bitiş tarihinden başlangıç tarihini çıkar: =B1-A1. Yalnız iş günleri için =TAMİŞGÜNÜ(A1;B1) yaz.", "Take the start date from the end date: =B1-A1. For working days only, use =NETWORKDAYS(A1,B1)."));
    await page.keyboard.type(l("Excel'de iki tarih arasında kaç gün var?", "How many days are between two dates in Excel?"));
    await page.keyboard.press("Enter");
    await page.clock.runFor(3000);
    await page.waitForTimeout(600);
  } }),
  "dock-menu": dockPart(".dock-reorder-group > div:nth-child(2)", ".context-menu", "right"), "dock-tools": dockPart(".ds-stack", ".ds-pop"), "dock-hidden": dockPart(".ds-tray", ".ds-pop"),
  settings: readme(popup("settings.html", 960, 680)),
  guide: readme(popup("settings.html", 960, 680, click("button", "Rehber", "Guide"))),
  converter: readme(popup("converter.html", 760, 560)),
  usage: readme(popup("claude-usage.html", 900, 640)),
  graphs: readme(popup("assistant.html", 930, 620, click("button", "Grafik", "Graph"))),
  "tool-diff": tool("diff", fill((l) => ["port: 3000\nhost: localhost\ncache: 60", `port: 8080\nhost: localhost\ncache: 60\n${l("günlük: açık", "log: on")}`])),
  "tool-regex": tool("regex", fill((l) => ["(\\d{2})\\.(\\d{2})\\.(\\d{4})", "g", l("Teslim 19.03.2027, toplantı 22.03.2027.", "Delivery 19.03.2027, meeting 22.03.2027.")])),
  "tool-ports": tool("ports"),
  "widget-calendar": readme(widget("calendar", 320, 300)), "widget-usage": readme(widget("claude", 320, 240)),
};

const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const site = { build: { outDir: "node_modules/.site-shots", emptyOutDir: true }, logLevel: "error" };
if (!process.env.KEEP_BUILD) await build(site); // KEEP_BUILD=1 draws again without building
const server = await preview({ ...site, preview: { port: 0, strictPort: false } });
const origin = `http://localhost:${server.httpServer.address().port}`;
const browser = await chromium.launch(process.env.PORTIK_BROWSER ? { executablePath: process.env.PORTIK_BROWSER } : { channel: process.platform === "win32" ? "msedge" : "chrome" });
const canvas = await (await browser.newContext()).newPage();

/** PNG to WebP, cut to what is drawn when asked. */
const convert = (png, trim) => canvas.evaluate(async ({ png, trim }) => {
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
async function shoot(name, language, dark) {
  const shot = { ...SHOTS[name] };
  if (shot.night) shot.back = dark ? "#0f1120" : "#ffffff";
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
  await page.addInitScript((shot) => { window.__shot = shot; }, { lang: language, version: VERSION, now: NOW, label: shot.label, store: shot.store ?? {}, dark: dark || !shot.night ? "1" : "0" });
  await page.addInitScript({ path: "site/demo.js" });
  await page.goto(`${origin}/${shot.url}`);
  await page.addStyleTag({ content: FONT + "[data-tooltip]::after { display: none !important; } .lyr-cur { opacity: 1 !important; transform: none !important; }" + (shot.back ? `html { background: ${shot.back} !important; }` : "") });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__emit("splash-done"));
  await page.waitForTimeout(1700);
  await shot.act?.(page, l, language, dark);
  await page.evaluate(() => window.__emit?.("audio-visualization", { frequencies: [0.45, 0.85, 0.6, 1, 0.5] }));
  await page.waitForTimeout(250);
  const asked = await page.evaluate(() => Object.keys(window.__asked ?? {}));
  if (process.env.ASKED) console.log(`${name}: no answer for ${asked.join(" ")}`);
  if (errors.length) { failed++; console.error(`${name}-${language}\n  ${errors.join("\n  ")}`); }
  const { data, size } = await convert(await (shot.only ? page.locator(shot.only) : page).screenshot({ omitBackground: true }), shot.trim);
  const file = `${name}${dark ? "-dark" : ""}-${language}`;
  writeFileSync(`${shot.out ?? OUT}/${file}.webp`, Buffer.from(data, "base64"));
  console.log(`${file} ${size.join("x")} ${Math.round((data.length * 0.75) / 1024)} KB`);
  await context.close();
}
const jobs = Object.keys(SHOTS).filter((name) => !only.length || only.includes(name)).flatMap((name) => ["tr", "en"].flatMap((language) => (SHOTS[name].night ? [false, true] : [false]).map((dark) => [name, language, dark])));
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job; (job = jobs.shift()); ) await shoot(...job).catch((e) => { failed++; console.error(`${job.join("-")}: ${e.message}`); });
}));
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
