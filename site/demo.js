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
 *   quiet  1 for a window nobody asked for yet: it leaves the keyboard to the page
 *   version  the version Portik says it is, where no script tag names it
 *   trap   1 on the page's own screen: turning the wheel there never scrolls the page
 *
 * Every button does something. What only Windows can do (its settings, turning off, opening a file) shows a card that
 * says so. What one window changes goes to the others through the page: `share` for data, `store` for settings, `emit`
 * for Portik's own events. A window that opens later asks for all of it first (`hello`).
 */
(() => {
  const opt = { ...Object.fromEntries(new URLSearchParams(location.search)), ...window.__shot }, version = opt.version ?? document.currentScript?.dataset.version ?? "1.0.1";
  // Windows' own light or dark is the page's here: Portik's windows follow it (since 1.0.5).
  let dark = opt.dark === "1";
  const scheme = Object.assign(new EventTarget(), { media: "(prefers-color-scheme: dark)" }), ofWindow = window.matchMedia.bind(window);
  Object.defineProperty(scheme, "matches", { get: () => dark });
  if (opt.dark !== undefined) window.matchMedia = (query) => (query === scheme.media ? scheme : ofWindow(query));
  // Settings changed in another window before this one opened.
  try { opt.store = { ...JSON.parse(decodeURIComponent(location.hash.slice(1)) || "{}"), ...opt.store }; } catch { /* none */ }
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
    const MEM = { browser: 3400, code: 2100, chat: 640, mail: 380, music: 290, notes: 120, files: 180, photos: 260 };
    const row = (id, cpu) => ({ name: apps.find((a) => a.id === id).name, path: `C:\\Apps\\${id}.exe`, cpu, ram_mb: MEM[id] });
    const wave = (i, a, b, c = 7) => a + b * (0.5 + 0.5 * Math.sin(i / c)) + ((i * 37) % 11) / 3;
    const file = (gid, status, name, total, done, speed = 0, more = {}) => ({ gid, status, totalLength: String(Math.round(total)), completedLength: String(Math.round(done)), downloadSpeed: String(Math.round(speed)), files: [{ path: `C:/Downloads/${name}`, uris: [{ uri: `https://example.com/${name}` }] }], ...more });
    return {
      __apps: apps,
      load_settings: {}, get_custom_icons: {}, get_installed_apps: apps, load_pinned_apps: opt.now ? apps : apps.filter((a) => a.id !== "photos" && a.id !== "chat"), get_active_windows: apps.filter((a) => a.is_running),
      taskbar_pin_list: [], get_attention_windows: [], get_app_media_sessions: [{ app_id: "music.exe", title: SONGS[0].title, artist: SONGS[0].artist, is_playing: true }],
      get_virtual_desktops: { count: 3, current: 0 }, get_dock_mode_for_window: "fixed", get_notch_mode_for_window: "fixed",
      get_media_info: null, get_volume_state: { volume: 0.6, is_muted: false }, get_brightness: 70, has_battery: true, get_battery_saver_state: false,
      get_wifi_status: { enabled: true, connected: true, name: l("Ev ağı", "Home") }, get_lan_status: { present: false, connected: false, name: "" }, get_bluetooth_state: true, check_internet: 12, get_ping_ms: 12,
      get_system_metrics: { cpu: 23, ram: 47, gpu: 18, disk_free_gb: 412, net_up: 0.6 * MB, net_down: 8.4 * MB, ram_total_gb: 32 },
      get_nvidia_stats: { temp_c: 46, vram_used_mb: 2300, vram_total_mb: 8192 }, get_cpu_info: { ghz: 3.9, temp_c: 52 }, get_fps: { fps: null, frame_ms: null, name: null, error: null },
      timer_list: [], get_clipboard_history: [l("Toplantı saat 15:00'te", "Meeting at 3 pm"), "https://example.com/rapor", "#E4573D"],
      get_audio_devices: [l("Kulaklık", "Headphones"), l("Hoparlör", "Speakers")].map((name, i) => ({ id: String(i), name, is_default: !i })),
      get_audio_sessions: opt.now ? [] : [["music", 0.8], ["browser", 0.55], ["chat", 1]].map(([id, volume], i) => ({ pid: 40 + i, name: apps.find((a) => a.id === id).name, process_path: `C:\\Apps\\${id}.exe`, volume, is_muted: false })),
      get_update_state: { available: false }, system_uses_24h: true, agent_sound_data: null, get_app_icon: null, pointer_over_notch: false, usage_history: usage, input_history: {},
      open_apps: Object.fromEntries([["browser", 19400], ["code", 17600], ["music", 8200], ["files", 2400]].map(([id, secs]) => [`${id}.exe`, { name: apps.find((a) => a.id === id).name, path: `C:\\Apps\\${id}.exe`, secs }])),
      clip_current: "", share_base: null, desktops: { count: 3, current: 0 }, modes: { dock: "fixed", notch: "fixed" },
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
      monitor_events: [
        { t: NOW - 26 * MIN, kind: "cpu-high", title: l("CPU 3 dakika %90 üstünde kaldı", "CPU stayed above 90% for 3 minutes"), detail: l("En çok Kod düzenleyici kullandı (%61)", "Code editor used the most (61%)") },
        { t: NOW - 95 * MIN, kind: "ram-jump", title: l("RAM 2,1 GB arttı", "RAM grew by 2.1 GB"), detail: l("Tarayıcı 14 yeni sekme açtı", "Browser opened 14 new tabs") },
        { t: NOW - 170 * MIN, kind: "disk", title: l("Disk yoğun çalıştı", "The disk was busy"), detail: l("Dosyalar 6 GB kopyaladı", "Files copied 6 GB") },
      ],
      monitor_top: { cpu: [["code", 14.2], ["browser", 8.1], ["music", 2.4]].map(([id, cpu]) => row(id, cpu)), ram: [["browser", 6.1], ["code", 14.2], ["chat", 0.8], ["mail", 0.6], ["music", 2.4]].map(([id, cpu]) => row(id, cpu)) },
      disk_drives: [{ root: "C:\\", label: "Windows", total: 476 * GB, free: 64 * GB }, { root: "D:\\", label: l("Arşiv", "Archive"), total: 931 * GB, free: 388 * GB }, { root: "E:\\", label: "", total: 58 * GB, free: 41 * GB }],
      disk_job: null, copies_job: null,
      // [parent, name, its own files, locked, what else is in it: bytes and files]
      disk_tree: [
        [null, "C:\\", [["pagefile.sys", 8 * GB, true], ["hiberfil.sys", 6.4 * GB, true]], true],
        [0, "Users", [], true], [0, "Program Files", [], true, [54 * GB, 92000]], [0, "Windows", [], true, [38 * GB, 214000]],
        [0, l("Oyunlar", "Games"), [], false, [96 * GB, 18400]], [1, "Deniz", [], true],
        [5, "Videos", [[l("tatil-2025.mp4", "holiday-2025.mp4"), 21 * GB], [l("dugun-cekimi.mov", "wedding.mov"), 17.5 * GB], [l("ekran-kaydi.mp4", "screen-recording.mp4"), 3.1 * GB]], true],
        [5, "Downloads", [["linux-desktop.iso", 5.8 * GB], [l("kurulum-paketi.zip", "setup-package.zip"), 2.4 * GB], [l("sunum-son.pdf", "slides-final.pdf"), 12 * MB]], true, [6.2 * GB, 310]],
        [5, "Pictures", [[l("aile-arsivi.zip", "family-archive.zip"), 9.4 * GB]], true, [28 * GB, 7400]],
        [5, "Documents", [[l("rapor.docx", "report.docx"), 4 * MB]], true, [7.3 * GB, 2100]],
        [5, "AppData", [], true, [23 * GB, 61000]], [5, l("Eski projeler", "Old projects"), [[l("yedek.7z", "backup.7z"), 11 * GB]], false, [3.5 * GB, 5200]],
      ].map(([parent, name, files, locked, more]) => ({ parent, name, files, locked, more })),
      copies: [
        [21 * GB / 10, [[l("tatil-video.mp4", "holiday-video.mp4"), "Videos", 420], [l("tatil-video (1).mp4", "holiday-video (1).mp4"), "Downloads", 90], [l("tatil-video.mp4", "holiday-video.mp4"), "Desktop", 12]]],
        [640 * MB, [[l("fotograf-arsivi.zip", "photo-archive.zip"), "Downloads", 200], [l("fotograf-arsivi.zip", "photo-archive.zip"), `Documents\\${l("Yedekler", "Backups")}\\2025\\${l("Telefondan aktarılanlar", "Moved from the phone")}`, 40]]],
        [86 * MB, [[l("sunum-son.pptx", "slides-final.pptx"), "Documents", 30], [l("sunum-son - Kopya.pptx", "slides-final - Copy.pptx"), "Desktop", 2]]],
      ].map(([bytes, files], id) => ({ id, bytes: Math.round(bytes), files: files.map(([name, folder, ago], i) => ({ id: i, name, folder: `C:\\Users\\Deniz\\${folder}`, modified: NOW - ago * DAY })) })),
      disk_health: [
        { number: 0, model: "Samsung SSD 990 PRO 1TB", kind: "nvme", bytes: 931.5 * GB, volumes: [{ letter: "C:", total: 476 * GB, free: 64 * GB }], celsius: 41, verdict: "good", reasons: [], nvme: { spare: 100, used: 4, written: 18.6 * 1024 * GB, power_cycles: 812, hours: 3240, unsafe_shutdowns: 7, media_errors: 0 } },
        { number: 1, model: "WDC WD10EZEX", kind: "hdd", bytes: 931.5 * GB, volumes: [{ letter: "D:", total: 931 * GB, free: 388 * GB }], celsius: 33, verdict: "good", reasons: [], nvme: null },
        { number: 2, model: "Kingston DataTraveler 3.0", kind: "usb", bytes: 58 * GB, volumes: [{ letter: "E:", total: 58 * GB, free: 41 * GB }], celsius: null, verdict: "unknown", reasons: [], nvme: null },
      ],
      cleanup_scan: [
        ["temp", l("Geçici dosyalar", "Temporary files"), l("Programların bıraktığı artıklar", "Left behind by programs"), 1.4 * GB], ["cache", l("Tarayıcı önbelleği", "Browser cache"), l("Siteler yeniden indirir", "Sites download it again"), 860 * MB],
        ["thumbs", l("Küçük resimler", "Thumbnails"), l("Windows yeniden oluşturur", "Windows makes them again"), 210 * MB], ["logs", l("Eski günlükler", "Old logs"), l("30 günden eski kayıtlar", "Older than 30 days"), 96 * MB],
      ].map(([id, label, note, bytes]) => ({ id, label, note, bytes: Math.round(bytes) })),
      startup_list: [
        ["chat", l("Sohbet", "Chat"), "C:\\Apps\\chat.exe", true], ["cloud", l("Bulut yedekleme", "Cloud backup"), "C:\\Program Files\\Cloud\\backup.exe", true, true], ["music", l("Müzik", "Music"), "Microsoft Store", false],
        ["printer", l("Yazıcı yardımcısı", "Printer helper"), "C:\\Program Files\\Printer\\helper.exe", false, true], ["old", l("Eski oyun başlatıcı", "Old game launcher"), "C:\\Games\\launcher.exe", true, false, true],
      ].map(([id, name, path, on, admin = false, missing = false]) => ({ id, name, path, icon: id, on, admin, missing, locked: false })),
      programs_list: [
        ["code", l("Kod düzenleyici", "Code editor"), "Example Software", "1.98.2", 412 * MB, "2027-02-11"], ["photos", l("Fotoğraf stüdyosu", "Photo studio"), "Studio Ltd.", "26.1", 3.4 * GB, "2026-11-03"], ["music", l("Müzik", "Music"), "Example Music", "1.4.0.0", 0, "2027-01-20", true],
        ["office", l("Ofis paketi", "Office suite"), "The Office Project", "26.2.1", 720 * MB, "2026-12-15"], ["game", l("Yarış oyunu", "Racing game"), "Pixel Games", "2.0", 18.6 * GB, "2026-09-28"], ["zip", l("Arşiv açıcı", "Archive opener"), "Open Tools", "24.09", 6 * MB, "2026-06-02"],
      ].map(([id, name, publisher, version, bytes, date, store = false]) => ({ id, name, publisher, version, bytes: Math.round(bytes), date, icon: id, store })),
      downloads_list: [
        file("1", "active", l("yaz-tatili-videosu.mp4", "summer-trip-video.mp4"), 1.8 * GB, 1.24 * GB, 21 * MB), file("2", "active", l("belgesel-1080p.mkv", "documentary-1080p.mkv"), 2.6 * GB, 0.7 * GB, 14 * MB, { video: true }),
        file("3", "waiting", l("fotoğraf-arşivi.zip", "photo-archive.zip"), 640 * MB, 0, 0, { queued: 1 }), file("4", "paused", "linux-desktop.iso", 4.1 * GB, 2.9 * GB), file("5", "complete", l("sunum-son.pdf", "slides-final.pdf"), 12 * MB, 12 * MB),
      ],
      downloads_queue: { concurrent: 2, enabled: false, start: "", stop: "", after: "none", wake: false }, downloads_settings: { split: 8, limitKb: 0 },
      downloads_prefs: { categories: true, rules: [], clipboard: false, extract: false, proxy: "" }, downloads_browser_on: false, downloads_stats: [[3, 2.1], [18, 14.6], [71, 63.2], [412, 388]].map(([count, gb]) => ({ count, bytes: gb * GB })), downloads_vt_has_key: false,
      shot_mode: "shot", list_monitor_brightness: [], get_widgets: [], recent_downloads: [["sunum-son.pdf", "slides-final.pdf", 9], ["fotoğraf-arşivi.zip", "photo-archive.zip", 48], ["kapak.png", "cover.png", 190], ["Projeler", "Projects", 1500]].map(([a, b, m], i) => ({ name: l(a, b), path: `C:\\Downloads\\${l(a, b)}`, is_dir: i === 3, modified: NOW - m * MIN })), recycle_bin_count: opt.now ? 0 : 7, keep_awake: false, get_network_totals: [0, 0],
      docker_containers: [["web", "nginx:1.29", true], ["db", "postgres:18", true], ["cache", "redis:8", false]].map(([name, image, running]) => ({ name, image, running, status: running ? "Up 3 hours" : "Exited (0)" })),
      top_processes: [["code", 14], ["browser", 8], ["music", 2], ["chat", 1]].map(([id, cpu]) => ({ ...row(id, cpu), mem_mb: MEM[id] })), widget_visible: true,
      share_list: [[l("sunum-son.pdf", "slides-final.pdf"), 12, 1, 6], [l("mart-raporu.png", "march-report.png"), 0.4, 20, 4]].map(([name, mb, ago, left]) => ({ url: `https://share.example.com/${name}`, size: Math.round(mb * MB), uploaded: NOW - ago * 3600_000, expires: NOW + left * DAY })),
      wifi_scan: [[l("Ev", "Home"), 92, true], [l("Ev 5G", "Home 5G"), 78, false, true], [l("Kafe", "Café"), 54, false], ["Portik", 31, false]].map(([ssid, signal, connected, known]) => ({ ssid, signal, secured: signal !== 54, connected, known: connected || !!known })),
      bluetooth_devices: [[l("Kulaklık", "Headphones"), true, "audio", 80], [l("Fare", "Mouse"), true, "mouse", 55], [l("Hoparlör", "Speaker"), false, "audio", null]].map(([name, connected, kind, battery], i) => ({ id: `b${i}`, name, connected, kind, battery, low_energy: kind === "mouse" })),
      port_list: [[3000, "node.exe", true], [5173, "node.exe", true], [5432, "postgres.exe", false], [8080, "java.exe", true]].map(([port, name, open], i) => ({ port, pid: 4100 + i * 212, name, open })),
      layout_list: [[l("Kod", "Code"), 3, 2, true], [l("Toplantı", "Meeting"), 2, 1, false]].map(([name, windows, screens, auto]) => ({ name, windows, screens, auto })),
      input_stats: { enabled: true, history: Object.fromEntries(Object.keys(usage).map((key, d) => [key, { ...Object.fromEntries([57, 30, 18, 23, 49, 19, 38, 31, 32, 20, 22, 24, 50, 21, 37, 14, 28, 42, 29, 46, 47, 48, 25, 34, 33, 35, 36, 44, 45, 51, 52, 53, 15, 56, 16, 17, 2, 3, 4, 5].map((k, i) => [k, Math.round((2400 / (i / 3 + 1)) * (0.6 + ((d * 5 + i * 3) % 8) / 10))])), left: 2900 - d * 70, right: 310 + d * 9, middle: 60, wheel: 5200 - d * 90, back: 44, forward: 6 }])) },
      get_app_progress: [],
      get_drives: [{ letter: "C", label: "Windows", removable: false }, { letter: "D", label: l("Veri", "Data"), removable: false }],
      get_monitors: [{ id: "m1", label: l("Ekran 1", "Display 1"), x: 0, y: 0, width: 2560, height: 1440, is_primary: true }],
      get_running_processes: apps.map((a, i) => ({ pid: 900 + i * 44, name: a.executable, exe_path: a.path, memory_kb: MEM[a.id] * 1024 })),
      usage_stats: { hourly: false, sessions: 23, messages: 640, sources: [{ id: "claude-code", tokens: 9872100 }], models: [["claude-opus-5-6", 0.7], ["claude-haiku-5-5", 0.3]].map(([name, k]) => ({ name, input: Math.round(510000 * k), cache_write: Math.round(820000 * k), cache_read: Math.round(9400000 * k), output: Math.round(260000 * k), messages: Math.round(640 * k) })), buckets: Array.from({ length: 7 }, (_, i) => { const k = 0.6 + ((i * 5) % 7) / 10; return { label: new Date(NOW - (6 - i) * DAY).toLocaleDateString(tr ? "tr-TR" : "en-GB", { day: "numeric", month: "short" }), input: Math.round(73000 * k), cache_write: Math.round(117000 * k), cache_read: Math.round(1340000 * k), output: Math.round(37000 * k) }; }) },
      usage_services: [{ id: "claude-code", tokens: 0, requests: 0 }, { id: "gemini", tokens: 42000, requests: 18 }],
      usage_account: { reports: false, balance: [], spent_today: null, spent_month: null, meters: [], error: null },
      claude_limits: { five_hour: { used_pct: 38, resets_at_ms: NOW + 132 * MIN }, seven_day: { used_pct: 21, resets_at_ms: NOW + 4 * DAY }, seven_day_opus: null, seven_day_sonnet: null, plan: "Pro", error: null },
      claude_usage: { last_5h: { input: 42000, output: 18500, cache_read: 910000, messages: 64 }, last_24h: { input: 118000, output: 51000, cache_read: 2600000, messages: 171 }, per_hour_5h: 12100 },
      monitor_game: { name: l("Örnek oyun", "Sample game"), start: NOW - 95 * MIN, end: NOW - 40 * MIN, secs: 3300, fps_sum: 3300 * 118, stutters: 4, worst: 71, cpu_temp: 72, gpu_temp: 68, held: [], live: false },
      ask_models: ["openrouter/deepseek/deepseek-v4.1-flash"], search_shortcut: "Alt+Space", get_autostart: true, get_hitbox_logging: false, agent_sound_custom: [], wifi_needs_sign_in: false, check_for_updates: { available: false },
      get_diagnostics: "Portik (sample)",
      vpn_connected: false, get_night_light: false, phone_state: null, chat_status: { discord: null, slack: null }, transfer_undo_time: null,
      tray_list: [["chat", l("Sohbet: 2 yeni mesaj", "Chat: 2 new messages")], ["music", "Far Shore"], ["mail", l("Posta", "Mail")], ["photos", l("Fotoğraf yedeği güncel", "Photos are backed up")], ["notes", l("Notlar", "Notes")]].map(([app, name], i) => ({ id: i + 1, name, icon: ICONS[app], reachable: true })),
      usage_services: [["claude-code", 11200000, 640], ["openrouter", 1840000, 212], ["deepl", 0, 38]].map(([id, tokens, requests]) => ({ id, tokens, requests })),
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
    [`portik-widget-todo-${opt.id ?? "t"}`]: JSON.stringify(data.todo_list.map((t) => ({ t: t.text, done: t.done }))),
    // The note on the page's small desktop has something written on it; one added from the dock starts empty, as in Portik.
    ...(opt.id === "d-note" ? { "portik-widget-note-d-note": l("Süt ve ekmek al.\nRaporu cumaya kadar gönder.", "Buy milk and bread.\nSend the report by Friday.") } : {}), ...opt.store,
  }));
  const store = { getItem: (k) => kept.get(String(k)) ?? null, setItem: (k, v) => void kept.set(String(k), String(v)), removeItem: (k) => void kept.delete(String(k)), clear: () => kept.clear(), key: (i) => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
  // A setting changed in one window counts in all of them, as in Portik.
  const changed = new Map(Object.entries(opt.now ? {} : opt.store ?? {}));
  const keep = store.setItem;
  store.setItem = (k, v) => {
    [k, v] = [String(k), String(v)];
    if (kept.get(k) === v) return;
    keep(k, v);
    changed.set(k, v);
    say({ store: [k, v] });
  };
  store.removeItem = (k) => { if (kept.delete(String(k))) { changed.delete(String(k)); say({ store: [String(k), null] }); } };
  Object.defineProperty(window, "localStorage", { value: store });
  Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" });
  navigator.getBattery = async () => Object.assign(new EventTarget(), { level: 0.86, charging: false, chargingTime: Infinity, dischargingTime: 15000 });
  const online = window.fetch;
  window.fetch = async (url, ...rest) => {
    const to = String(url), json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    if (to.startsWith("https://api.open-meteo.com")) {
      const sky = data.sky ?? WEATHER; // the visitor's city, once the page knows it
      if (!to.includes("fahrenheit")) return json(sky);
      const warm = (part) => Object.fromEntries(Object.entries(part).map(([k, v]) => [k, k.startsWith("temperature") ? [v].flat().map((c) => c * 1.8 + 32) : v]));
      const now = warm(sky.current);
      return json({ ...sky, current: { ...now, temperature_2m: now.temperature_2m[0] }, hourly: warm(sky.hourly), daily: warm(sky.daily) });
    }
    if (to.includes("open-meteo")) return json(WEATHER);
    if (to.includes("coingecko")) return json({ bitcoin: { usd: 118250, usd_24h_change: -2.4 }, ethereum: { usd: 4310, usd_24h_change: 2.1 } });
    if (to.includes("er-api")) return json({ rates: { USD: 1, TRY: 44.1, EUR: 0.86, GBP: 0.75, JPY: 151, CHF: 0.8, RUB: 81 } });
    if (to.includes("lrclib")) return json({ syncedLyrics: LINES.map((x) => stamp(x.t) + x.en).join("\n"), plainLyrics: "" });
    if (/^https?:/.test(to) && !to.startsWith(location.origin)) throw new TypeError("This page does not go online");
    return online(url, ...rest);
  };

  // ── What Portik answers ──
  const time = () => (opt.now ? Number(opt.now) : Date.now());
  let tick = 0, id = 100, widgetPage = 0;
  data.live = { song: 0, playing: true, from: 32_000, since: NOW, volume: { volume: 0.6, is_muted: false }, wifi: true, bluetooth: true, brightness: opt.now ? 70 : 100 };
  data.running = Object.fromEntries(data.__apps.map((a) => [a.id, a.all_hwnds]));
  data.pinned = data.load_pinned_apps.map((a) => a.id);
  data.thumbs = {};
  data.widgets = [{ id: "t", kind: "weather", page: 0 }, { id: "todo", kind: "todo", page: 0 }];
  const me = () => data.live;
  const media = () => ({ ...SONGS[me().song], album: "", has_media: true, source_id: "music.exe", seek_enabled: true, is_playing: me().playing, position_ms: me().from, position_updated_at: me().since });

  // What one window changes, the others see: the page hands it on. Each kind tells the window's own code in its own way.
  const NEWS = {
    live: () => { emit("media-update", media()); emit("volume-change", me().volume); emit("brightness-change", { brightness: me().brightness }); },
    todo_list: () => emit("todos-updated", data.todo_list), timer_list: () => emit("timers", data.timer_list),
    clip_list: () => { emit("clips-changed"); emit("clipboard-history", does.get_clipboard_history()); },
    running: () => emit("windows-changed"), pinned: () => emit("pinned-apps-changed"), caldav_get_cache: () => emit("caldav-updated", data.caldav_get_cache),
    modes: () => emit("monitors-changed"), phone_state: () => emit("phone-changed"),
  };
  const put = (...keys) => { for (const k of keys) NEWS[k]?.(); say({ share: Object.fromEntries(keys.map((k) => [k, data[k]])) }); };
  const everyone = (event, payload) => { emit(event, payload); say({ emit: [event, payload] }); };
  /** A notification, which Portik shows in its notch. */
  const toast = (app, title, body = "") => everyone("notification-toast", { app, title, body, icon: null, aumid: "" });
  /** Windows' own parts can't be on a web page: a small card says what would open. */
  const card = (title, text, icon) => say({ card: { title, text, icon } });
  const windows = (a, b) => () => card(l(a, b), l("Kurulu Portik burada Windows'un kendi penceresini açar.", "The installed Portik opens Windows' own window here."));

  const moved = (ms, more) => { Object.assign(me(), { from: ms, since: time() }, more); put("live"); };
  const here = () => me().from + (me().playing ? time() - me().since : 0);
  const skip = (n) => moved(0, { song: (me().song + n + SONGS.length) % SONGS.length, playing: true });
  /** The short tone Windows plays at the volume just chosen, once the slider rests. */
  let air = null, resting = 0;
  const ding = (volume) => {
    clearTimeout(resting);
    if (opt.now || !volume) return;
    resting = setTimeout(() => {
      try {
        air ??= new AudioContext();
        const tone = air.createOscillator(), level = air.createGain(), t = air.currentTime;
        tone.frequency.value = 660;
        level.gain.setValueAtTime(0, t);
        level.gain.linearRampToValueAtTime(volume * volume * 0.3, t + 0.015);
        level.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        tone.connect(level).connect(air.destination);
        tone.start(t);
        tone.stop(t + 0.36);
      } catch { /* no sound here */ }
    }, 160);
  };
  const loud = (next) => { me().volume = { ...me().volume, ...next }; put("live"); };
  const clips = () => data.clip_list, clipOf = (a) => clips().items.find((i) => i.id === a.id);
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  /** A folder of the made-up disk: its own files and everything below it. */
  const sizeOf = (node) => data.disk_tree.filter((f) => f.parent !== null && data.disk_tree[f.parent] === node && !f.gone).map(sizeOf)
    .reduce((all, f) => ({ bytes: all.bytes + f.bytes, files: all.files + f.files }), { bytes: node.files.reduce((n, f) => n + f[1], 0) + (node.more?.[0] ?? 0), files: node.files.length + (node.more?.[1] ?? 0) });

  /** Copies for real, and into Portik's clipboard history. */
  const copy = (text, more = {}) => {
    if (!more.kind) navigator.clipboard?.writeText(text).catch(() => {});
    data.clip_current = more.kind ? "" : text;
    clips().items = clips().items.filter((i) => more.kind || i.text !== text);
    clips().items.unshift({ id: time(), kind: /^#[0-9a-f]{6}$/i.test(text) ? "color" : /^https?:\/\/\S+$/.test(text) ? "link" : "text", time: time(), app: "Portik", pinned: false, folder: "", text, ocr: "", width: 0, height: 0, ...more });
    clips().total++;
    put("clip_list", "clip_current");
    return true;
  };
  const paste = (text) => { say({ close: true }); toast(l("Pano", "Clipboard"), l("Yapıştırıldı", "Pasted"), text.replace(/\s+/g, " ").slice(0, 80)); };
  const share = (file, size, days) => {
    const url = `https://share.example.com/${file}`;
    data.share_list = [{ url, size, uploaded: time(), expires: time() + (days || 365) * DAY }, ...data.share_list.filter((s) => s.url !== url)];
    put("share_list");
    copy(url);
    toast(l("Paylaşım", "Sharing"), l("Bağlantı kopyalandı", "Link copied"), url);
  };

  // The programs in the dock.
  const programs = () => data.__apps.map((a) => ({ ...a, is_running: data.running[a.id].length > 0, hwnd: data.running[a.id][0]?.[0], all_hwnds: data.running[a.id], is_pinned: data.pinned.includes(a.id) }));
  const start = (a) => { data.running[a.id] = [...data.running[a.id], [id++ + 1000, a.name]]; put("running"); };
  const shown = (a) => card(a.name, l("Bu bir örnek uygulama. Senin bilgisayarında burada kendi uygulamaların durur.", "This is a sample app. On your computer your own apps are here."), a.icon);
  const byWindow = (hwnd) => data.__apps.find((a) => data.running[a.id].some(([h]) => h === hwnd));
  const end = (hwnds) => { for (const a of data.__apps) data.running[a.id] = data.running[a.id].filter(([h]) => !hwnds.includes(h)); put("running"); };

  // The notch on this page translates a few sentences by itself.
  const only = l("Bu sayfadaki çentik bir örnek. Kurulu Portik yazdığını burada çevirir.", "The notch on this page is a sample. The installed Portik translates what you type here.");
  const KNOWN = [["Toplantı saat kaçta başlıyor?", "What time does the meeting start?"], ["merhaba", "hello"], ["nasılsın", "how are you"], ["teşekkürler", "thank you"], ["günaydın", "good morning"]];
  const translate = (text) => { const t = text.trim().toLocaleLowerCase("tr"); const hit = KNOWN.find((k) => k.some((x) => x.toLocaleLowerCase("tr") === t)); return hit ? (hit[0].toLocaleLowerCase("tr") === t ? hit[1] : hit[0]) : only; };
  const fill = (a) => { everyone("notch-fill", { kind: a.kind, text: a.text }); everyone("notch-ask", a.tab); };

  // ── Downloads: they run by the clock, so every window sees the same ──
  const DL = l("İndirmeler", "Downloads");
  /** Brings what is running up to now, and starts the next in line when there is room. */
  function pull() {
    const t = time(), list = data.downloads_list;
    if (opt.now) return list;
    for (const d of list) {
      if (d.status !== "active") continue;
      const total = Number(d.totalLength), limit = Math.min(d.limit || Infinity, data.downloads_settings.limitKb * 1024 || Infinity);
      d.rate ??= Number(d.downloadSpeed);
      const speed = Math.min(d.rate, limit) * (0.94 + 0.06 * Math.sin(t / 1900 + d.rate));
      const got = Math.min(total, Number(d.completedLength) + ((t - (d.at ?? t)) / 1000) * speed);
      Object.assign(d, { at: t, completedLength: String(Math.round(got)), downloadSpeed: String(Math.round(speed)) });
      if (got >= total) {
        Object.assign(d, { status: "complete", downloadSpeed: "0" });
        toast(DL, l("İndirme bitti", "Download finished"), fileName(d));
      }
    }
    let room = data.downloads_queue.concurrent - list.filter((d) => d.status === "active").length, line = 0;
    for (const d of list) if (d.status === "waiting" && !d.startAt) { if (room-- > 0) go(d); else d.queued = ++line; }
    say({ share: { downloads_list: list } });
    return list;
  }
  const fileName = (d) => d.files[0].path.split("/").pop();
  const go = (d) => Object.assign(d, { status: "active", at: time(), rate: d.rate || (12 + (id++ % 5) * 4) * MB, queued: undefined, startAt: undefined });
  const halt = (d, status = "paused") => Object.assign(d, { status, downloadSpeed: "0", queued: undefined });
  const dl = (a) => data.downloads_list.find((d) => d.gid === a.gid);
  const queue = (file, url, more = {}) => {
    data.downloads_list.unshift({ gid: `d${id++}`, status: "waiting", totalLength: String(Math.round((180 + ((id * 137) % 900)) * MB)), completedLength: "0", downloadSpeed: "0", files: [{ path: `C:/Downloads/${file}`, uris: [{ uri: url }] }], ...more });
    pull();
  };
  const CLIPS = /youtu\.?be|vimeo|twitch|tiktok|instagram|dailymotion|twitter\.com|\/\/x\.com/i;
  const TORRENT = () => ({ name: l("Belgesel arşivi", "Documentary archive"), files: [[l("1. bölüm.mkv", "Part 1.mkv"), 820], [l("2. bölüm.mkv", "Part 2.mkv"), 790], [l("altyazılar.zip", "subtitles.zip"), 2]].map(([path, mb], i) => ({ index: i + 1, path, length: mb * MB })) });
  const pages = { downloads_browser_on: false, downloads_vt_has_key: false, phone: null };
  const downloads = {
    downloads_list: pull,
    downloads_action: (a) => {
      const d = dl(a);
      if (!d) return;
      pull();
      if (a.action === "pause") halt(d);
      if (a.action === "resume") go(d);
      if (a.action === "remove") data.downloads_list = data.downloads_list.filter((x) => x !== d);
      pull();
    },
    downloads_clear: () => { data.downloads_list = data.downloads_list.filter((d) => d.status !== "complete" && d.status !== "error"); pull(); },
    downloads_move: (a) => {
      const list = data.downloads_list, line = list.filter((d) => d.status === "waiting"), i = line.indexOf(dl(a)), other = line[i + a.delta];
      if (!other) return;
      const [x, y] = [list.indexOf(line[i]), list.indexOf(other)];
      [list[x], list[y]] = [list[y], list[x]];
      pull();
    },
    downloads_add: (a) => {
      if (a.torrent || a.url?.startsWith("magnet:")) { const t = TORRENT(); return queue(t.name, "", { totalLength: String(t.files.filter((f) => !a.select || a.select.split(",").includes(String(f.index))).reduce((n, f) => n + f.length, 0)), hash: "f0a1c2" }); }
      const url = a.url.split("|")[0].trim(), full = /^[a-z]+:\/\//i.test(url) ? url : `https://${url}`;
      if (!/^(https?|ftp):\/\/[^\s/]+\.[^\s]+$/i.test(full)) throw l("Bu bir bağlantı gibi görünmüyor", "This doesn't look like a link");
      if (CLIPS.test(full)) { data.downloads_list.unshift({ gid: `ask-${id++}`, status: "ask", totalLength: "0", completedLength: "0", downloadSpeed: "0", files: [{ path: "", uris: [{ uri: full }] }] }); return void pull(); }
      if (!a.force && data.downloads_list.some((d) => d.files[0].uris[0]?.uri === full)) throw `AYNI: ${l("Bu dosya zaten listede", "This file is already in the list")}`;
      queue(decodeURIComponent(new URL(full).pathname.split("/").pop()) || `${new URL(full).host}.html`, full);
    },
    downloads_details: (a) => {
      const d = dl(a);
      if (!d || opt.now) return null;
      const size = Number(d.totalLength), part = size / 8, done = Number(d.completedLength) / size;
      const list = Array.from({ length: 8 }, (_, i) => ({ start: i * part, cursor: i * part + part * Math.min(1, done ** (0.7 + ((i * 3) % 5) / 6)), end: (i + 1) * part }));
      return { url: d.files[0].uris[0]?.uri, label: d.label, segments: d.video || d.hash ? null : { size, list }, streams: d.video ? [{ size, list }] : undefined, option: { "max-download-limit": String(d.limit || 0) },
        status: { connections: "8", dir: "C:/Downloads", ...(d.hash ? { infoHash: d.hash, numSeeders: "42", files: TORRENT().files.map((f) => ({ path: f.path, length: String(f.length), completedLength: String(f.length * done) })) } : {}) } };
    },
    downloads_ping: () => ({ ms: 24, cc: null }),
    downloads_limit: (a) => { pull(); dl(a).limit = a.limitKb * 1024; pull(); },
    downloads_rename: (a) => { const d = dl(a), end = fileName(d).match(/\.\w+$/)?.[0] ?? ""; d.files[0].path = `C:/Downloads/${a.name.endsWith(end) ? a.name : a.name + end}`; pull(); },
    downloads_start_at: (a) => { const d = dl(a); pull(); halt(d, a.at ? "waiting" : "paused"); d.startAt = a.at || undefined; if (!a.at) go(d); pull(); },
    downloads_preview: () => card(l("İnerken izle", "Watch while it downloads"), l("Kurulu Portik inen kısmı video oynatıcında açar.", "The installed Portik opens what has arrived in your video player.")),
    downloads_hash: async () => { await wait(900); return "9f2c41d87a6be035c1f4d2908b7e63a5140cd9b86e27f3a1d05b8c94e76f2ab3"; },
    downloads_vt: () => "Temiz (0/70)", downloads_vt_key: (a) => { data.downloads_vt_has_key = !!a.key; put("downloads_vt_has_key"); },
    downloads_magnet_info: async () => { await wait(1500); return TORRENT(); }, downloads_torrent_info: TORRENT,
    downloads_video_info: async (a) => {
      await wait(1100);
      if (/[?&]list=/.test(a.url)) return { list: l("Örnek liste", "Sample playlist"), title: "", choices: [] };
      return { title: l("Örnek video", "Sample video"), choices: [["1080p · MP4", 412, 1080], ["720p · MP4", 236, 720], ["480p · MP4", 128, 480], ["Audio only · MP3 320", 9.4, null], ["Audio only · M4A", 5.1, null]].map(([label, mb, height], i) => ({ format: String(i), label, size: mb * MB, approx: true, height })), subtitles: [{ code: "tr", name: "Türkçe", automatic: false }, { code: "en", name: "English", automatic: true }] };
    },
    downloads_playlist: async () => { await wait(700); return { title: l("Örnek liste", "Sample playlist"), entries: [1, 2, 3, 4].map((n) => ({ title: l(`Bölüm ${n}`, `Episode ${n}`), url: `https://video.example.com/${n}` })) }; },
    downloads_video_start: (a) => {
      const audio = !a.container;
      queue(`${a.title ?? "video"}.${audio ? "mp3" : a.container}`, a.url, { video: true, label: a.label, totalLength: String(Math.round((audio ? 9 : 240) * MB)) });
    },
    downloads_video_cancel: (a) => { data.downloads_list = data.downloads_list.filter((d) => d.status !== "ask" || d.files[0].uris[0].uri !== a.url); pull(); },
    downloads_grab: async (a) => {
      await wait(800);
      const found = a.input.match(/(https?:\/\/|magnet:)\S+/g) ?? [], one = found.length === 1 && found[0] === a.input.trim();
      const kind = (u) => (/\.(mp4|mkv|webm)$/i.test(u) ? "video" : /\.(zip|rar|7z)$/i.test(u) ? "arşiv" : /\.(png|jpe?g|webp)$/i.test(u) ? "resim" : "belge");
      const list = one ? [l("sunum.pdf", "slides.pdf"), l("fotoğraflar.zip", "photos.zip"), l("tanıtım.mp4", "intro.mp4"), l("kapak.jpg", "cover.jpg")].map((f) => `${new URL(found[0]).origin}/${f}`) : found;
      if (!list.length) throw l("Bağlantı bulunamadı", "No links found");
      return list.map((url) => ({ url, name: decodeURIComponent(url.split("/").pop()) || url, kind: kind(url) }));
    },
    downloads_gallery: (a) => queue(l("galeri.zip", "gallery.zip"), a.url),
    downloads_queue_set: (a) => { data.downloads_queue = a.queue; put("downloads_queue"); pull(); },
    downloads_queue_run: (a) => { pull(); for (const d of data.downloads_list) if (/active|waiting|paused/.test(d.status)) { if (a.on) halt(d, "waiting"); else halt(d); } pull(); },
    downloads_prefs_set: (a) => { data.downloads_prefs = a.prefs; put("downloads_prefs"); }, downloads_settings_set: (a) => { pull(); data.downloads_settings = { split: a.split, limitKb: a.limitKb }; put("downloads_settings"); },
    downloads_pair: () => ({ address: "https://192.168.1.20:17217", code: String(100000 + ((time() * 7) % 899999)).slice(0, 6) }),
    downloads_browser_set: (a) => { data.downloads_browser_on = a.on; put("downloads_browser_on"); },
    downloads_phone_on: () => pages.phone, downloads_phone_set: (a) => (pages.phone = a.on ? "https://192.168.1.20:17217" : null),
    engine_state: () => ({ installed: true, percent: null, error: "" }),
    downloads_open_engine: () => card(l("Gelişmiş ayarlar", "Advanced settings"), l("Kurulu Portik indirme motorunun kendi penceresini açar.", "The installed Portik opens the download engine's own window.")),
    downloads_dir: () => "C:\\Downloads",
    open_download: (a) => card(a.path.split("\\").pop(), a.reveal ? l("Kurulu Portik dosyayı klasöründe gösterir.", "The installed Portik shows the file in its folder.") : l("Kurulu Portik dosyayı açar.", "The installed Portik opens the file.")),
  };

  // The widgets on the desktop: the dock keeps the list, the page puts them there.
  const CARD = { weather: [320, 200], system: [450, 270], music: [380, 236], clock: [230, 120], calendar: [270, 270], note: [250, 210], timer: [230, 140], todo: [260, 250], agent: [270, 120], claude: [300, 250], markets: [270, 215], docker: [300, 190], processes: [300, 200], audio: [280, 230], game: [300, 190], shazam: [280, 250] };
  let stopped = false;
  const PRICES = { "gold:gram": { price: 4812.35, currency: "TRY", change: null }, "gold:oz": { price: 3489.2, currency: "USD", change: 0.6 }, "silver:gram": { price: 55.4, currency: "TRY", change: null }, "silver:oz": { price: 40.2, currency: "USD", change: null }, "fx:USD": { price: 44.1, currency: "TRY", change: null }, "fx:EUR": { price: 51.28, currency: "TRY", change: null }, "fx:GBP": { price: 58.8, currency: "TRY", change: null }, "fx:CHF": { price: 55.13, currency: "TRY", change: null }, "coin:bitcoin": { price: 118250, currency: "USD", change: -2.4 }, "coin:ethereum": { price: 4310, currency: "USD", change: 2.1 } };
  let markets = { items: [["gold:gram", "Gram altın"], ["fx:USD", "USD / TRY"], ["fx:EUR", "EUR / TRY"], ["coin:bitcoin", "Bitcoin"], ["coin:ethereum", "Ethereum"]].map(([id, name]) => ({ id, name })), alerts: [] };
  const USAGE = {
    openrouter: { reports: true, balance: [{ amount: 12.4, currency: "USD" }], spent_today: 0.18, spent_month: 3.75, meters: [], error: null },
    deepl: { reports: true, balance: [], spent_today: null, spent_month: null, meters: [{ kind: "characters", model: null, used: 182400, limit: 500000, resets_at_ms: NOW + 12 * DAY }], error: null },
  };
  const connect = (list, key, on) => { for (const x of data[list]) if (key(x)) Object.assign(x, on(x)); put(list); };
  /** The phone that scans the code in the notch: here one comes by itself. The code opens this website. */
  const CODE = "jut8f a669t ejyvx ej68t ejucd a5g75 jvfy7 2i9s ipxvo jqx8h 3x6gn g2j6q ec6vf 7trrd ai0mf 9s36a ejbp4 278b jvql7 a6r6i ekyk9 eivy7 ekb9t a74pm jw06b".split(" ").map((row) => parseInt(row, 36).toString(2).padStart(25, "0"));
  const PHONE_QR = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${CODE.length + 8} ${CODE.length + 8}" shape-rendering="crispEdges"><path fill="#fff" d="M-4-4h99v99h-99z"/><path d="${CODE.flatMap((row, y) => [...row].map((on, x) => (on === "1" ? `M${x} ${y}h1v1h-1z` : ""))).join("")}"/></svg>`)}`;
  const phoneNow = (next) => { data.phone_state = next && { qr: PHONE_QR, phone: null, panel: null, sent: [], got: [], input: false, ...data.phone_state, ...next }; put("phone_state"); };
  const send = (names) => phoneNow({ sent: [...data.phone_state.sent, ...names.map((name) => ({ id: id++, name, path: null }))] });
  // Another computer's file and real keys have no place on a web page
  const sample = () => { throw l("Bu sayfa bir örnek: kurulu Portik'te dene.", "This page is a sample: try it in the installed Portik."); };
  /** What a file can become (converter.rs). */
  const INTO = { picture: ["pdf", "jpg", "png", "webp", "ico", "gif", "bmp", "tiff"], video: ["mp4", "mkv", "webm", "mov", "gif", "mp3", "m4a", "wav", "flac", "opus"], document: ["pdf", "docx", "odt", "rtf", "txt"] };
  const FILES = [[l("tatil.heic", "holiday.heic"), 3.1, "picture"], [l("kapak.png", "cover.png"), 1.4, "picture"], [l("tanıtım.mov", "intro.mov"), 86, "video"], [l("sözleşme.docx", "contract.docx"), 0.2, "document"]];
  const does = {
    ...downloads,
    get_media_info: media,
    media_play_pause: () => moved(here(), { playing: !me().playing }),
    media_next: () => skip(1), media_previous: () => skip(-1), media_seek: (a) => moved(a.positionMs),
    app_media_control: (a) => (/next/.test(a?.action) ? skip(1) : /prev/.test(a?.action) ? skip(-1) : does.media_play_pause()),
    get_app_media_sessions: () => [{ app_id: "music.exe", title: SONGS[me().song].title, artist: SONGS[me().song].artist, is_playing: me().playing }],
    open_media_source_app: () => shown(data.__apps.find((a) => a.id === "music")),
    translate_lines: () => LINES.map((x) => x.tr),
    recognize_song: async () => { await wait(2500); const s = SONGS[me().song]; return { title: s.title, artist: s.artist, cover: s.artwork[0], url: null }; },
    set_night_light: (a) => { data.get_night_light = a.on; put("get_night_light"); },
    file_search: (a) => [[l("tatil planı.docx", "holiday plan.docx"), false], [l("tatil fotoğrafları", "holiday photos"), true], [l("fatura.pdf", "invoice.pdf"), false]]
      .filter(([name]) => name.toLocaleLowerCase().includes(a.query.trim().toLocaleLowerCase())).map(([name, folder]) => ({ name, path: `C:\\${l("Belgeler", "Documents")}\\${name}`, folder })),
    file_open: windows("Dosya", "File"),
    get_volume_state: () => me().volume, set_volume: (a) => { loud({ volume: a.volume, is_muted: false }); ding(a.volume); }, toggle_mute: () => loud({ is_muted: !me().volume.is_muted }),
    set_app_volume: (a) => connect("get_audio_sessions", (s) => s.pid === a.pid, () => ({ volume: a.volume, is_muted: false })), set_app_mute: (a) => connect("get_audio_sessions", (s) => s.pid === a.pid, () => ({ is_muted: a.muted })),
    set_default_audio_device: (a) => connect("get_audio_devices", () => true, (d) => ({ is_default: d.id === a.id })),
    get_brightness: () => me().brightness, set_brightness: (a) => { me().brightness = a.brightness; put("live"); },
    get_wifi_status: () => ({ enabled: me().wifi, connected: me().wifi, name: me().wifi ? l("Ev ağı", "Home") : null }), set_wifi_state: (a) => { me().wifi = Object.values(a)[0]; put("live"); },
    get_bluetooth_state: () => me().bluetooth, set_bluetooth_state: (a) => { me().bluetooth = Object.values(a)[0]; put("live"); },
    wifi_connect: async (a) => { await wait(900); connect("wifi_scan", () => true, (n) => ({ connected: n.ssid === a.ssid, known: n.known || n.ssid === a.ssid })); },
    wifi_disconnect: () => connect("wifi_scan", () => true, () => ({ connected: false })), wifi_forget: (a) => connect("wifi_scan", (n) => n.ssid === a.ssid, () => ({ known: false, connected: false })),
    bluetooth_set_connected: async (a) => { await wait(700); connect("bluetooth_devices", (d) => d.id === a.id, () => ({ connected: a.connected, battery: a.connected ? 80 : null })); return true; },
    bluetooth_unpair: (a) => { data.bluetooth_devices = data.bluetooth_devices.filter((d) => d.id !== a.id); put("bluetooth_devices"); },
    bluetooth_add_device: windows("Bluetooth cihazı ekle", "Add a Bluetooth device"),
    open_wifi_settings: windows("Wi-Fi ayarları", "Wi-Fi settings"), open_ethernet_settings: windows("Ağ ayarları", "Network settings"), open_bluetooth_settings: windows("Bluetooth ayarları", "Bluetooth settings"), open_sound_settings: windows("Ses ayarları", "Sound settings"),
    open_battery_saver_settings: windows("Pil ayarları", "Battery settings"), open_notification_center: windows("Bildirim merkezi", "Notification centre"), open_tray_window: windows("Gizli simgeler", "Hidden icons"), open_tray_from_button: windows("Gizli simgeler", "Hidden icons"),
    open_log_folder: windows("Günlük klasörü", "Log folder"), open_dock_extra: (a) => windows(a.target === "recycle" ? "Çöp kutusu" : `${a.target}: sürücüsü`, a.target === "recycle" ? "Recycle Bin" : `Drive ${a.target}:`)(),
    power_action: (a) => card({ lock: l("Kilitle", "Lock"), sleep: l("Uyku", "Sleep"), shutdown: l("Bilgisayarı kapat", "Shut down"), restart: l("Yeniden başlat", "Restart") }[a.kind], l("Kurulu Portik'te bilgisayarın bunu yapar. Bu sayfada bir şey olmaz.", "With Portik installed your computer does this. Nothing happens on this page.")),
    keep_awake: (a) => { if (a?.on != null) { data.keep_awake = a.on; put("keep_awake"); } return data.keep_awake; },
    empty_recycle_bin: () => { data.recycle_bin_count = 0; put("recycle_bin_count"); toast(l("Çöp kutusu", "Recycle Bin"), l("Boşaltıldı", "Emptied")); },
    pointer_over_notch: (a) => {
      const box = a?.area ?? document.querySelector(".portik").getBoundingClientRect();
      return !!pointer && pointer[0] >= box.x && pointer[0] <= box.x + box.width && pointer[1] >= 0 && pointer[1] <= box.y + box.height;
    },
    get_virtual_desktops: () => data.desktops, switch_virtual_desktop: (a) => { data.desktops.current = a.target; put("desktops"); say({ desktop: true }); }, new_virtual_desktop: () => { data.desktops = { count: data.desktops.count + 1, current: data.desktops.count }; put("desktops"); say({ desktop: true }); },
    show_desktop: () => say({ desktop: true }),
    get_dock_mode_for_window: () => data.modes.dock, get_notch_mode_for_window: () => data.modes.notch,
    set_dock_mode_for_window: (a) => { data.modes.dock = a.mode; put("modes"); }, set_notch_mode_for_window: (a) => { data.modes.notch = a.mode; put("modes"); },
    get_widgets: () => data.widgets, get_widget_page: () => widgetPage,
    markets_get: () => ({ config: markets, quotes: markets.items.map((i) => ({ id: i.id, ...(PRICES[i.id] ?? { price: 0.15, currency: "USD", change: 1.2 }) })) }),
    markets_save: (a) => { markets = a.config; }, markets_search: () => [{ id: "coin:solana", name: "Solana", symbol: "SOL" }],
    set_widget_page: (a) => { widgetPage = a.page; say({ widgetPage }); },
    add_widget: (a) => {
      const w = { id: `w${time()}`, kind: a.kind, page: widgetPage };
      data.widgets.push(w);
      put("widgets");
      say({ widget: { ...w, w: CARD[a.kind][0], h: CARD[a.kind][1] } });
      return w;
    },
    remove_widget: (a) => { data.widgets = data.widgets.filter((w) => w.id !== a.id); put("widgets"); say({ unwidget: a.id }); },
    set_widget_size: (a) => { say({ size: [a.w, a.h] }); emit("widget-size", { id: a.id, w: a.w, h: a.h }); },
    shelf_thumbnail: (a) => {
      const [bg, kind] = /pdf$/.test(a.path) ? ["%23d9534f", "PDF"] : ["%23d9a441", "ZIP"];
      return `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96'><path d='M22 8h36l18 18v62H22z' fill='%23eef1f4'/><path d='M58 8l18 18H58z' fill='%23c3cbd3'/><rect x='14' y='50' width='52' height='24' rx='5' fill='${bg}'/><text x='40' y='67' font-family='sans-serif' font-size='15' font-weight='700' text-anchor='middle' fill='white'>${kind}</text></svg>`;
    },
    shelf_open: windows("Dosya", "File"), shelf_prune: (a) => a.paths,
    get_app_icon: (a) => data.__apps.find((x) => x.path === a.path)?.icon ?? null,
    get_active_windows: () => programs().filter((x) => x.is_running), get_installed_apps: programs, load_pinned_apps: () => programs().filter((a) => a.is_pinned).sort((a, b) => data.pinned.indexOf(a.id) - data.pinned.indexOf(b.id)),
    save_pinned_apps: (a) => { data.pinned = a.apps.map((x) => x.id ?? data.__apps.find((y) => y.path === x.path)?.id).filter(Boolean); say({ share: { pinned: data.pinned } }); },
    open_app: (a) => {
      if (a.appName === "search") return open("search");
      if (a.appName === "start") return card(l("Başlat menüsü", "Start menu"), l("Bu düğme Windows'un kendi Başlat menüsünü açar.", "This button opens Windows' own Start menu."));
      if (a.appName === "taskview") return card(l("Görev görünümü", "Task view"), l("Bu düğme açık pencerelerini yan yana gösterir.", "This button shows your open windows side by side."));
      const app = data.__apps.find((x) => x.path === a.appName);
      if (!app) return a.appName.startsWith("shell:Recycle") ? windows("Çöp kutusu", "Recycle Bin")() : card(a.appName.split("\\").pop(), l("Kurulu Portik bunu bilgisayarında açar.", "The installed Portik opens this on your computer."));
      if (!data.running[app.id].length) start(app);
      if (name === "search") say({ close: true });
      shown(app);
    },
    jump_list: (a) => {
      const item = (name, document) => ({ name, path: "", args: "", dir: "", document }), id = data.__apps.find((x) => x.path === a.path)?.id;
      const recent = { code: ["portik", l("web-sitesi", "website")], files: [l("İndirilenler", "Downloads"), l("Belgeler", "Documents")], notes: [l("Alışveriş", "Shopping"), l("Fikirler", "Ideas")], photos: [l("tatil.jpg", "holiday.jpg")] }[id];
      const tasks = { browser: [l("Yeni pencere", "New window"), l("Yeni gizli pencere", "New private window")], mail: [l("Yeni posta", "New mail")] }[id];
      return [recent && { kind: "recent", title: "", items: recent.map((n) => item(n, true)) }, tasks && { kind: "tasks", title: "", items: tasks.map((n) => item(n, false)) }].filter(Boolean);
    },
    jump_list_open: (a) => { const app = data.__apps.find((x) => x.path === a.appPath); if (app) card(a.item.name, l("Kurulu Portik bunu kendi uygulamasında açar.", "The installed Portik opens this in its app."), app.icon); },
    launch_new_instance: (a) => { const app = data.__apps.find((x) => x.path === a.appPath); if (app) { start(app); shown(app); } },
    focus_window: (a) => { const app = byWindow(a.hwnd); if (app) shown(app); }, focus_app_windows: (a) => does.focus_window({ hwnd: a.hwnds[0] }),
    close_window: (a) => end([a.hwnd]), end_task: (a) => end(a.allHwnds ?? [a.hwnd]), kill_process: () => null, port_kill: (a) => { data.port_list = data.port_list.filter((p) => p.pid !== a.pid || p.port !== a.port); put("port_list"); },
    pick_program: () => { const a = data.__apps.find((x) => !data.pinned.includes(x.id)); return a ? [a.name, a.path] : null; },
    set_custom_icon: (a) => { data.get_custom_icons[a.cacheKey] = a.iconData; return a.iconData; },
    file_holders: () => [{ pid: 4312, name: l("Kod düzenleyici", "Code editor"), exe: "C:\\Apps\\code.exe" }],
    layout_save: (a) => { data.layout_list = [...data.layout_list.filter((x) => x.name !== a.name), { name: a.name, windows: programs().filter((x) => x.is_running).length, screens: 1, auto: false }]; put("layout_list"); return data.layout_list; },
    layout_delete: (a) => { data.layout_list = data.layout_list.filter((x) => x.name !== a.name); put("layout_list"); return data.layout_list; },
    layout_apply: (a) => { const n = data.layout_list.find((x) => x.name === a.name)?.windows ?? 0; return [n, n]; },
    layout_auto: (a) => { data.layout_list = data.layout_list.map((x) => x.name === a.name ? { ...x, auto: a.on } : x); put("layout_list"); return data.layout_list; },
    get_system_metrics: () => { const k = tick++; return { ...data.get_system_metrics, cpu: 23 + Math.round(14 * Math.sin(k / 2) + ((k * 7) % 5)), gpu: 18 + Math.round(10 * Math.sin(k / 3 + 1)), ram: 47 + Math.round(3 * Math.sin(k / 5)), net_down: 8.4 * MB * (1 + 0.6 * Math.sin(k / 1.7)) }; },
    trim_memory: async (a) => { await wait(500); const rows = data.monitor_top.ram.filter((r) => !a.name || r.name === a.name), freed = rows.reduce((n, r) => n + r.ram_mb * 0.3, 0); for (const r of rows) r.ram_mb = Math.round(r.ram_mb * 0.7); put("monitor_top"); return Math.round(freed); },
    cleanup_scan: async () => { await wait(500); return data.cleanup_scan; },
    // Disk: a made-up C: drive and a few files that are there twice. A scan takes a moment, as a small one does.
    disk_drives: () => data.disk_drives,
    disk_scan: (a) => { data.disk_job = { root: a.root, from: time() }; },
    disk_state: () => {
      const job = data.disk_job, part = job && !opt.now ? Math.min(1, (time() - job.from) / 1500) : 1;
      const at = (part < 1 ? "running" : "done"), all = data.disk_tree[0];
      return job ? { phase: at, root: job.root, files: Math.round(sizeOf(all).files * part), bytes: Math.round(sizeOf(all).bytes * part), skipped: at === "done" ? 3 : 0, error: "" } : { phase: "idle", root: "", files: 0, bytes: 0, skipped: 0, error: "" };
    },
    disk_cancel: () => { data.disk_job = null; },
    disk_level: ({ id }) => {
      const node = data.disk_tree[id], crumbs = [];
      for (let i = id; i !== null; i = data.disk_tree[i].parent) crumbs.unshift({ id: i, name: data.disk_tree[i].name });
      const entries = [
        ...data.disk_tree.map((f, folder) => ({ f, folder })).filter(({ f }) => f.parent === id && !f.gone).map(({ f, folder }) => ({ folder, name: f.name, ...sizeOf(f), locked: f.locked, rest: 0 })),
        ...node.files.map(([name, bytes, locked]) => ({ folder: null, name, bytes, files: 1, locked: !!locked, rest: 0 })),
      ].sort((a, b) => b.bytes - a.bytes);
      return { id, name: node.name, path: crumbs.map((c) => c.name).join("\\"), ...sizeOf(node), locked: node.locked, crumbs, entries };
    },
    disk_recycle: async ({ id, names }) => {
      await wait(700);
      const node = data.disk_tree[id], gone = does.disk_level({ id }).entries.filter((e) => names.includes(e.name) && !e.locked);
      node.files = node.files.filter(([name]) => !names.includes(name));
      for (const e of gone) if (e.folder !== null) data.disk_tree[e.folder].gone = true;
      return { count: gone.length, bytes: gone.reduce((n, e) => n + e.bytes, 0), failed: [] };
    },
    disk_reveal: windows("Klasör", "Folder"),
    disk_health: async () => { await wait(400); return data.disk_health; },
    copies_scan: (a) => { data.copies_job = { root: a.root ?? "C:\\Users\\Deniz", from: time() }; },
    copies_state: () => {
      const job = data.copies_job, part = job && !opt.now ? Math.min(1, (time() - job.from) / 2000) : 1, total = 3.2 * GB;
      if (!job) return { phase: "idle", root: "", files: 0, done: 0, total: 0, error: "" };
      return { phase: part < 0.3 ? "listing" : part < 1 ? "comparing" : "done", root: job.root, files: Math.round(48213 * Math.min(1, part / 0.3)), done: Math.round(total * Math.max(0, part - 0.3) / 0.7), total, error: "" };
    },
    copies_cancel: () => { data.copies_job = null; },
    copies_list: () => ({ groups: data.copies, waste: data.copies.reduce((n, g) => n + (g.files.length - 1) * g.bytes, 0), more: 0 }),
    copies_recycle: async ({ picks }) => {
      await wait(700);
      let count = 0, bytes = 0;
      data.copies = data.copies.map((g) => {
        const files = g.files.filter((f) => !picks.some(([group, file]) => group === g.id && file === f.id));
        count += g.files.length - files.length;
        bytes += (g.files.length - files.length) * g.bytes;
        return { ...g, files };
      }).filter((g) => g.files.length > 1);
      return { count, bytes, failed: [] };
    },
    copies_reveal: windows("Klasör", "Folder"),
    cleanup_run: async (a) => { await wait(900); const c = data.cleanup_scan.find((x) => x.id === a.id), b = c.bytes; c.bytes = 0; put("cleanup_scan"); return b; },
    startup_set: (a) => { data.startup_list.find((x) => x.id === a.id).on = a.on; put("startup_list"); },
    program_uninstall: async (a) => { await wait(900); data.programs_list = data.programs_list.filter((x) => x.id !== a.id); put("programs_list"); return true; },
    program_icon: (a) => data.__apps.find((x) => x.id === a.icon)?.icon ?? null,
    input_stats_enable: (a) => { data.input_stats.enabled = a.on; put("input_stats"); },
    // Clipboard
    clip_list: (a) => {
      const q = (a?.query ?? "").toLocaleLowerCase(), f = a?.filter ?? "";
      return { ...clips(), items: clips().items.filter((i) => `${i.text} ${i.ocr}`.toLocaleLowerCase().includes(q) && (!f || f === i.kind || (f === "pinned" && i.pinned) || f === `folder:${i.folder}`)) };
    },
    get_clipboard_history: () => (data.clip_current ? [data.clip_current, ...data.get_clipboard_history.filter((t) => t !== data.clip_current)] : data.get_clipboard_history),
    clip_text: (a) => clipOf(a)?.text ?? "", clip_thumb: (a) => data.thumbs[a.id] ?? data.clip_thumb,
    clip_pin: (a) => { clipOf(a).pinned = !clipOf(a).pinned; put("clip_list"); },
    clip_file: (a) => { clipOf(a).folder = a.folder; if (a.folder && !clips().folders.includes(a.folder)) clips().folders.push(a.folder); put("clip_list"); },
    clip_delete: (a) => { clips().items = clips().items.filter((x) => x.id !== a.id); clips().total--; put("clip_list"); },
    clear_clipboard_history: () => { clips().items = clips().items.filter((x) => x.pinned); clips().total = clips().items.length; put("clip_list"); },
    clip_pause: (a) => { clips().paused = a.on; put("clip_list"); },
    // The assistant that asked for permission goes on, then finishes.
    agent_answer: (a) => {
      const who = { name: "Claude Code", project: l("web-sitesi", "website"), ask: null };
      if (a.allow) agentLater = setTimeout(() => emit("agent-activity", { ...who, state: "done" }), 4000);
      else emit("agent-activity", { ...who, state: "done" });
    },
    focus_agent_window: windows("Terminal", "Terminal"),
    copy_to_clipboard: (a) => { copy(a.text); if (name === "search") { say({ close: true }); toast(l("Pano", "Clipboard"), l("Kopyalandı", "Copied"), a.text); } return true; }, copy_secret: (a) => { navigator.clipboard?.writeText(a.text).catch(() => {}); return true; },
    clip_paste: (a) => { const i = clipOf(a); data.clip_current = i?.text ?? ""; paste(i?.text || l("Resim", "Picture")); }, clip_paste_text: (a) => paste(a.text), snippet_paste: (a) => paste(a.text),
    qr_show: (a) => { say({ close: true, card: { title: l("Telefonunla okut", "Scan with your phone"), text: a.text, qr: true } }); },
    // Sharing
    share_clip: (a) => share(clipOf(a)?.text.split(/[\\\n]/).pop() || "portik.png", 0.6 * MB, a.days), share_pick: (a) => { say({ close: true }); share(l("ornek-dosya.pdf", "sample-file.pdf"), 1.8 * MB, a.days); },
    share_delete: (a) => { data.share_list = data.share_list.filter((s) => s.url !== a.link); put("share_list"); toast(l("Paylaşım", "Sharing"), l("Paylaşım silindi", "Share deleted")); }, share_image: () => { throw "no picture"; },
    // To-dos, timers and the calendar
    todo_add: (a) => { data.todo_list.push({ id: `n${time()}`, text: a.text, done: false, due: a.due ?? null, time: a.time ?? undefined, repeat: a.repeat ?? undefined, createdAt: time() }); put("todo_list"); },
    todo_set_done: (a) => {
      const x = data.todo_list.find((t) => t.id === a.id);
      // A ticked repeating task moves to its next day, as in Portik.
      if (a.done && x.repeat && x.due !== null) {
        const d = new Date(x.due), step = { daily: 1, weekdays: d.getDay() === 5 ? 3 : d.getDay() === 6 ? 2 : 1, weekly: 7 }[x.repeat];
        if (step) d.setDate(d.getDate() + step);
        else {
          // The last day of a shorter month rather than a jump into the next one.
          const day = d.getDate();
          d.setDate(1);
          d.setMonth(d.getMonth() + (x.repeat === "monthly" ? 1 : 12));
          d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
        }
        x.due = d.getTime();
      } else x.done = a.done;
      put("todo_list");
    },
    todo_delete: (a) => { data.todo_list = data.todo_list.filter((x) => x.id !== a.id); put("todo_list"); },
    todo_clear_done: () => { data.todo_list = data.todo_list.filter((x) => !x.done); put("todo_list"); },
    timer_add: (a) => { data.timer_list.push({ id: time(), at: a.at, label: a.label ?? "" }); put("timer_list"); if (name === "search") say({ close: true }); toast(l("Zamanlayıcı", "Timer"), a.label || l("Kuruldu", "Set"), new Date(a.at).toLocaleTimeString(tr ? "tr-TR" : "en-GB", { hour: "2-digit", minute: "2-digit" })); },
    timer_cancel: (a) => { data.timer_list = data.timer_list.filter((t) => t.id !== a.id); put("timer_list"); },
    caldav_sync_now: async () => { await wait(800); data.caldav_get_cache.syncedAt = time(); put("caldav_get_cache"); },
    local_event_save: (a) => {
      const c = data.caldav_get_cache, uid = a.event.id ? (String(a.event.id).startsWith("local:") ? a.event.id : `local:${a.event.id}`) : `local:${time()}`;
      if (!a.event.title.trim()) throw l("Bir başlık yaz", "Write a title");
      data.caldav_get_cache = { ...c, events: [...c.events.filter((e) => e.uid !== uid), { uid, calendar: l("Yerel", "Local"), color: "#f0b535", title: a.event.title, location: a.event.location || null, allDay: a.event.allDay, start: a.event.start, end: a.event.end }] };
      put("caldav_get_cache");
    },
    local_event_delete: (a) => { const c = data.caldav_get_cache; data.caldav_get_cache = { ...c, events: c.events.filter((e) => e.uid !== a.id && e.uid !== `local:${a.id}`) }; put("caldav_get_cache"); },
    // Asking and translating
    translate_to: (a) => translate(a.text), translate_text: (a) => translate(a.text), shot_translate: () => l("Mart raporu. Haftalık ziyaretler.", "March report. Visits per week."),
    // `ask_opencode` and `ask_models` belong to versions up to 1.0.2
    ask_opencode: () => ({ text: l("Bu sayfadaki çentik bir örnek. Kurulu Portik'te cevabı seçtiğin yapay zeka modeli verir.", "The notch on this page is a sample. In the installed Portik the AI model you chose answers."), session: "" }),
    ask: () => ({ text: l("Bu sayfadaki çentik bir örnek. Kurulu Portik'te cevabı seçtiğin yapay zeka modeli verir.", "The notch on this page is a sample. In the installed Portik the AI model you chose answers."), session: "" }),
    ai_status: () => ({ ask: { provider: "gemini", model: "gemini-3.8-flash" }, translate: "ask", translate_model: "", ready: ["gemini"], custom_url: null, cloudflare: null }),
    ai_models: () => [{ id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", images: null }],
    // Nobody should type a real key into a web page
    ai_connect: () => { throw l("Bu sayfa bir örnek: anahtarını buraya yazma, kurulu Portik'e gir.", "This page is a sample: don't type your key here, enter it in the installed Portik."); },
    cloudflare_setup: () => { throw l("Bu sayfa bir örnek: anahtarını buraya yazma, kurulu Portik'e gir.", "This page is a sample: don't type your key here, enter it in the installed Portik."); },
    ai_forget: () => null, chat_connect: sample, chat_forget: () => null,
    // The phone
    phone_start: () => {
      if (data.phone_state?.phone) return;
      phoneNow({});
      setTimeout(() => { if (data.phone_state && !data.phone_state.phone) phoneNow({ phone: { name: data.phone_state.panel ? l("İkinci telefon", "Second phone") : l("Telefonum", "My phone"), code: "4 8 2", allowed: false } }); }, 4000);
    },
    phone_answer: (a) => phoneNow({ phone: a.allow ? { ...data.phone_state.phone, allowed: true } : null }),
    phone_stop: () => phoneNow(data.phone_state?.panel ? { phone: null } : null),
    phone_keep: () => phoneNow({ panel: data.phone_state.phone, phone: null }), phone_forget: () => phoneNow(null), phone_input: (a) => phoneNow({ input: a.on }),
    phone_send_text: (a) => send([a.text.slice(0, 40)]), phone_send_files: (a) => send(a.paths.map((p) => p.split("\\").pop())),
    phone_take_back: (a) => phoneNow({ sent: data.phone_state.sent.filter((i) => i.id !== a.id) }),
    // The converter
    converter_open: () => open("converter"), converter_take: () => FILES.map(([name]) => `C:\\Files\\${name}`),
    converter_look: (a) => a.paths.map((path) => { const [name, mb, kind] = FILES.find(([f]) => path.endsWith(f)) ?? FILES[0]; return { path, name, bytes: Math.round(mb * MB), kind, targets: INTO[kind], note: "" }; }),
    converter_run: async (a) => {
      stopped = false;
      for (let p = 10; p <= 100; p += 15) { await wait(220); if (stopped) throw ""; for (const path of a.paths) emit("converter-progress", [path, p]); }
      return a.paths[0].replace(/\.\w+$/, `.${a.target}`);
    },
    converter_cancel: () => { stopped = true; }, converter_reveal: windows("Klasör", "Folder"),
    shelf_convert: async (a) => { await wait(900); return { paths: a.paths.map((p) => p.replace(/\.\w+$/, `.${a.target}`)), failed: [] }; },
    // Moving to another computer
    transfer_save: async () => { await wait(600); return true; }, transfer_pick: sample, transfer_unlock: sample, transfer_apply: sample, transfer_undo: sample,
    // The other services count only what Portik itself asked them: little, from one model.
    usage_stats: ({ provider }) => {
      const all = data.usage_stats, part = (b) => ({ ...b, input: Math.round(b.input / 40), output: Math.round(b.output / 40), cache_write: 0, cache_read: 0 });
      if (provider === "all" || provider === "claude-code") return all;
      const buckets = all.buckets.map(part), sum = (k) => buckets.reduce((n, b) => n + b[k], 0), input = sum("input"), output = sum("output");
      return { ...all, sessions: 0, messages: 18, sources: [{ id: provider, tokens: input + output }], models: [{ name: provider, input, output, cache_write: 0, cache_read: 0, messages: 18 }], buckets };
    },
    usage_account: (a) => USAGE[a.provider] ?? { reports: false, balance: [], spent_today: null, spent_month: null, meters: [], error: null },
    tray_click: (a) => { const t = data.tray_list.find((x) => x.id === a.id); card(t.name, l("Kurulu Portik tıklamayı bu programa iletir.", "The installed Portik passes the click on to this program.")); },
    notch_fill: (a) => fill(a), notch_ask: (a) => everyone("notch-ask", a.tab), translate_open: (a) => { say({ close: true }); fill({ tab: "translate", kind: "source", text: a.text }); },
    // Screenshots and recording
    shot_frame: () => screenshot(l(["Mart raporu", "Haftalık ziyaretler", "Yeni sayfa yayında", "Ziyaret %20 arttı", "Hazırlayan: A. Yılmaz", ["1. hf", "2. hf", "3. hf", "4. hf", "5. hf"]], ["March report", "Visits per week", "The new page is live", "Visits are up 20%", "Prepared by A. Taylor", ["Wk 1", "Wk 2", "Wk 3", "Wk 4", "Wk 5"]])),
    shot_mode: () => opt.mode || "shot",
    shot_color: (a) => { copy(a.hex); toast(l("Ekran görüntüsü", "Screenshot"), l("Renk kopyalandı", "Colour copied"), a.hex); },
    shot_done: (bytes, options) => {
      const { to, days } = options?.headers ?? {}, SHOT = l("Ekran görüntüsü", "Screenshot");
      say({ close: true });
      if (!to) return;
      if (to === "text") { copy(l("Mart raporu\nHaftalık ziyaretler\nYeni sayfa yayında\nZiyaret %20 arttı", "March report\nVisits per week\nThe new page is live\nVisits are up 20%")); return toast(SHOT, l("Yazı kopyalandı", "Text copied")); }
      if (to === "qr") return toast(SHOT, l("Bu alanda QR kodu yok", "No QR code in this area"));
      if (to === "link") return share(l("ekran-goruntusu.png", "screenshot.png"), bytes?.length ?? MB, Number(days));
      const blob = new Blob([bytes], { type: "image/png" }), read = new FileReader();
      read.onload = () => {
        const n = time();
        data.thumbs[n] = read.result;
        put("thumbs");
        if (to === "copy") { try { navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]).catch(() => {}); } catch { /* the browser said no */ } }
        if (to !== "save") copy("", { id: n, kind: "image", width: 1280, height: 720 });
        if (to === "pin") return say({ card: { picture: read.result } });
        toast(SHOT, to === "save" ? l("Kaydedildi", "Saved") : l("Kopyalandı", "Copied"), to === "save" ? l("Resimler klasöründe", "In your Pictures folder") : l("Pano geçmişinde de duruyor", "It is in the clipboard history too"));
      };
      read.readAsDataURL(blob);
    },
    record_start: () => { data.rec = { from: time(), seconds: 0, file: null, error: null, size: 0 }; put("rec"); say({ record: true }); },
    record_status: () => { const r = (data.rec ??= { from: time(), seconds: 0, file: null, error: null, size: 0 }); if (!r.file) r.seconds = Math.round((time() - r.from) / 1000); return r; },
    record_stop: () => { Object.assign(does.record_status(), { file: "C:\\Videos\\portik.mp4", size: 4.2 * MB }); put("rec"); toast(l("Ekran kaydı", "Screen recording"), l("Kayıt bitti", "Recording finished"), "portik.mp4"); },
    record_close: () => say({ close: true }), record_reveal: () => card("portik.mp4", l("Kurulu Portik dosyayı klasöründe gösterir.", "The installed Portik shows the file in its folder.")), record_share: (a) => share("portik.mp4", 4.2 * MB, a.days),
    // Settings
    load_settings: () => (opt.now ? {} : { "portik-last-version": version, ...Object.fromEntries(changed) }),
    save_setting: (a) => {
      const v = typeof a.value === "string" ? a.value : JSON.stringify(a.value);
      store.setItem(a.key, v);
      everyone("settings-changed", { key: a.key, value: a.value });
      if (a.key === "portik-dock-mode") { data.modes.dock = v; put("modes"); }
      if (a.key === "portik-notch-mode") { data.modes.notch = v; put("modes"); }
    },
    set_autostart: (a) => { data.get_autostart = a.enabled; put("get_autostart"); }, set_hitbox_logging: (a) => { data.get_hitbox_logging = a.enabled; put("get_hitbox_logging"); },
    export_settings_dialog: async () => { await wait(400); return true; }, import_settings_dialog: () => false,
    restart_portik: () => say({ restart: true }), reset_settings: () => { changed.clear(); say({ forget: true }); },
    quit_portik: () => card(l("Portik'ten çık", "Quit Portik"), l("Kurulu Portik burada kapanır. Bu sayfada açık kalıyor.", "The installed Portik closes here. On this page it stays open.")),
    uninstall_portik: () => { card(l("Kaldır", "Uninstall"), l("Kurulu Portik burada bilgisayardan kaldırılır.", "The installed Portik is removed from the computer here.")); throw l("Bu sayfada kaldırılacak bir şey yok", "There is nothing to uninstall on this page"); },
    install_update: () => null, pick_agent_sound: windows("Ses dosyası seç", "Choose a sound"),
    // Other windows
    clip_open: () => open("clipboard"), downloads_open: () => open("downloads"), open_devtools_window: () => open("devtools"), open_assistant_window: () => open("assistant"),
    open_calendar_window: () => open("calendar"), open_settings_window: () => open("settings"), open_claude_usage_window: () => open("claude-usage"), shot_start: (a) => { if (name === "clipboard" || name === "search") say({ close: true }); open("shot", a?.mode); },
    popup_hide: () => say({ close: true }), clip_hide: () => say({ close: true }),
  };

  let n = 0;
  const label = opt.label || (name === "index" ? "main" : name);
  window.__asked = {};
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  // What the other windows have changed so far. A page that does not answer holds nothing up.
  let known;
  const others = opt.now || parent === window ? null : Promise.race([new Promise((done) => { known = done; }), wait(1500)]);
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label }, currentWebview: { label, windowLabel: label } },
    transformCallback: (f) => { const id = ++n; window[`_${id}`] = f; return id; },
    unregisterCallback() {},
    convertFileSrc: (p) => p,
    invoke: async (cmd, args, options) => {
      if (cmd === "plugin:event|emit" || cmd === "plugin:event|emit_to") return everyone(args.event, args.payload);
      if (cmd === "plugin:event|listen") { (heard[args.event] ??= []).push(args.handler); return ++n; }
      if (cmd.startsWith("plugin:window|") || cmd.startsWith("plugin:webview|")) {
        const what = cmd.split("|")[1];
        if (/^(hide|close|minimize)$/.test(what)) say({ close: true });
        if (/maximize$/.test(what)) say({ grow: true });
        return what === "is_visible" ? true : what === "scale_factor" ? 1 : /_size$/.test(what) ? { width: innerWidth, height: innerHeight } : /_position$/.test(what) ? { x: 0, y: 0 } : null;
      }
      if (cmd === "plugin:opener|open_url") return dismissing ? null : card(l("Tarayıcıda açılır", "Opens in the browser"), String(args.url).slice(0, 120));
      if (cmd === "plugin:app|version") return version;
      if (cmd.startsWith("plugin:dialog|")) return /ask|confirm/.test(cmd) ? true : null;
      await others;
      if (dismissing && /^(open_app|open_download)$/.test(cmd)) return null;
      if (does[cmd]) return structuredClone(await does[cmd](args, options) ?? null);
      if (!(cmd in data)) window.__asked[cmd] = 1;
      return structuredClone(data[cmd] ?? null);
    },
  };

  // ── On the website ──
  // A window that puts the cursor in its field, or shows a line of its list, must not scroll the page it is on.
  const focus = HTMLElement.prototype.focus;
  // One that opened by itself (quiet) doesn't take the keyboard until it is used.
  let quiet = !!opt.quiet;
  addEventListener("pointerdown", () => { quiet = false; }, true);
  HTMLElement.prototype.focus = function (o) { if (!quiet) focus.call(this, { ...o, preventScroll: true }); };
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
  // The notch shows a change of volume or brightness once it knows what they were.
  if (name === "index") setTimeout(() => NEWS.live(), 2500);
  /** Something on the shelf and in the list of notifications, put there without opening the notch. */
  const stock = () => {
    emit("shelf-drag-drop", { label: "", text: l("Toplantı saat 15:00'te", "The meeting is at 15:00") });
    emit("shelf-drag-drop", { label: "", paths: [l("sunum-son.pdf", "slides-final.pdf"), l("fotoğraf-arşivi.zip", "photo-archive.zip")].map((f) => `C:\\Downloads\\${f}`) });
    const focus = kept.get("portik-focus");
    kept.set("portik-focus", "1");
    for (const [app, title, body] of l(
      [["Posta", "Haftalık plan", "Cuma gününe kadar bakabilir misin?"], ["İndirmeler", "sunum-son.pdf", "İndirme bitti"], ["Takvim", "Sunum provası", "Yarın 16:00"]],
      [["Mail", "Weekly plan", "Could you look at it by Friday?"], ["Downloads", "slides-final.pdf", "Download finished"], ["Calendar", "Slide rehearsal", "Tomorrow at 16:00"]],
    )) emit("notification-toast", { app, title, body, icon: null, aumid: "" });
    if (focus === undefined) kept.delete("portik-focus"); else kept.set("portik-focus", focus);
  };

  addEventListener("message", (e) => {
    if (e.source !== parent || !e.data) return;
    if ("pointer" in e.data) pointer = e.data.pointer;
    if (e.data.unwidget) data.widgets = data.widgets.filter((w) => w.id !== e.data.unwidget);
    if (e.data.world) { Object.assign(data, e.data.world); known(); }
    if (e.data.share) { Object.assign(data, e.data.share); for (const k in e.data.share) NEWS[k]?.(); }
    if (e.data.emit) emit(...e.data.emit);
    if (e.data.store) {
      const [k, v] = e.data.store;
      if (v === null) { kept.delete(k); changed.delete(k); } else { kept.set(k, v); changed.set(k, v); }
      dispatchEvent(new StorageEvent("storage", { key: k, newValue: v }));
    }
    if (e.data.dark !== undefined) { dark = e.data.dark; scheme.dispatchEvent(new Event("change")); }
    if (e.data.page !== undefined) { quietAlerts(); showPage(e.data.page); }
    if (e.data.alert) ring(e.data.alert);
    if (e.data.type !== undefined) typeText(e.data.type);
    if (e.data.press) document.querySelector(e.data.press)?.click();
    if (e.data.away) { emit("dock-outside-click"); dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); if (name === "index") hover(false); }
  });
  say({ hello: true });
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
    // A card on the closed notch is not that: its buttons work at once.
    if (el?.contains(e.target) && !el.classList.contains("expanded") && !e.target.closest(".toast-panel")) { e.stopPropagation(); hover(true); }
  }, true);
  // ── The alerts the visitor can ask for, each as Portik itself sends it (reminders.rs, watchers.rs, timers.rs, agent_api.rs) ──
  const notice = (app, title, body, more) => emit("notification-toast", { app, title, body, icon: null, aumid: "", ...more });
  const inUse = (names) => emit("privacy-use", { mic: names, camera: names, location: [], muted: false });
  const soonAt = () => new Date(Date.now() + 10 * MIN).toLocaleTimeString(tr ? "tr-TR" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  const ALERTS = {
    meeting: () => notice(l("Takvim", "Calendar"), l("Haftalık toplantı", "Weekly meeting"), `${soonAt()} · ${l("Toplantı odası 2", "Meeting room 2")}`, { reminder: true, url: "https://meet.example.com/weekly", join: true }),
    code: () => notice(l("Mesajlar", "Messages"), l("Doğrulama kodu", "Verification code"), l("Giriş için doğrulama kodunuz: 482913", "Your sign-in code is 482913"), { aumid: l("Mesajlar", "Messages") }),
    download: () => notice("İndirme", "İndirme bitti", l("sunum-son.pdf", "slides-final.pdf"), { path: `C:\\Downloads\\${l("sunum-son.pdf", "slides-final.pdf")}` }),
    timer: () => notice("Zamanlayıcı", l("Çay", "Tea"), "Süre doldu"),
    privacy: () => {
      const app = l("Görüntülü görüşme", "Video call");
      inUse([app]);
      notice("Gizlilik", "Kamera kullanılıyor", app);
      privacyLater = setTimeout(inUse, 20_000, []); // the dots stay after the card, as long as the program uses them
    },
    offline: () => notice("Ağ", "İnternet bağlantısı koptu", "Bağlantı geri gelince haber vereceğim"),
    agent: () => {
      emit("agent-activity", { state: "needs_input", name: "Claude Code", project: l("web-sitesi", "website"), ask: { id: id++, tool: "Bash", detail: "npm run build" } });
      agentLater = setTimeout(hover, 150, true); // opened, the notch shows the question and its buttons
    },
  };
  let agentLater = 0, privacyLater = 0, alertLater = 0, alerted = false;
  /** Takes back what an earlier alert left: the assistant's question, the privacy dots. */
  function quietAlerts() {
    clearTimeout(alertLater);
    clearTimeout(agentLater);
    clearTimeout(privacyLater);
    if (!alerted) return;
    alerted = false;
    emit("agent-activity", null);
    inUse([]);
  }
  /** One alert at a time: the notch closes, the card that is up goes, then the new one comes. */
  function ring(kind) {
    if (!ALERTS[kind]) return;
    quietAlerts();
    clearInterval(going);
    hover(false);
    alertLater = setTimeout(() => {
      // Portik closes a card on a click, and would also open what it is about: that click opens nothing here.
      dismissing = true;
      document.querySelector(".toast-panel")?.click();
      alertLater = setTimeout(() => { dismissing = false; alerted = true; ALERTS[kind](); }, 150);
    }, 450);
  }
  let dismissing = false;
  /** `icon` is the name of the page's icon: the pages change places when music starts or stops. */
  let going = 0;
  function showPage(icon) {
    // A notification on the closed notch keeps a pointer from opening it; the menu opens it all the same.
    let menu = !!document.querySelector(".toast-panel");
    if (menu) document.querySelector(".portik").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    else hover(true);
    let tries = 0;
    clearInterval(going);
    const go = going = setInterval(() => {
      // The menu lies over the control page until another page was open.
      const other = menu && document.querySelector(`.panel-tab:not(:has(.lucide-${icon}))`);
      if (other) { menu = false; return other.click(); }
      const tab = document.querySelector(`.panel-tab:has(.lucide-${icon})`);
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

  // A window is dragged by its bar and a widget by its background, as Windows would do it.
  if (name !== "index" && name !== "dock") {
    let last = null;
    addEventListener("pointerdown", (e) => {
      if (!e.target.closest("[data-tauri-drag-region]") || e.target.closest("button, input, textarea, select")) return;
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
      if (name === "index" && !opt.now) setTimeout(stock, 300);
      if (opt.page !== undefined) setTimeout(() => showPage(opt.page), 600);
      if (name === "index" || name === "dock") setInterval(outline, 120);
      // The notch and dock slide in, but not while the page is scrolled past them: their picture stays until they are really there.
      const edge = name === "index" || name === "dock";
      const there = () => {
        if (!document.getElementById("root")?.children.length) return;
        if (edge && !drawn().some(([, y, , h]) => y + h > 0 && y < innerHeight)) setTimeout(there, 150);
        else say({ ready: true });
      };
      setTimeout(there, edge ? 900 : 250);
    }, 100);
    // A part that broke leaves an empty window: the page starts it again.
    let empty = 0;
    if (!opt.now && document.getElementById("root")) setInterval(() => { empty = document.getElementById("root")?.children.length ? 0 : empty + 1; if (empty === 3) say({ broken: true }); }, 700);
    // The assistant's widget shows it at work, not an empty card.
    if (name === "widget" && opt.kind === "agent" && opt.id === "d-agent") setTimeout(() => emit("agent-activity", { state: "tool", name: "Claude Code", project: l("web-sitesi", "website"), detail: "Edit · App.tsx" }), 600);
    if (name === "index" || name === "widget") setInterval(() => me().playing && emit("audio-visualization", { frequencies: [0, 1, 2, 3, 4].map((i) => 0.3 + 0.7 * Math.abs(Math.sin(Date.now() / (260 + i * 70) + i))) }), 130);
  });
})();
