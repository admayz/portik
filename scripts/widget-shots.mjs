/**
 * Draws every widget in a browser with made-up data, at its smallest, default and a large size, and fails when a text is
 * cut off, leaves the card or lies under a graph. The pictures go to `widget-shots/`.
 *
 *   bun run shots            all widgets
 *   bun run shots calendar   only some of them
 */
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { chromium } from "playwright-core";
import { build } from "vite";

const OUT = "widget-shots";
const MARGIN = 10; // widgets.rs opens the window this much larger than the card, on every side
const source = readFileSync("src/Widget.tsx", "utf8");
/** `clock: [230, 120], …` out of the table named here in Widget.tsx, so a new widget is tested without touching this file. */
const table = (name) => {
  const body = source.split(`const ${name}:`)[1].split("{").slice(1).join("{").split("};")[0];
  return Object.fromEntries([...body.matchAll(/(\w+): \[([\d, ]+)\]/g)].map((m) => [m[1], m[2].split(",").map(Number)]));
};
const base = table("BASE"), limits = table("LIMITS");
const LARGE = { weather: [350, 340], system: [560, 480], music: [520, 480] };
/** Just tall enough for the next tier of the widgets that show more as they grow: the tightest each tier gets. */
const TIGHT = { weather: [[limits.weather[0], 170], [limits.weather[0], 300]], system: [[limits.system[0], 190], [limits.system[0], 310]], music: [[limits.music[0], 225], [limits.music[0], 330]] };
const only = process.argv.slice(2);
const kinds = Object.keys(base).filter((k) => !only.length || only.includes(k));

const NOW = new Date(2026, 7, 26, 21, 47).getTime(); // August 2026 needs six rows in the calendar

const ANSWERS = {
  load_settings: {},
  widget_visible: true,
  markets_get: {
    config: { items: [["gold:gram", "Gram altın"], ["fx:USD", "USD / TRY"], ["fx:EUR", "EUR / TRY"], ["coin:bitcoin", "Bitcoin"], ["coin:ethereum", "Ethereum"]].map(([id, name]) => ({ id, name })), alerts: [{ id: "gold:gram", name: "Gram altın", above: true, price: 5000 }] },
    quotes: [{ id: "gold:gram", price: 4812.35, currency: "TRY", change: null }, { id: "fx:USD", price: 42.91, currency: "TRY", change: null }, { id: "fx:EUR", price: 50.37, currency: "TRY", change: null }, { id: "coin:bitcoin", price: 118540, currency: "USD", change: -2.4 }, { id: "coin:ethereum", price: 4210.5, currency: "USD", change: 11.8 }],
  },
  get_system_metrics: { cpu: 100, ram: 88, gpu: 100, disk_free_gb: 1284, net_up: 12.4 * 1048576, net_down: 118.6 * 1048576, ram_total_gb: 64 },
  get_nvidia_stats: { temp_c: 71, vram_used_mb: 11264, vram_total_mb: 16384 },
  get_cpu_info: { ghz: 4.85, temp_c: 78 },
  get_fps: { fps: 144, frame_ms: 6.9, name: "Cyberpunk2077", error: null },
  get_media_info: { title: "Bir şarkının oldukça uzun olan adı", artist: "Sanatçı", is_playing: true, has_media: true, position_ms: 93000, duration_ms: 247000, position_updated_at: NOW, seek_enabled: true },
  usage_services: [{ id: "claude-code", tokens: 0, requests: 0 }, { id: "openrouter", tokens: 184000, requests: 37 }, { id: "gemini", tokens: 92000, requests: 12 }, { id: "deepl", tokens: 0, requests: 0 }],
  "usage_account:openrouter": { reports: true, balance: [], spent_today: 0.42, spent_month: 12.8, meters: [{ kind: "budget", model: null, used: 25.5, limit: 100, resets_at_ms: null }], error: null },
  "usage_account:gemini": { reports: false, balance: [], spent_today: null, spent_month: null, meters: [], error: null },
  "usage_account:deepl": { reports: true, balance: [], spent_today: null, spent_month: null, meters: [{ kind: "characters", model: null, used: 180118, limit: 500000, resets_at_ms: NOW + 9000 * 60000 }], error: null },
  claude_usage: { last_5h: { input: 1200000, output: 340000, cache_read: 0, messages: 40 }, last_24h: { input: 8200000, output: 940000, cache_read: 0, messages: 240 }, per_hour_5h: 300000 },
  claude_limits: { five_hour: { used_pct: 62, resets_at_ms: NOW + 134 * 60000 }, seven_day: { used_pct: 78, resets_at_ms: NOW + 5000 * 60000 }, seven_day_opus: null, seven_day_sonnet: null, plan: "Max", error: null },
  top_processes: ["Cyberpunk2077", "Google Chrome", "Discord", "Code", "Spotify"].map((name, i) => ({ name, cpu: 48 - i * 9, mem_mb: 9200 / (i + 1), path: null })),
  docker_containers: ["postgres", "redis", "portik-share-worker-preview"].map((name, i) => ({ name, image: name, status: "Up 3 hours", running: i < 2 })),
  get_volume_state: { volume: 0.62, is_muted: false },
  get_audio_devices: ["Kulaklık (Arctis Nova 7)", "Hoparlör (Realtek(R) Audio)", "LG ULTRAGEAR (NVIDIA High Definition Audio)"].map((name, i) => ({ id: String(i), name, is_default: i === 0 })),
  monitor_game: { name: "Cyberpunk 2077", start: NOW - 95 * 60000, end: NOW, secs: 5700, fps_sum: 5700 * 138, stutters: 12, worst: 41, cpu_temp: 86, gpu_temp: 77, held: ["güç"], live: false },
};
const hours = Array.from({ length: 48 }, (_, i) => i);
const WEATHER = {
  current: { temperature_2m: -12, weather_code: 85, is_day: 1 },
  hourly: {
    time: hours.map((i) => `2026-08-${26 + Math.floor(i / 24)}T${String(i % 24).padStart(2, "0")}:00`),
    temperature_2m: hours.map((i) => -14 + (i % 9)), precipitation_probability: hours.map(() => 100), weather_code: hours.map(() => 85), is_day: hours.map(() => 1),
  },
  daily: { time: [26, 27, 28, 29, 30].map((d) => `2026-08-${d}`), weather_code: [85, 3, 61, 0, 95], temperature_2m_max: [-2, 11, 9, 14, 12], temperature_2m_min: [-14, -3, 1, 4, 2], precipitation_probability_max: [100, 0, 80, 0, 90] },
};

