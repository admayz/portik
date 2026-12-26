/**
 * Lets Portik's own windows run in a plain web page: answers what they ask Portik for, with made-up data.
 *
 * The website puts this script in front of the windows it shows, so its notch, dock and windows are the real ones and
 * can be clicked (build.ts, site.js). scripts/site-shots.mjs draws the pictures with the same data. Nothing here comes
 * from a real computer, nothing is sent anywhere, and nothing is kept: the settings live in memory. The app icons are
 * drawn here too, so no other program's logo is on the site.
 *
 * Options come from the address or, for the pictures, from window.__shot:
 *   lang   tr or en
 *   now    the time to show, in milliseconds
 *   page   the notch opens itself on this page (its place in the row of dots)
 *   small  1 on a phone: the song's lyrics take one line
 *   mode   what the screenshot tool is opened for
 *   trap   1 on the page's own screen: turning the wheel there never scrolls the page
 */
(() => {
  const opt = { ...Object.fromEntries(new URLSearchParams(location.search)), ...window.__shot };
  const tr = opt.lang !== "en", l = (a, b) => (tr ? a : b);
  const NOW = Number(opt.now) || Date.now(), today = new Date(NOW);
  const name = location.pathname.split("/").pop().replace(".html", "") || "index";
  const MIN = 60_000, DAY = 24 * 60 * MIN, MB = 1048576, GB = 1024 * MB;
  const at = (day, h, m = 0) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + day, h, m).getTime();
  const COVERS = ["#17364f,#efb04a,#2c6c86,#0e2233", "#1f3b36,#f0b535,#7fb3a2,#d9e7df"].map((c) => {
    const [sky, sun, far, near] = c.split(",");
    return "data:image/svg+xml;base64," + btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 48 48"><rect width="48" height="48" fill="${sky}"/><circle cx="24" cy="21" r="11" fill="${sun}"/><path d="M0 30q12-7 24 0t24 0v18H0z" fill="${far}"/><path d="M0 37q12-6 24 0t24 0v11H0z" fill="${near}"/></svg>`);
  });
  // Written for this page. The real Portik finds the lyrics on LRCLIB.
  const WORDS = [
    ["The harbour lights are turning low", "Liman ışıkları bir bir sönüyor"], ["I packed the wind and let you know", "Rüzgârı topladım, sana haber verdim"],
    ["The map is blank, the tide is slow", "Harita boş, sular ağır"], ["And far from shore is where we go", "Kıyıdan uzağa gidiyoruz"],
    ["Hold the line and keep it steady", "İpi tut, sıkıca tut"], ["Every wave is morning ready", "Her dalga sabaha hazır"],
    ["If the sky forgets our names", "Gökyüzü adımızı unutsa da"], ["We will write them in the rain", "Onu yağmura yazarız"],
  ];
  const LINES = Array.from({ length: 5 }, () => WORDS).flat().map(([en, tr], i) => ({ t: 6000 + i * 5200, en, tr }));
  const SONGS = [
    { title: "Far Shore", artist: "Sea Line", artwork: [COVERS[0]], duration_ms: 226000, app_id: "music.exe" },
    { title: "Slow Morning", artist: "Paper Hills", artwork: [COVERS[1]], duration_ms: 198000, app_id: "music.exe" },
  ];

  const svg = (body, box = 48) => "data:image/svg+xml;base64," + btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}" viewBox="0 0 48 48">${body}</svg>`);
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
  const picture = (body) => svg(body, 480);

  /** Everything the windows ask Portik for, in one language. */
  function answers(l) {
    const app = (id, tr, en, windows = 0) => ({ id, name: l(tr, en), path: `C:\\Apps\\${id}.exe`, executable: `${id}.exe`, icon: ICONS[id], is_running: windows > 0, is_pinned: true, hwnd: windows ? 100 : undefined, all_hwnds: Array.from({ length: windows }, (_, i) => [100 + i, l(tr, en)]) });
    const apps = [app("files", "Dosyalar", "Files", 1), app("browser", "Tarayıcı", "Browser", 2), app("mail", "Posta", "Mail"), app("music", "Müzik", "Music", 1), app("notes", "Notlar", "Notes"), app("photos", "Fotoğraflar", "Photos"), app("code", "Kod düzenleyici", "Code editor", 1), app("chat", "Sohbet", "Chat")];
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
      load_settings: {}, get_custom_icons: {}, get_installed_apps: apps, load_pinned_apps: opt.now ? apps : apps.filter((a) => a.id !== "photos" && a.id !== "chat"), get_active_windows: apps.filter((a) => a.is_running),
      taskbar_pin_list: [], get_attention_windows: [], get_app_media_sessions: [{ app_id: "music.exe", title: SONGS[0].title, artist: SONGS[0].artist, is_playing: true }],
      get_virtual_desktops: { count: 3, current: 0 }, get_dock_mode_for_window: "fixed", get_notch_mode_for_window: "fixed",
      get_media_info: null, get_volume_state: { volume: 0.6, is_muted: false }, get_brightness: 70, has_battery: true, get_battery_saver_state: false,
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

  /** The made-up screen under the screenshot tool, as the tool gets it: width, height, then the pixels. */
  function screenshot([title, sub, a, b, name, day]) {
      const c = Object.assign(document.createElement("canvas"), { width: 1120 * 2, height: 640 * 2 }), g = c.getContext("2d");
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
  }

  const data = answers(l);
  const day = (n) => { const d = new Date(at(n, 12)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const hours = Array.from({ length: 48 }, (_, i) => i);
  const WEATHER = {
    current: { temperature_2m: 17, weather_code: 2, is_day: 1 },
    hourly: { time: hours.map((i) => `${day(Math.floor(i / 24))}T${String(i % 24).padStart(2, "0")}:00`), temperature_2m: hours.map((i) => 11 + 7 * Math.sin(((i % 24) - 8) / 4)), precipitation_probability: hours.map(() => 5), weather_code: hours.map((i) => [0, 1, 2][i % 3]), is_day: hours.map((i) => (i % 24 > 6 && i % 24 < 19 ? 1 : 0)) },
    daily: { time: [0, 1, 2, 3, 4].map(day), weather_code: [2, 0, 1, 61, 3], temperature_2m_max: [18, 20, 21, 16, 17], temperature_2m_min: [9, 10, 11, 10, 8], precipitation_probability_max: [5, 0, 0, 70, 20] },
  };
  const stamp = (ms) => `[${String(Math.floor(ms / 60000)).padStart(2, "0")}:${((ms % 60000) / 1000).toFixed(2).padStart(5, "0")}]`;

  // ── The page around the window ──
  const say = (message) => { if (parent !== window) parent.postMessage({ portik: name, ...message }, "*"); };
  const open = (page, mode) => say({ open: page, mode });
  const heard = {};
  const emit = (event, payload) => (heard[event] ?? []).forEach((h) => window[`_${h}`]?.({ event, id: 1, payload }));
  window.__emit = emit;

  // ── Settings, in memory: nothing of the visitor's browser is read or written ──
  const kept = new Map(Object.entries({
    "portik-language": tr ? "tr" : "en", "portik-weather-lat": "38.4", "portik-weather-lon": "27.1", "portik-weather-city": l("İzmir", "Lisbon"), "portik-time-format-24h": "true",
    "portik-tour-seen": "1", "portik-first-run": "false", "portik-whats-new-seen": "9.9.9", "portik-auto-panels": "false", "portik-dock-mode": "fixed", "portik-notch-mode": "fixed",
    "portik-media-layout": "compact", "portik-lyrics-tr": "true", "portik-lyrics-open": String(opt.small !== "1"), "portik-tool": "json",
    [`portik-widget-todo-${opt.id ?? "t"}`]: JSON.stringify(data.todo_list.map((t) => ({ t: t.text, done: t.done }))), ...opt.store,
  }));
  const store = { getItem: (k) => kept.get(String(k)) ?? null, setItem: (k, v) => void kept.set(String(k), String(v)), removeItem: (k) => void kept.delete(String(k)), clear: () => kept.clear(), key: (i) => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
  const keep = store.setItem;
  // A widget's look is chosen in the dock: the other windows hear of it, as they do in Portik.
  store.setItem = (k, v) => { keep(k, v); if (k === "portik-widget-style") say({ store: [k, String(v)] }); };
  Object.defineProperty(window, "localStorage", { value: store });
  Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" });
  navigator.getBattery = async () => Object.assign(new EventTarget(), { level: 0.86, charging: false, chargingTime: Infinity, dischargingTime: 15000 });
  const online = window.fetch;
  window.fetch = async (url, ...rest) => {
    const to = String(url), json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    if (to.includes("open-meteo")) return json(WEATHER);
    if (to.includes("er-api")) return json({ rates: { USD: 1, TRY: 44.1, EUR: 0.86, GBP: 0.75, JPY: 151, CHF: 0.8, RUB: 81 } });
    if (to.includes("lrclib")) return json({ syncedLyrics: LINES.map((x) => stamp(x.t) + x.en).join("\n"), plainLyrics: "" });
    if (/^https?:/.test(to) && !to.startsWith(location.origin)) throw new TypeError("This page does not go online");
    return online(url, ...rest);
  };

  // ── What Portik answers ──
  let song = 0, playing = true, from = 32_000, since = NOW, volume = { volume: 0.6, is_muted: false }, tick = 0, id = 100, wifi = true, bluetooth = true, brightness = 70;
  const time = () => (opt.now ? Number(opt.now) : Date.now());
  const media = () => ({ ...SONGS[song], album: "", has_media: true, seek_enabled: true, is_playing: playing, position_ms: from, position_updated_at: since });
  const moved = (ms) => { from = ms; since = time(); emit("media-update", media()); };
  const here = () => from + (playing ? time() - since : 0);
  const skip = (n) => { song = (song + n + SONGS.length) % SONGS.length; playing = true; moved(0); };
  const loud = (next) => { volume = { ...volume, ...next }; emit("volume-change", volume); };
  const clips = data.clip_list, tasks = () => emit("todos-updated", data.todo_list), clipped = () => emit("clips-changed");
  // The widgets on the desktop: the dock keeps the list, the page puts them there.
  const CARD = { weather: [320, 200], system: [450, 270], music: [380, 236], clock: [230, 120], calendar: [270, 270], note: [250, 210], timer: [230, 140], todo: [260, 250], agent: [270, 120], claude: [300, 250], markets: [270, 190], docker: [300, 190], processes: [300, 200], audio: [280, 230], game: [300, 190], shazam: [280, 250] };
  let widgets = [{ id: "t", kind: "weather", page: 0 }, { id: "todo", kind: "todo", page: 0 }], widgetPage = 0;
  const only = l("Bu sayfadaki çentik bir örnek. Kurulu Portik yazdığını burada çevirir.", "The notch on this page is a sample. The installed Portik translates what you type here.");
  const KNOWN = [["Toplantı saat kaçta başlıyor?", "What time does the meeting start?"], ["merhaba", "hello"], ["nasılsın", "how are you"], ["teşekkürler", "thank you"], ["günaydın", "good morning"]];
  const translate = (text) => { const t = text.trim().toLocaleLowerCase("tr"); const hit = KNOWN.find((k) => k.some((x) => x.toLocaleLowerCase("tr") === t)); return hit ? (hit[0].toLocaleLowerCase("tr") === t ? hit[1] : hit[0]) : only; };
  const does = {
    get_media_info: media,
    media_play_pause: () => { const p = here(); playing = !playing; moved(p); },
    media_next: () => skip(1), media_previous: () => skip(-1), media_seek: (a) => moved(a.positionMs),
    app_media_control: () => does.media_play_pause(),
    get_app_media_sessions: () => [{ app_id: "music.exe", title: SONGS[song].title, artist: SONGS[song].artist, is_playing: playing }],
    translate_lines: () => LINES.map((x) => x.tr),
    get_volume_state: () => volume, set_volume: (a) => loud({ volume: a.volume, is_muted: false }), toggle_mute: () => loud({ is_muted: !volume.is_muted }),
    get_brightness: () => brightness, set_brightness: (a) => { brightness = a.brightness; },
    get_wifi_status: () => ({ enabled: wifi, connected: wifi }), set_wifi_state: (a) => { wifi = Object.values(a)[0]; },
    get_bluetooth_state: () => bluetooth, set_bluetooth_state: (a) => { bluetooth = Object.values(a)[0]; },
    pointer_over_notch: (a) => {
      const box = a?.area ?? document.querySelector(".portik").getBoundingClientRect();
      return !!pointer && pointer[0] >= box.x && pointer[0] <= box.x + box.width && pointer[1] >= 0 && pointer[1] <= box.y + box.height;
    },
    get_widgets: () => widgets.map((w) => ({ ...w })), get_widget_page: () => widgetPage,
    set_widget_page: (a) => { widgetPage = a.page; say({ widgetPage }); },
    add_widget: (a) => {
      const w = { id: `w${id++}`, kind: a.kind, page: widgetPage };
      widgets.push(w);
      say({ widget: { ...w, w: CARD[a.kind][0], h: CARD[a.kind][1] } });
      return w;
    },
    remove_widget: (a) => { widgets = widgets.filter((w) => w.id !== a.id); say({ unwidget: a.id }); },
    set_widget_size: (a) => { say({ size: [a.w, a.h] }); emit("widget-size", { id: a.id, w: a.w, h: a.h }); },
    get_app_icon: (a) => data.__apps.find((x) => x.path === a.path)?.icon ?? null,
    get_active_windows: () => data.__apps.filter((x) => x.is_running),
    get_system_metrics: () => { const k = tick++; return { ...data.get_system_metrics, cpu: 23 + Math.round(14 * Math.sin(k / 2) + ((k * 7) % 5)), gpu: 18 + Math.round(10 * Math.sin(k / 3 + 1)), ram: 47 + Math.round(3 * Math.sin(k / 5)), net_down: 8.4 * MB * (1 + 0.6 * Math.sin(k / 1.7)) }; },
    clip_list: (a) => {
      const q = (a?.query ?? "").toLocaleLowerCase(), f = a?.filter ?? "";
      return { ...clips, items: clips.items.filter((i) => `${i.text} ${i.ocr}`.toLocaleLowerCase().includes(q) && (!f || f === i.kind || (f === "pinned" && i.pinned) || f === `folder:${i.folder}`)) };
    },
    clip_text: (a) => clips.items.find((i) => i.id === a.id)?.text ?? "",
    clip_pin: (a) => { const i = clips.items.find((x) => x.id === a.id); i.pinned = !i.pinned; clipped(); },
    clip_file: (a) => { clips.items.find((x) => x.id === a.id).folder = a.folder; if (a.folder && !clips.folders.includes(a.folder)) clips.folders.push(a.folder); clipped(); },
    clip_delete: (a) => { clips.items = clips.items.filter((x) => x.id !== a.id); clips.total--; clipped(); },
    clear_clipboard_history: () => { clips.items = clips.items.filter((x) => x.pinned); clips.total = clips.items.length; clipped(); },
    clip_pause: (a) => { clips.paused = a.on; clipped(); },
    todo_add: (a) => { data.todo_list.push({ id: String(id++), text: a.text, done: false, due: a.due ?? null, createdAt: time() }); tasks(); },
    todo_set_done: (a) => { data.todo_list.find((x) => x.id === a.id).done = a.done; tasks(); },
    todo_delete: (a) => { data.todo_list = data.todo_list.filter((x) => x.id !== a.id); tasks(); },
    todo_clear_done: () => { data.todo_list = data.todo_list.filter((x) => !x.done); tasks(); },
    downloads_list: () => data.downloads_list.map((d, i) => (d.status === "active" && !opt.now ? { ...d, completedLength: String(Math.min(Number(d.totalLength) * 0.99, Number(d.completedLength) + ((time() - NOW) / 1000) * Number(d.downloadSpeed))) } : d)),
    timer_add: () => null,
    translate_to: (a) => translate(a.text), shot_translate: () => "March report. Visits per week.",
    ask_opencode: () => ({ text: l("Bu sayfadaki çentik bir örnek. Kurulu Portik'te cevabı seçtiğin yapay zeka modeli verir.", "The notch on this page is a sample. In the installed Portik the AI model you chose answers."), session: "" }),
    shot_frame: () => screenshot(l(["Mart raporu", "Haftalık ziyaretler", "Yeni sayfa yayında", "Ziyaret %20 arttı", "Hazırlayan: A. Yılmaz", ["1. hf", "2. hf", "3. hf", "4. hf", "5. hf"]], ["March report", "Visits per week", "The new page is live", "Visits are up 20%", "Prepared by A. Taylor", ["Wk 1", "Wk 2", "Wk 3", "Wk 4", "Wk 5"]])),
    shot_mode: () => opt.mode || "shot",
    clip_open: () => open("clipboard"), downloads_open: () => open("downloads"), open_devtools_window: () => open("devtools"), open_assistant_window: () => open("assistant"),
    open_calendar_window: () => open("calendar"), open_settings_window: () => open("settings"), shot_start: (a) => open("shot", a?.mode),
    open_app: (a) => {
      if (a.appName === "search") return open("search");
      if (a.appName === "start" || a.appName === "taskview") return say({ windows: a.appName });
      const app = data.__apps.find((x) => x.path === a.appName);
      if (app) say({ app: { name: app.name, icon: app.icon } });
    },
    popup_hide: () => say({ close: true }), clip_hide: () => say({ close: true }), clip_paste: () => say({ close: true }), shot_done: () => say({ close: true }),
  };

  let n = 0;
  const label = opt.label || (name === "index" ? "main" : name);
  window.__asked = {};
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label }, currentWebview: { label, windowLabel: label } },
    transformCallback: (f) => { const id = ++n; window[`_${id}`] = f; return id; },
    unregisterCallback() {},
    convertFileSrc: (p) => p,
    invoke: async (cmd, args) => {
      if (cmd === "plugin:event|listen") { (heard[args.event] ??= []).push(args.handler); return ++n; }
      if (cmd.startsWith("plugin:window|") || cmd.startsWith("plugin:webview|")) {
        const what = cmd.split("|")[1];
        if (/^(hide|close|minimize)$/.test(what)) say({ close: true });
        return what === "is_visible" ? true : what === "scale_factor" ? 1 : /_size$/.test(what) ? { width: innerWidth, height: innerHeight } : /_position$/.test(what) ? { x: 0, y: 0 } : null;
      }
      if (does[cmd]) return does[cmd](args);
      if (!(cmd in data)) window.__asked[cmd] = 1;
      return structuredClone(data[cmd] ?? null);
    },
  };

  // ── On the website ──
  // A window that puts the cursor in its field, or shows a line of its list, must not scroll the page it is on.
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (o) { focus.call(this, { ...o, preventScroll: true }); };
  Element.prototype.scrollIntoView = function () {
    for (let el = this.parentElement; el; el = el.parentElement) {
      if (el.scrollHeight <= el.clientHeight || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
      const a = this.getBoundingClientRect(), b = el.getBoundingClientRect();
      el.scrollTop += a.top < b.top ? a.top - b.top : Math.max(0, a.bottom - b.bottom);
      return;
    }
  };
  let pointer = null; // where it is, also when it is on the page around this window
  addEventListener("pointermove", (e) => { pointer = [e.clientX, e.clientY]; });
  if (opt.now) return;

  addEventListener("message", (e) => {
    if (e.source !== parent) return;
    if ("pointer" in e.data) pointer = e.data.pointer;
    if (e.data.unwidget) widgets = widgets.filter((w) => w.id !== e.data.unwidget);
    if (e.data.store) { kept.set(...e.data.store); dispatchEvent(new StorageEvent("storage", { key: e.data.store[0], newValue: e.data.store[1] })); }
    if (e.data.page !== undefined) showPage(e.data.page);
    if (e.data.type !== undefined) typeText(e.data.type);
    if (e.data.away) { emit("dock-outside-click"); dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); if (name === "index") hover(false); }
  });
  /** Opens the notch as a pointer would, or lets it close. */
  function hover(on) {
    const el = document.querySelector(".portik");
    // Portik listens to both: one opens the notch, the other shows its row of dots.
    el?.dispatchEvent(new MouseEvent(on ? "mouseover" : "mouseout", { bubbles: true }));
    if (on !== el?.classList.contains("expanded")) el?.dispatchEvent(new PointerEvent(on ? "pointerenter" : "pointerleave", { pointerType: "mouse", isPrimary: true }));
  }
  // A finger can't hover: the first tap opens the notch.
  addEventListener("click", (e) => {
    const el = document.querySelector(".portik");
    if (el?.contains(e.target) && !el.classList.contains("expanded")) { e.stopPropagation(); hover(true); }
  }, true);
  function showPage(i) {
    hover(true);
    let tries = 0;
    const go = setInterval(() => {
      const tab = document.querySelectorAll(".panel-tab")[i];
      if (tab) tab.click();
      if (tab || ++tries > 20) clearInterval(go);
    }, 100);
  }
  function typeText(text) {
    const box = document.querySelector("textarea") ?? document.querySelector("input");
    if (!box) return;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "value").set.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /** The notch and dock sit in a larger, see-through window. The page cuts it to what is drawn, so the rest can be clicked. */
  function drawn() {
    const out = [], up = name === "dock" ? 50 : 14; // the dock's tips show above it
    const walk = (el, box) => {
      const s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") return;
      const r = el.getBoundingClientRect();
      const solid = (s.backgroundImage !== "none" || !/^rgba\(.*, 0\)$|^transparent$/.test(s.backgroundColor) || s.backdropFilter !== "none") && r.width > 8 && r.height > 8;
      // Something drawn inside what is already counted adds nothing, unless it stands out, as a preview above the dock does.
      if (solid && !(box && r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom)) {
        out.push([r.left - 14, r.top - up, r.width + 28, r.height + up + 14].map(Math.round));
        box = r;
      }
      for (const c of el.children) walk(c, box);
    };
    for (const c of document.body.children) walk(c);
    return out;
  }
  if (opt.trap) addEventListener("wheel", (e) => {
    for (let el = e.target; el instanceof Element; el = el.parentElement) {
      const room = e.deltaY > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop;
      if (room > 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return;
    }
    e.preventDefault();
    if (name === "index") say({ turn: true });
  }, { passive: false });

  // A widget is dragged by its background, as Windows would drag the window.
  if (name === "widget") {
    let last = null;
    addEventListener("pointerdown", (e) => {
      if (!e.target.closest("[data-tauri-drag-region]")) return;
      e.target.setPointerCapture(e.pointerId);
      last = [e.screenX, e.screenY];
      say({ front: true });
    });
    addEventListener("pointermove", (e) => { if (last) { say({ move: [e.screenX - last[0], e.screenY - last[1]] }); last = [e.screenX, e.screenY]; } });
    for (const end of ["pointerup", "pointercancel"]) addEventListener(end, () => { last = null; });
  }

  let last = "";
  const outline = () => { const parts = drawn(), key = JSON.stringify(parts); if (key !== last && parts.length) { last = key; say({ parts }); } };

  addEventListener("load", () => {
    setTimeout(() => {
      emit("splash-done");
      if (opt.page !== undefined) setTimeout(() => showPage(Number(opt.page)), 600);
      if (name === "index" || name === "dock") setInterval(outline, 120);
      setTimeout(() => { if (document.getElementById("root")?.children.length) say({ ready: true }); }, name === "index" || name === "dock" ? 900 : 250);
    }, 100);
    if (name === "index" || name === "widget") setInterval(() => playing && emit("audio-visualization", { frequencies: [0, 1, 2, 3, 4].map((i) => 0.3 + 0.7 * Math.abs(Math.sin(Date.now() / (260 + i * 70) + i))) }), 130);
  });
})();
