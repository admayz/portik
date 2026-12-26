/**
 * Draws Portik's own windows in a browser with made-up data, for the website (site/img).
 *
 *   node scripts/site-shots.mjs                 all pictures, Turkish and English
 *   node scripts/site-shots.mjs dock search     only some of them
 *
 * Nothing here comes from a real computer: names, files, songs and numbers are written below.
 * The app icons are drawn below too, so no other program's logo is on the site.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

process.env.TZ = "Europe/Istanbul"; // the times below are in the pages' own time zone
const OUT = "site/img";
const NOW = new Date(2027, 2, 18, 14, 25).getTime(); // a Thursday
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, MB = 1048576, GB = 1024 * MB;
const at = (day, h, m = 0) => new Date(2027, 2, 18 + day, h, m).getTime();
const svg = (body, box = 48) => "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}" viewBox="0 0 48 48">${body}</svg>`).toString("base64");
const tile = (color, body) => svg(`<rect x="3" y="3" width="42" height="42" rx="11" fill="${color}"/>${body}`);

const ICONS = {
  files: svg(`<path d="M5 13a4 4 0 0 1 4-4h9l5 5h16a4 4 0 0 1 4 4v3H5z" fill="#d99a1c"/><rect x="5" y="17" width="38" height="23" rx="4" fill="#ffc94d"/>`),
  browser: svg(`<circle cx="24" cy="24" r="20" fill="#2f7de1"/><path d="M4 24h40M24 4c-13 12-13 28 0 40M24 4c13 12 13 28 0 40" fill="none" stroke="#fff" stroke-width="2.6"/>`),
  mail: tile("#e9eef5", `<rect x="10" y="15" width="28" height="19" rx="3" fill="#3b6fd8"/><path d="m11 17 13 10 13-10" fill="none" stroke="#fff" stroke-width="2.6"/>`),
  music: tile("#e4573d", `<path d="M20 32V16l13-3v16" fill="none" stroke="#fff" stroke-width="3"/><circle cx="17" cy="32" r="4" fill="#fff"/><circle cx="30" cy="29" r="4" fill="#fff"/>`),
  code: tile("#20242b", `<path d="m19 17-7 7 7 7M29 17l7 7-7 7" fill="none" stroke="#7fd1ff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`),
  notes: tile("#f6f3ea", `<path d="M13 16h22M13 23h22M13 30h14" stroke="#8a7f63" stroke-width="2.8" stroke-linecap="round"/><rect x="3" y="3" width="42" height="7" rx="3.5" fill="#f2b632"/>`),
  photos: tile("#dff0ea", `<circle cx="33" cy="17" r="4.5" fill="#f2b632"/><path d="m8 36 11-15 8 10 5-6 8 11z" fill="#2c8a72"/>`),
  chat: tile("#38a169", `<path d="M12 15h24v15H24l-7 6v-6h-5z" fill="#fff"/>`),
};
const COVER = svg(`<rect width="48" height="48" fill="#e8dccb"/><circle cx="24" cy="21" r="11" fill="#d8472b"/><path d="M0 30q12-7 24 0t24 0v18H0z" fill="#234a63"/><path d="M0 37q12-6 24 0t24 0v11H0z" fill="#15313f"/>`, 480);
const picture = (body) => svg(body, 480);

/** Everything the windows ask Portik for, in one language. */
function answers(l) {
  const app = (id, tr, en, windows = 0) => ({ name: l(tr, en), path: `C:\\Apps\\${id}.exe`, executable: `${id}.exe`, icon: ICONS[id], is_running: windows > 0, is_pinned: true, hwnd: windows ? 100 : undefined, all_hwnds: Array.from({ length: windows }, (_, i) => [100 + i, l(tr, en)]) });
  const apps = [app("files", "Dosyalar", "Files", 1), app("browser", "Tarayıcı", "Browser", 2), app("mail", "Posta", "Mail"), app("music", "Müzik", "Music", 1), app("notes", "Notlar", "Notes"), app("photos", "Fotoğraflar", "Photos"), app("code", "Kod düzenleyici", "Code editor", 1), app("chat", "Sohbet", "Chat")];
  const media = { title: l("Kıyıdan Uzakta", "Far From Shore"), artist: l("Deniz Hattı", "Sea Line"), album: "", is_playing: true, has_media: true, artwork: [COVER], position_ms: 84000, duration_ms: 226000, position_updated_at: NOW, seek_enabled: true, app_id: "music.exe" };
  const clip = (id, kind, mins, from, text, more = {}) => ({ id, kind, time: NOW - mins * MIN, app: from, pinned: false, folder: "", text, ocr: "", width: 0, height: 0, ...more });
  const event = (uid, calendar, color, title, start, end, more = {}) => ({ uid, calendar, color, title, location: null, allDay: false, start, end, ...more });
  const work = l("İş", "Work"), home = l("Ev", "Home");
  const secs = [["browser", 9800], ["code", 8900], ["mail", 3100], ["music", 2300], ["notes", 1900], ["chat", 1500], ["files", 800]];
  const usage = Object.fromEntries(Array.from({ length: 14 }, (_, back) => {
    const d = new Date(NOW - back * DAY);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const share = [0.8, 1.1, 0.95, 1.2, 0.35, 0.3, 1.05][back % 7];
    return [key, Object.fromEntries(secs.map(([id, s], i) => [`${id}.exe`, { name: apps.find((a) => a.executable === `${id}.exe`).name, path: `C:\\Apps\\${id}.exe`, secs: Math.round(s * share * (1 + ((back * 7 + i * 5) % 9) / 20)) }]))];
  }));
  const wave = (i, a, b, c = 7) => a + b * (0.5 + 0.5 * Math.sin(i / c)) + ((i * 37) % 11) / 3;
  const file = (gid, status, name, total, done, speed = 0, more = {}) => ({ gid, status, totalLength: String(Math.round(total)), completedLength: String(Math.round(done)), downloadSpeed: String(Math.round(speed)), files: [{ path: `C:/Downloads/${name}`, uris: [{ uri: `https://example.com/${name}` }] }], ...more });
  return {
    __apps: apps,
    load_settings: {}, get_custom_icons: {}, get_installed_apps: apps, load_pinned_apps: apps, get_active_windows: apps.filter((a) => a.is_running),
    taskbar_pin_list: [], get_attention_windows: [], get_app_media_sessions: [{ app_id: "music.exe", title: media.title, artist: media.artist, is_playing: true }],
    get_virtual_desktops: { count: 3, current: 0 }, get_dock_mode_for_window: "fixed", get_notch_mode_for_window: "fixed",
    get_media_info: media, get_volume_state: { volume: 0.6, is_muted: false }, get_brightness: 70, has_battery: true, get_battery_saver_state: false,
    get_wifi_status: { enabled: true, connected: true }, get_lan_status: { present: false, connected: false, name: "" }, get_bluetooth_state: true, get_autostart: true, check_internet: 12, get_ping_ms: 12,
    get_system_metrics: { cpu: 23, ram: 47, gpu: 18, disk_free_gb: 412, net_up: 0.6 * MB, net_down: 8.4 * MB, ram_total_gb: 32 },
    get_nvidia_stats: { temp_c: 46, vram_used_mb: 2300, vram_total_mb: 8192 }, get_cpu_info: { ghz: 3.9, temp_c: 52 }, get_fps: { fps: null, frame_ms: null, name: null, error: null },
    timer_list: [], get_clipboard_history: [l("Toplantı saat 15:00'te", "Meeting at 3 pm"), "https://example.com/rapor", "#E4573D"],
    get_audio_devices: [l("Kulaklık", "Headphones"), l("Hoparlör", "Speakers")].map((name, i) => ({ id: String(i), name, is_default: !i })),
    get_audio_sessions: [], get_update_state: { available: false }, system_uses_24h: true, agent_sound_data: null, get_app_icon: null, pointer_over_notch: false, usage_history: usage, input_history: {},
    clip_current: "", share_base: null,
    clip_list: {
      total: 148, paused: false, keep_days: 30, folders: [l("Proje", "Project")],
      items: [
        clip(1, "text", 0, l("Notlar", "Notes"), l("Toplantı perşembe 15:00'e alındı. Sunumun son hâlini çarşamba akşamına kadar paylaşalım.", "The meeting moved to Thursday at 3 pm. Let's share the final slides by Wednesday evening.")),
        clip(2, "image", 4, "Portik", "", { width: 1280, height: 720, ocr: l("Mart raporu · ziyaretler", "March report · visits") }),
        clip(3, "color", 12, l("Tarayıcı", "Browser"), "#E4573D", { pinned: true }),
        clip(4, "link", 26, l("Tarayıcı", "Browser"), "https://example.com/" + l("mart-raporu", "march-report")),
        clip(5, "file", 58, l("Dosyalar", "Files"), l("C:\\Belgeler\\Teklif.pdf\nC:\\Belgeler\\Bütçe.xlsx", "C:\\Documents\\Proposal.pdf\nC:\\Documents\\Budget.xlsx")),
      ],
    },
    translate_to: l("What time does the meeting start?", "¿A qué hora empieza la reunión?"),
    clip_thumb: picture(`<rect width="48" height="48" fill="#f4f1ea"/><path d="M6 40V28h6v12zM16 40V20h6v20zM26 40V24h6v16zM36 40V10h6v30z" fill="#2f5f8a"/><path d="M4 41h40" stroke="#222" stroke-width=".6"/>`),
    caldav_get_cache: {
      connected: true, syncedAt: NOW - 3 * MIN, links: [], calendars: [{ name: work, color: "#4c8dff" }, { name: home, color: "#36b37e" }],
      accounts: [{ id: "a", host: "example.com", username: "", names: [], calendars: 2, events: 12, syncedAt: NOW, error: null }],
      events: [
        event("1", work, "#4c8dff", l("Haftalık toplantı", "Weekly meeting"), at(-3, 10), at(-3, 11)), event("2", work, "#4c8dff", l("Tasarım görüşmesi", "Design review"), at(-1, 14), at(-1, 15, 30)),
        event("3", work, "#4c8dff", l("Sunum provası", "Slide rehearsal"), at(0, 16), at(0, 17)), event("4", home, "#36b37e", l("Diş hekimi", "Dentist"), at(1, 9, 30), at(1, 10, 15)),
        event("5", home, "#36b37e", l("Akşam yemeği", "Dinner"), at(0, 19, 30), at(0, 21, 30)), event("6", work, "#4c8dff", l("Müşteri araması", "Client call"), at(-2, 11, 30), at(-2, 12, 15)),
        event("7", work, "#4c8dff", l("Teslim günü", "Deadline"), at(1, 0), at(2, 0), { allDay: true }), event("8", home, "#36b37e", l("Yürüyüş", "Walk"), at(2, 10), at(2, 12)),
        event("9", work, "#4c8dff", l("Rapor yazımı", "Write report"), at(-3, 13), at(-3, 15)),
      ],
    },
    todo_list: [[l("Sunumu gönder", "Send the slides"), false, 0], [l("Fatura öde", "Pay the bill"), false, 1], [l("Bilet al", "Book tickets"), true, null]].map(([text, done, due], i) => ({ id: String(i), text, done, due: due === null ? null : at(due, 0), createdAt: NOW })),
    monitor_history: Array.from({ length: 90 }, (_, i) => ({ t: NOW - (90 - i) * 10_000, cpu: wave(i, 12, 30), ram: wave(i, 44, 8, 20), ram_mb: 15000 + i * 10, gpu: wave(i, 8, 26, 11), disk_gb: 412, down: wave(i, 1, 14, 5) * MB, up: wave(i, 0, 1) * MB, ghz: 3.4 + (i % 9) / 10, temp: wave(i, 48, 12, 12), fps: null })),
    monitor_events: [], monitor_top: { cpu: [], ram: [] }, cleanup_scan: [],
    downloads_list: [
      file("1", "active", l("yaz-tatili-videosu.mp4", "summer-trip-video.mp4"), 1.8 * GB, 1.24 * GB, 21 * MB), file("2", "active", l("belgesel-1080p.mkv", "documentary-1080p.mkv"), 2.6 * GB, 0.7 * GB, 14 * MB, { video: true }),
      file("3", "waiting", l("fotoğraf-arşivi.zip", "photo-archive.zip"), 640 * MB, 0, 0, { queued: 1 }), file("4", "paused", "linux-desktop.iso", 4.1 * GB, 2.9 * GB), file("5", "complete", l("sunum-son.pdf", "slides-final.pdf"), 12 * MB, 12 * MB),
    ],
    downloads_queue: { concurrent: 3, enabled: false, start: "", stop: "", after: "", wake: false }, downloads_settings: { split: 8, limitKb: 0 },
    downloads_prefs: { categories: true, rules: [], clipboard: false, extract: false, proxy: "" }, downloads_browser_on: false, downloads_stats: [], downloads_vt_has_key: false,
    shot_mode: "shot", list_monitor_brightness: [], get_widgets: [], recent_downloads: [], recycle_bin_count: 0, keep_awake: false, get_network_totals: [0, 0],
    docker_containers: [], top_processes: [], widget_visible: true,
  };
}
const hours = Array.from({ length: 48 }, (_, i) => i), iso = (d) => `2027-03-${d}`;
const WEATHER = {
  current: { temperature_2m: 17, weather_code: 2, is_day: 1 },
  hourly: { time: hours.map((i) => `${iso(18 + Math.floor(i / 24))}T${String(i % 24).padStart(2, "0")}:00`), temperature_2m: hours.map((i) => 11 + 7 * Math.sin(((i % 24) - 8) / 4)), precipitation_probability: hours.map(() => 5), weather_code: hours.map((i) => [0, 1, 2][i % 3]), is_day: hours.map((i) => (i % 24 > 6 && i % 24 < 19 ? 1 : 0)) },
  daily: { time: [18, 19, 20, 21, 22].map(iso), weather_code: [2, 0, 1, 61, 3], temperature_2m_max: [18, 20, 21, 16, 17], temperature_2m_min: [9, 10, 11, 10, 8], precipitation_probability_max: [5, 0, 0, 70, 20] },
};