/** Runs before the page's own scripts: a Tauri that answers with the data above. */
function fakeTauri({ answers, language }) {
  localStorage.setItem("portik-language", language);
  localStorage.setItem("portik-widget-note-t", "Marketten süt al\nCuma: fatura");
  localStorage.setItem("portik-widget-todo-t", JSON.stringify([{ t: "Raporu gönder", done: true }, { t: "Toplantı notlarını temize çek ve ekibe yolla", done: false }, { t: "Yedek al", done: false }]));
  localStorage.setItem("portik-weather-lat", "41"); localStorage.setItem("portik-weather-lon", "29"); localStorage.setItem("portik-weather-city", "Afyonkarahisar");
  let n = 0;
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "widget-t" }, currentWebview: { label: "widget-t", windowLabel: "widget-t" } },
    transformCallback: (f) => { const id = ++n; window[`_${id}`] = f; return id; },
    unregisterCallback() {},
    convertFileSrc: (p) => p,
    invoke: async (cmd, args) => {
      if (cmd === "plugin:event|listen") {
        if (args.event === "agent-activity") setTimeout(() => window[`_${args.handler}`]({ event: args.event, id: 1, payload: { state: "tool", tool: "Edit", target: "src/components/SystemPanel.tsx", name: "Claude Code", project: "portik" } }), 50);
        return ++n;
      }
      return structuredClone(answers[`${cmd}:${args?.provider}`] ?? answers[cmd] ?? null);
    },
  };
}

/** Segoe UI's lines are taller than most fonts': off Windows another font stands in, with the same line height. */
const FONT = process.platform === "win32" ? "" : [[300, "Light"], [400, "Regular"], [600, "SemiBold"], [700, "Bold"]].map(([weight, name]) =>
  `@font-face { font-family: "Segoe UI Variable Display"; font-weight: ${weight}; src: local("Inter ${name}"), local("Arial"), local("Liberation Sans"); ascent-override: 107.9%; descent-override: 25.1%; line-gap-override: 0%; }`).join("\n");

