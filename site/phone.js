/**
 * Answers the phone's page (src-tauri/src/phone.html) on the website, as phone_server.rs does in the installed Portik.
 * demo.js runs before it: what is pressed here goes to the same sample computer the notch and dock on the page show.
 */
(() => {
  const tr = document.documentElement.lang === "tr", l = (a, b) => (tr ? a : b), MIN = 60_000, HOUR = 60 * MIN;
  const ask = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args), say = (message) => parent.postMessage(message, "*");
  const card = (title, text) => say({ card: { title, text } });
  const at = (day, h, m = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + day, h, m).getTime(); };
  // A phone that is already the panel. Nothing is kept in the visitor's browser.
  localStorage.setItem("portik", "sample"); // demo.js's, which forgets with the page
  Object.defineProperty(window, "sessionStorage", { value: { getItem: () => null, setItem() {}, removeItem() {} } });
  Object.defineProperty(document, "fullscreenEnabled", { value: false });

  // Light or dark as the page around it. The style asks the system, which may say otherwise.
  let dark = new URLSearchParams(location.search).get("dark") === "1";
  let schemes;
  const looks = () => {
    schemes ??= [...document.styleSheets].flatMap((s) => [...s.cssRules]).map((rule) => [rule.media, /prefers-color-scheme: (\w+)/.exec(rule.media?.mediaText)?.[1]]).filter(([, scheme]) => scheme);
    for (const [media, scheme] of schemes) media.mediaText = (scheme === "dark") === dark ? "all" : "not all";
  };

  let focus = false, mic = true, night = false;
  let alerts = l([["Posta", "Haftalık plan", "Cuma gününe kadar bakabilir misin?"], ["Takvim", "Sunum provası", "Yarın 16:00"]], [["Mail", "Weekly plan", "Could you look at it by Friday?"], ["Calendar", "Slide rehearsal", "Tomorrow at 16:00"]])
    .map(([app, title, body], i) => ({ id: i + 1, at: Date.now() - (i * 40 + 6) * MIN, app, title, body }));
  let agents = [
    { state: "needs_input", name: "Claude Code", project: l("web-sitesi", "website"), at: Date.now(), ask: { id: 1, tool: "Bash", detail: "npm run build" } },
    { state: "tool", name: "Codex", project: "portik", detail: "Edit · App.tsx", at: Date.now() - 3 * MIN },
  ];
  const ROOMS = [{ server: l("Deniz Ekibi", "Harbour Team"), channels: [{ id: "a", name: l("Sohbet odası", "Lounge") }, { id: "b", name: l("Haftalık toplantı", "Weekly meeting") }] }];
  const discord = { state: "ok", mute: false, deaf: false, channel: null, people: [], rooms: ROOMS };
  const join = (id) => {
    const channel = ROOMS[0].channels.find((c) => c.id === id);
    discord.channel = channel ? { ...channel, server: ROOMS[0].server } : null;
    discord.people = channel ? [{ name: "Deniz", speaks: true }, { name: "Umut", mute: true }, { name: "Ada" }] : [];
  };
  join("a");
  const slack = { state: "ok", items: [
    { id: "1", who: "Deniz", place: l("#tasarım", "#design"), text: l("Son ekrana bakabilir misin?", "Could you look at the last screen?"), at: Date.now() - 9 * MIN },
    { id: "2", who: "Ada", place: null, text: l("Müsait misin?", "Are you free?"), at: Date.now() - 55 * MIN },
  ] };
  const events = [
    { title: l("Diş hekimi", "Dentist"), start: Date.now() + 65 * MIN, end: Date.now() + 125 * MIN, allDay: false },
    { title: l("Sunum provası", "Slide rehearsal"), start: at(1, 16), end: at(1, 17), allDay: false },
  ];
  /** As the windows have it: the visitor's city, once the page knows it. */
  const online = window.fetch;
  const skyOf = (code) => (code < 2 ? "sun" : code < 45 ? "cloud" : code < 50 ? "fog" : code > 94 ? "storm" : (code > 70 && code < 78) || code === 85 || code === 86 ? "snow" : "rain");
  async function weather() {
    const { current, hourly, daily } = await (await online("https://api.open-meteo.com/v1/forecast")).json();
    const hour = new Date(Date.now() - new Date().getTimezoneOffset() * MIN).toISOString().slice(0, 13), from = Math.max(0, hourly.time.findIndex((t) => t.startsWith(hour)));
    return {
      now: { temp: Math.round(current.temperature_2m), sky: skyOf(current.weather_code) },
      hours: hourly.time.slice(from, from + 6).map((t, i) => ({ t: t.slice(11), temp: Math.round(hourly.temperature_2m[from + i]), rain: hourly.precipitation_probability[from + i] ?? 0, sky: skyOf(hourly.weather_code[from + i]) })),
      days: daily.time.map((d, i) => ({ d, max: Math.round(daily.temperature_2m_max[i]), min: Math.round(daily.temperature_2m_min[i]), rain: daily.precipitation_probability_max[i] ?? 0, sky: skyOf(daily.weather_code[i]) })),
    };
  }

  let pinned = null, sent = [{ id: 1, name: l("Toplantı saat 15:00'te", "The meeting is at 15:00"), file: false }];
  async function state() {
    pinned ??= (await ask("load_pinned_apps")).slice(0, 8);
    const sky = (await weather()).now;
    const [song, volume, brightness, load] = await Promise.all(["get_media_info", "get_volume_state", "get_brightness", "get_system_metrics"].map((c) => ask(c)));
    return {
      sent, kept: true, phone: "1",
      now: {
        title: song.title, artist: song.artist, playing: song.is_playing, art: song.title, volume: Math.round(volume.volume * 100), brightness, cpu: load.cpu, gpu: load.gpu, ram: load.ram,
        apps: pinned.map((a, i) => ({ name: a.name, icon: `i${i}` })), calls: { chats: ["discord", "slack"] },
        desk: { hour12: false, focus, weather: { text: `${sky.temp}° ${localStorage.getItem("portik-weather-city")}`, sky: sky.sky }, events },
      },
    };
  }
  const PARTS = {
    computer: async () => {
      const [past, load, top] = await Promise.all(["monitor_history", "get_system_metrics", "monitor_top"].map((c) => ask(c))), now = past.at(-1);
      return {
        cpu: past.map((p) => p.cpu), gpu: past.map((p) => p.gpu), ram: past.map((p) => p.ram), ghz: now.ghz, temp: now.temp, ramMb: now.ram_mb, down: Math.round(load.net_down), up: Math.round(load.net_up),
        gpuTemp: 46, vram: 2250, ping: 14, battery: null, top, drives: [{ letter: "C", label: "Windows", free: 412e9, total: 1e12 }, { letter: "D", label: l("Veri", "Data"), free: 1.3e12, total: 2e12 }],
      };
    },
    sound: async () => {
      const [volume, outputs, apps] = await Promise.all(["get_volume_state", "get_audio_devices", "get_audio_sessions"].map((c) => ask(c)));
      return { muted: volume.is_muted, mic, outputs, apps: apps.map((a) => ({ pid: a.pid, name: a.name ?? a.display_name, volume: Math.round(a.volume * 100), muted: a.is_muted })) };
    },
    controls: async () => ({ night, awake: await ask("keep_awake"), desktops: await ask("get_virtual_desktops"), layouts: (await ask("layout_list")).map((x) => x.name) }),
    day: async () => ({ day: { events, forecast: await weather() }, todos: await ask("todo_list"), timers: await ask("timer_list") }),
    ai: async () => ({ agents, limits: await ask("claude_limits") }),
    alerts: () => ({ news: alerts }), pad: () => ({ on: true }), discord: () => discord, slack: () => slack,
  };

  /** What is typed shows as one message once the typing stops. */
  let typed = "", pause = 0;
  const write = (text) => { typed += text; clearTimeout(pause); pause = setTimeout(() => { if (typed.trim()) card(l("Bilgisayarda yazıldı", "Typed on the computer"), typed); typed = ""; }, 1200); };
  const KEYS = { escape: "Esc", tab: "Tab", left: "←", up: "↑", down: "↓", right: "→", win: "Win", switch: "Alt+Tab", copy: "Ctrl+C", paste: "Ctrl+V", undo: "Ctrl+Z" };
  const RUN = {
    power: (w) => ask("power_action", { kind: w.id }), night: (w) => { night = w.on; return ask("set_night_light", { on: w.on }); }, awake: (w) => ask("keep_awake", { on: w.on }),
    focus: () => { focus = !focus; return ask("save_setting", { key: "portik-focus", value: focus ? "1" : "0" }); },
    desktop: (w) => ask("switch_virtual_desktop", { target: w.n }), "new-desktop": () => ask("new_virtual_desktop"), "show-desktop": () => { ask("show_desktop"); card(l("Masaüstü", "Desktop"), l("Bütün pencereler küçüldü.", "All windows are minimised.")); },
    windows: () => card(l("Görev görünümü", "Task view"), l("Kurulu Portik burada Windows'un kendi penceresini açar.", "The installed Portik opens Windows' own window here.")),
    layout: (w) => card(w.id, l("Kurulu Portik bu düzendeki pencereleri yerine koyar.", "The installed Portik puts the windows of this layout in place.")),
    mic: (w) => { mic = w.on; }, output: (w) => ask("set_default_audio_device", { id: w.id }), "app-volume": (w) => ask("set_app_volume", { pid: w.n, volume: w.value / 100 }), "app-mute": (w) => ask("set_app_mute", { pid: w.n, mute: w.on, muted: w.on }),
    "todo-add": (w) => ask("todo_add", { text: w.text }), "todo-done": (w) => ask("todo_set_done", { id: w.id, done: w.on }), "todo-delete": (w) => ask("todo_delete", { id: w.id }),
    timer: (w) => ask("timer_add", { at: Date.now() + w.n * MIN, label: w.text ?? "" }), "timer-cancel": (w) => ask("timer_cancel", { id: w.n }),
    answer: (w) => { agents = agents.map((a) => (a.ask?.id === w.n ? { ...a, ask: undefined, state: w.on ? "tool" : "done", detail: w.on ? "Bash · npm run build" : "", at: Date.now() } : a)); }, "clear-news": () => { alerts = []; },
    "discord-mute": (w) => { discord.mute = w.on; }, "discord-deaf": (w) => { discord.deaf = w.on; }, "discord-leave": () => join(null), "discord-join": (w) => join(w.id),
    "slack-open": (w) => { const m = slack.items.find((x) => x.id === w.id); card(m.who, l("Kurulu Portik bu mesajı bilgisayardaki Slack'te açar.", "The installed Portik opens this message in Slack on the computer.")); },
    move: (w) => say({ cursor: [w.x, w.y] }), scroll: (w) => say({ cursor: [0, 0], scroll: -w.y }), click: () => say({ cursor: [0, 0], click: true }), right: () => { say({ cursor: [0, 0] }); card(l("Sağ tık", "Right click"), l("Kurulu Portik farenin olduğu yere sağ tıklar.", "The installed Portik right-clicks where the pointer is.")); }, hold: () => say({ cursor: [0, 0] }),
    type: (w) => write(w.text), key: (w) => { if (w.id === "back") typed = typed.slice(0, -1); else if (w.id === "enter") write("\n"); else card(KEYS[w.id], l("Kurulu Portik bu tuşa bilgisayarda basar.", "The installed Portik presses this key on the computer.")); },
  };
  const DO = {
    play: () => ask("media_play_pause"), next: () => ask("media_next"), previous: () => ask("media_previous"), mute: () => ask("toggle_mute"),
    volume: (n) => ask("set_volume", { volume: n / 100 }), brightness: (n) => ask("set_brightness", { brightness: n }), app: (n) => ask("open_app", { appName: pinned[n].path }),
  };
  const slides = () => card(l("Sunum", "Slides"), l("Kurulu Portik bilgisayarda açık olan sunumun slaydını değiştirir.", "The installed Portik changes the slide of the show on the computer."));

  const reply = (body, status = 200) => new Response(typeof body === "string" ? body : JSON.stringify(body ?? {}), { status });
  window.fetch = async (path, { body } = {}) => {
    const [, what, name, more] = path.split("/");
    if (what === "state") return reply(await state());
    if (what === "picture") return reply(name === "art" ? (await ask("get_media_info")).artwork[0] : pinned[more].icon);
    if (what === "part") return PARTS[name] ? reply(await PARTS[name]()) : reply({}, 404);
    if (what === "run") { const w = JSON.parse(body); await RUN[w.do]?.(w); return reply(); }
    if (what === "do") { const [name, n] = body.split(" "); await (DO[name] ?? slides)(Number(n)); return reply(); }
    if (what === "text") { await ask("copy_to_clipboard", { text: body }); card(l("Bilgisayara geldi", "Arrived on the computer"), body.slice(0, 80)); return reply(); }
    return reply({}, 404);
  };
  // A file chosen here goes nowhere: only its name is read.
  window.XMLHttpRequest = class {
    upload = {}; status = 200;
    open(_, path) { this.name = decodeURIComponent(path.split("name=")[1]); }
    setRequestHeader() {}
    send() { setTimeout(() => this.upload.onprogress?.({ total: 1, loaded: 0.6 }), 200); setTimeout(() => { this.onload(); card(this.name, l("Kurulu Portik dosyayı İndirilenler'e koyar. Buradan hiçbir şey yüklenmedi.", "The installed Portik puts the file in Downloads. Nothing was uploaded from here.")); }, 700); }
  };

  addEventListener("DOMContentLoaded", () => {
    looks();
    const pages = document.getElementById("pages"), dots = document.getElementById("dots"), current = () => [...dots.children].findIndex((d) => d.ariaCurrent === "true");
    const turn = (by) => dots.children[current() + by]?.click();
    /** The page around it names the page that shows, and has the buttons to turn it. */
    const tell = () => { const i = current(); if (i >= 0) say({ phonePage: dots.children[i].ariaLabel, first: i === 0, last: i === dots.children.length - 1 }); };
    new MutationObserver(tell).observe(dots, { subtree: true, childList: true, attributes: true });
    addEventListener("message", (e) => {
      if (e.source !== parent || !e.data) return;
      if (e.data.turnPhone) turn(e.data.turnPhone);
      if (e.data.dark !== undefined) { dark = e.data.dark; looks(); }
    });
    // A mouse turns the pages by dragging, as a finger does.
    let from = null;
    pages.addEventListener("pointerdown", (e) => { from = e.pointerType === "mouse" && !e.target.closest("input, textarea, button, a, label, #area") ? e.clientX : null; });
    addEventListener("pointerup", (e) => { if (from !== null && Math.abs(e.clientX - from) > 50) turn(e.clientX < from ? 1 : -1); from = null; });
    setTimeout(() => { say({ ready: true }); tell(); }, 900);
  });
})();