/** Runs before the page's own scripts: a Tauri that answers with the data above. */
function fakeTauri({ answers, language, store, label }) {
  const city = language === "tr" ? "İzmir" : "Lisbon";
  const keep = { "portik-language": language, "portik-weather-lat": "38.4", "portik-weather-lon": "27.1", "portik-weather-city": city, "portik-time-format-24h": "true", "portik-tour-seen": "1", "portik-first-run": "false", "portik-widget-todo-t": JSON.stringify(answers.todo_list.map((t) => ({ t: t.text, done: t.done }))), "portik-whats-new-seen": "9.9.9", ...store };
  for (const [k, v] of Object.entries(keep)) localStorage.setItem(k, v);
  navigator.getBattery = async () => Object.assign(new EventTarget(), { level: 0.86, charging: false, chargingTime: Infinity, dischargingTime: 15000 });
  let n = 0, tick = 0;
  window.__asked = {};
  window.__heard = {};
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__emit = (event, payload) => (window.__heard[event] ?? []).forEach((h) => window[`_${h}`]?.({ event, id: 1, payload }));
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label }, currentWebview: { label, windowLabel: label } },
    transformCallback: (f) => { const id = ++n; window[`_${id}`] = f; return id; },
    unregisterCallback() {},
    convertFileSrc: (p) => p,
    invoke: async (cmd, args) => {
      if (cmd === "plugin:event|listen") { (window.__heard[args.event] ??= []).push(args.handler); return ++n; }
      if (cmd === "get_app_icon") return answers.__apps.find((a) => a.path === args.path)?.icon ?? null;
      if (cmd === "shot_frame") return window.__frame();
      if (cmd.startsWith("plugin:window|") || cmd.startsWith("plugin:webview|")) return cmd.endsWith("is_visible") ? true : cmd.endsWith("scale_factor") ? 1 : cmd.endsWith("inner_size") || cmd.endsWith("outer_size") ? { width: innerWidth, height: innerHeight } : cmd.endsWith("position") ? { x: 0, y: 0 } : null;
      if (!(cmd in answers)) window.__asked[cmd] = 1;
      if (cmd === "clip_list" && args.query) return { ...answers[cmd], items: answers[cmd].items.filter((i) => i.text.toLocaleLowerCase().includes(args.query.toLocaleLowerCase())) };
      if (cmd === "get_system_metrics") { const k = tick++; return { ...answers[cmd], cpu: 23 + Math.round(14 * Math.sin(k / 2) + ((k * 7) % 5)), gpu: 18 + Math.round(10 * Math.sin(k / 3 + 1)), ram: 47 + Math.round(3 * Math.sin(k / 5)), net_down: answers[cmd].net_down * (1 + 0.6 * Math.sin(k / 1.7)) }; }
      return structuredClone(answers[cmd] ?? null);
    },
  };
}