/** In the page: every visible text that is cut off, outside the card, or under a graph. */
function findFaults() {
  const faults = new Set();
  const card = document.querySelector(".w-card").getBoundingClientRect();
  const walker = document.createTreeWalker(document.querySelector(".w-zoom"), NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode()); ) {
    const text = node.nodeValue.trim();
    if (!text) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (!r.width || getComputedStyle(node.parentElement).opacity === "0") continue;
    // The line box is taller than the letters: forgive a fifth of it above and below.
    const slack = range.getClientRects()[0].height / 5;
    let scrolls = false;
    for (let el = node.parentElement; el && !el.classList.contains("w-card"); el = el.parentElement) {
      const s = getComputedStyle(el), b = el.getBoundingClientRect();
      if (/auto|scroll/.test(s.overflowY)) { scrolls = true; break; }
      if (s.overflowX === "visible") continue;
      if ((s.textOverflow !== "ellipsis" || s.display.includes("flex")) && (r.right > b.right + 1 || r.left < b.left - 1)) faults.add(`"${text}" is cut at the side`);
      if (r.bottom > b.bottom + slack || r.top < b.top - slack) faults.add(`"${text}" is cut above or below`);
      if (s.textOverflow === "ellipsis") break;
    }
    if (scrolls) continue;
    const own = getComputedStyle(node.parentElement);
    const ellipsis = own.textOverflow === "ellipsis" && !own.display.includes("flex");
    if ((!ellipsis && r.right > card.right - 8) || r.left < card.left + 8 || r.bottom > card.bottom - 4 || r.top < card.top + 4) faults.add(`"${text}" leaves the card`);
    const graph = node.parentElement.closest(".w-sc")?.querySelector(".w-scspark")?.getBoundingClientRect();
    if (graph && r.bottom - slack > graph.top + 1 && r.right > graph.left) faults.add(`"${text}" lies under its graph`);
  }
  // Controls and pictures keep to the card's own padding.
  const room = document.querySelector(".w-zoom").getBoundingClientRect();
  for (const el of document.querySelectorAll(".w-zoom :is(button, input, textarea, img, svg, .mc-art, .w-cgrid span)")) {
    const r = el.getBoundingClientRect();
    if (!r.width || el.closest(".w-tlist, .w-outs, .sg-list, .w-lyrics, .w-scspark")) continue;
    if (r.right > room.right + 2 || r.left < room.left - 2 || r.bottom > room.bottom + 2 || r.top < room.top - 2) faults.add(`<${el.tagName.toLowerCase()} class="${el.getAttribute("class") ?? ""}"> leaves the card's room`);
  }
  return [...faults];
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
// The built pages, as the app ships them. The browser gets the files from here and not from a local server: on GitHub's
// Windows machines such a server now and then refused a connection, and the page stayed empty.
const SITE = "node_modules/.widget-shots";
await build({ build: { outDir: SITE, emptyOutDir: true }, logLevel: "error" });
const origin = "http://localhost";
const browser = await chromium.launch(process.env.PORTIK_BROWSER ? { executablePath: process.env.PORTIK_BROWSER } : { channel: process.platform === "win32" ? "msedge" : "chrome" });

const jobs = kinds.flatMap((kind) => ["tr", "en"].flatMap((language) => [["small", limits[kind]], ["default", base[kind]], ["large", LARGE[kind] ?? base[kind].map((v) => Math.round(v * 1.3))], ...(TIGHT[kind] ?? []).map((size, i) => [`tight${i + 1}`, size])]
  .map(([name, [w, h]]) => ({ kind, language, name, w, h }))));
let failed = 0;
async function worker() {
  for (let job; (job = jobs.shift()); ) {
    const { kind, language, name, w, h } = job;
    const context = await browser.newContext({ viewport: { width: w + MARGIN * 2, height: h + MARGIN * 2 }, deviceScaleFactor: 2, locale: language });
    const page = await context.newPage();
    const errors = [], unloaded = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("requestfailed", (r) => unloaded.push(`${r.url()} ${r.failure()?.errorText}`));
    await page.clock.setFixedTime(NOW);
    await page.addInitScript(fakeTauri, { answers: ANSWERS, language });
    await page.route((url) => url.origin !== origin, (route) => {
      const url = route.request().url();
      const json = url.includes("open-meteo") ? WEATHER : url.includes("coingecko") ? { bitcoin: { usd: 118250, usd_24h_change: -12.4 }, ethereum: { usd: 4310, usd_24h_change: 2.1 } } : url.includes("er-api") ? { rates: { TRY: 44.1, EUR: 0.86 } } : null;
      return json ? route.fulfill({ json, headers: { "access-control-allow-origin": "*" } }) : route.abort();
    });
    await page.route((url) => url.origin === origin, (route) => {
      const path = SITE + decodeURIComponent(new URL(route.request().url()).pathname);
      return existsSync(path) ? route.fulfill({ path }) : route.abort("filenotfound");
    });
    await page.goto(`${origin}/widget.html?kind=${kind}&id=t&w=${w}&h=${h}`);
    await page.addStyleTag({ content: FONT + "html { background: #31405e !important; } * { transition: none !important; animation: none !important; }" });
    await page.waitForSelector(".w-card").catch((e) => {
      throw new Error(`${kind} ${name} (${language}) did not open\n  ${[...errors, ...unloaded].join("\n  ")}`, { cause: e });
    });
    await page.waitForTimeout(kind === "system" ? 6500 : 700); // the graphs need a second reading
    const faults = [...(await page.evaluate(findFaults)), ...errors];
    await page.screenshot({ path: `${OUT}/${kind}-${name}-${language}.png` });
    if (faults.length) {
      failed++;
      console.error(`${kind} ${name} (${w}x${h}, ${language})\n  ${faults.join("\n  ")}`);
    }
    await context.close();
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
await browser.close();
console.log(failed ? `${failed} widget pictures have a fault` : `widgets ok (${kinds.length} widgets)`);
process.exit(failed ? 1 : 0);