/** The made-up screen under the screenshot tool, as the tool gets it: width, height, then the pixels. */
function fakeScreen([title, sub, a, b, name, day]) {
  window.__frame = () => {
    const c = Object.assign(document.createElement("canvas"), { width: innerWidth * 2, height: innerHeight * 2 }), g = c.getContext("2d");
    const box = (color, x, y, w, h, r = 0) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    const text = (t, x, y, size, weight = 400, color = "#1d2329") => { g.fillStyle = color; g.font = `${weight} ${size}px Inter, "Segoe UI", sans-serif`; g.fillText(t, x, y); };
    g.scale(2, 2);
    box("#cfd8d3", 0, 0, 1120, 640);
    box("#ffffff", 110, 40, 900, 560, 12);
    text(title, 200, 150, 34, 700);
    text(sub, 200, 184, 16, 400, "#5d6670");
    text(a, 246, 284, 18, 600);
    text(b, 246, 344, 18, 600);
    box("#dbe3ea", 200, 402, 250, 46, 8);
    text(name, 216, 432, 20, 700);
    [120, 150, 138, 190, 228].forEach((h, i) => { box(i === 4 ? "#e4573d" : "#b9c6d6", 650 + i * 50, 430 - h, 34, h, 4); text(day[i], 656 + i * 50, 452, 13, 400, "#5d6670"); });
    const px = g.getImageData(0, 0, c.width, c.height).data, out = new Uint8Array(8 + px.length), head = new DataView(out.buffer);
    head.setUint32(0, c.width, true);
    head.setUint32(4, c.height, true);
    out.set(px, 8);
    return out.buffer;
  };
}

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
const notch = (index, store = {}) => ({ url: "index.html", label: "main", w: 760, h: 420, store: { "portik-auto-panels": "false", ...store }, act: (page) => openNotch(page, index)(), trim: true });
const popup = (url, w, h, act, more = {}) => ({ url, label: url.replace(".html", ""), w, h, act, back: "#1b2126", ...more });
const type = (tr, en) => async (page, l) => { await page.keyboard.type(l(tr, en)); await page.waitForTimeout(600); };

const json = async (page) => {
  await page.locator(".dt textarea").first().fill('{"name":"Portik","version":"1.0.1","shortcuts":{"search":"Alt+Space","ask":"Alt+Shift+A"},"widgets":16}');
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
  toolbox: popup("devtools.html", 930, 620, json, { store: { "portik-tool": "json" } }),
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
  await page.addInitScript(fakeTauri, { answers: answers(l), language, label: shot.label, store: shot.store ?? {} });
  await page.addInitScript(fakeScreen, l(["Mart raporu", "Haftalık ziyaretler", "Yeni sayfa yayında", "Ziyaret %20 arttı", "Hazırlayan: A. Yılmaz", ["1. hf", "2. hf", "3. hf", "4. hf", "5. hf"]], ["March report", "Visits per week", "The new page is live", "Visits are up 20%", "Prepared by A. Taylor", ["Wk 1", "Wk 2", "Wk 3", "Wk 4", "Wk 5"]]));
  await page.route((url) => url.origin !== origin && url.protocol.startsWith("http"), (route) => {
    const url = route.request().url();
    const json = url.includes("open-meteo") ? WEATHER : url.includes("er-api") ? { rates: { USD: 1, TRY: 44.1, EUR: 0.86, GBP: 0.75 } } : null;
    return json ? route.fulfill({ json, headers: { "access-control-allow-origin": "*" } }) : route.abort();
  });
  await page.goto(`${origin}/${shot.url}`);
  await page.addStyleTag({ content: FONT + "[data-tooltip]::after { display: none !important; }" + (shot.back ? `html { background: ${shot.back} !important; }` : "") });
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
