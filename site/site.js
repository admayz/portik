const root = document.documentElement, lang = root.lang;
const say = (tr, en) => (lang === "tr" ? tr : en);

// Dark or light. The page starts with the visitor's last choice, or the system's.
document.querySelector(".theme").addEventListener("click", () => {
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  others(null, { dark: next === "dark" });
  try { localStorage.setItem("theme", next); } catch { /* then only for this page */ }
});
const menu = document.querySelector(".menu");
document.addEventListener("click", (e) => { if (!menu.contains(e.target) || e.target.closest("a")) menu.open = false; });
addEventListener("keydown", (e) => { if (e.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary").focus(); } });
addEventListener("blur", () => { menu.open = false; }); // a click into one of the windows below

// ── Portik's own windows, working on the page (demo.js answers them) ──
const small = matchMedia("(max-width: 760px)").matches;
const heard = new Map(); // the window that spoke -> what to do with it
addEventListener("message", (e) => heard.get(e.source)?.(e.data));
// What the windows have changed: the data, and the settings. The others hear of it, and those that open later start with it.
const world = {}, settings = {};
const others = (from, message) => { for (const w of heard.keys()) if (w !== from && !w.closed) w.postMessage(message, "*"); };

/** Puts one of Portik's windows into `into`, w by h. `on` hears what happens in it. */
function frame(into, page, w, h, options, on) {
  const el = document.createElement("iframe");
  // Long values, such as a picture, come with `world`: an address has little room.
  const known = () => encodeURIComponent(JSON.stringify(Object.fromEntries(Object.entries(settings).filter(([, v]) => v.length < 2000))));
  el.src = `demo/${page}.html?${new URLSearchParams({ lang, small: small ? 1 : 0, dark: root.dataset.theme === "dark" ? 1 : 0, ...options })}#${known()}`;
  el.title = "Portik";
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  into.append(el);
  const self = el.contentWindow;
  heard.set(self, (m) => {
    if (m.hello) tell(el, { world });
    if (m.share) {
      Object.assign(world, m.share);
      others(self, { share: m.share });
      if (m.share.modes) modes();
      if (m.share.live) document.documentElement.style.setProperty("--dim", (100 - m.share.live.brightness) / 160); // the sample screens get darker
    }
    if (m.emit) others(self, { emit: m.emit });
    if (m.store) { if (m.store[1] === null) delete settings[m.store[0]]; else settings[m.store[0]] = m.store[1]; others(self, { store: m.store }); looks(); }
    // The notch and dock are see-through around what they draw: there the click goes to what is behind them.
    // A strip at the screen's edge always stays: the browser stops drawing a frame that is cut away whole, and what was still on its way in never arrives.
    if (m.parts) el.style.clipPath = `path("${[...m.parts, [0, page === "dock" ? h - 6 : 0, w, 6]].map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join("")}")`;
    if (m.ready) el.classList.add("ready");
    if (m.broken) { el.src = `${el.src.split("#")[0]}&again=1#${known()}`; return; }
    on(m, el);
  });
  return el;
}
const tell = (el, message) => el.contentWindow?.postMessage(message, "*");
/** The sample weather becomes that of the visitor's city, found from their address on the internet. Without an answer the sample stays. */
(async () => {
  try {
    const get = async (url) => { const r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(5000) }); if (!r.ok) throw r.status; return r.json(); };
    const at = await get("https://get.geojs.io/v1/ip/geo.json");
    if (!at.city || !Number(at.latitude)) return;
    const [lat, lon] = [at.latitude, at.longitude].map((n) => Number(n).toFixed(1)); // the area is enough
    const near = (p) => Math.hypot(p.latitude - lat, p.longitude - lon) < 1;
    const [sky, named] = await Promise.all([
      get(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,precipitation_probability,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5`),
      // The city as it is written in this language: İzmir, not Izmir.
      get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(at.city)}&count=5&language=${lang}&format=json`).catch(() => null),
    ]);
    if (!sky.current || !sky.hourly || !sky.daily) return;
    world.sky = sky;
    others(null, { share: { sky } });
    for (const [k, v] of Object.entries({ "portik-weather-lat": lat, "portik-weather-lon": lon, "portik-weather-city": named?.results?.find(near)?.name ?? at.city })) {
      settings[k] = v;
      others(null, { store: [k, v] });
      others(null, { emit: ["settings-changed", { key: k, value: v }] });
    }
  } catch { /* no connection, or a blocker in between */ }
})();
/** The toolbox opens on JSON: something to format. */
const greet = (page, el) => { if (page === "devtools") tell(el, { type: '{"name":"Portik","version":"1.0.2","shortcuts":{"search":"Alt+Space","ask":"Alt+Shift+A"},"widgets":16}' }); };
/** Shrinks what is drawn `w` wide to the width it has here. */
const fit = (box, inner, w) => new ResizeObserver(() => { inner.style.transform = `scale(${box.clientWidth / w})`; }).observe(box);

/** A QR code as a picture, for up to 106 bytes (versions 1 to 5, the least correction). */
function qr(text) {
  const bytes = [...new TextEncoder().encode(text)].slice(0, 106), v = [17, 32, 53, 78, 106].findIndex((n) => bytes.length <= n) + 1;
  const room = [19, 34, 55, 80, 108][v - 1], extra = [7, 10, 15, 20, 26][v - 1], n = 17 + 4 * v;
  const bits = [4, bytes.length, ...bytes].map((b, i) => b.toString(2).padStart(i ? 8 : 4, "0")).join("") + "0000";
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; data.length < room; i++) data.push(i % 2 ? 17 : 236);
  const times = (a, b) => { let r = 0; for (; b; b >>= 1, a = (a << 1) ^ (a & 128 ? 285 : 0)) if (b & 1) r ^= a; return r; };
  let gen = [1];
  for (let i = 0, root = 1; i < extra; i++, root = times(root, 2)) gen = [...gen, 0].map((c, k) => c ^ (k ? times(gen[k - 1], root) : 0));
  const rest = [...data, ...Array(extra).fill(0)];
  for (let i = 0; i < room; i++) { const f = rest[i]; gen.forEach((g, k) => { rest[i + k] ^= times(g, f); }); }
  const stream = [...data, ...rest.slice(room)].map((b) => b.toString(2).padStart(8, "0")).join("");
  const m = Array.from({ length: n }, () => Array(n).fill(null)), set = (x, y, on) => { if (m[y]?.[x] !== undefined) m[y][x] = on ? 1 : 0; };
  for (let i = 8; i < n - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  if (v > 1) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(n - 7 + x, n - 7 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  for (let i = 0; i < 15; i++) {
    const on = (0x77c4 >> i) & 1;
    if (i < 6) set(8, i, on); else if (i < 8) set(8, i + 1, on); else if (i === 8) set(7, 8, on); else set(14 - i, 8, on);
    if (i < 8) set(n - 1 - i, 8, on); else set(8, n - 15 + i, on);
  }
  set(8, n - 8, 1);
  let at = 0;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) for (const x of [right, right - 1]) {
      const y = ((right + 1) & 2) === 0 ? n - 1 - k : k;
      if (m[y][x] === null) m[y][x] = Number(stream[at++] ?? 0) ^ ((x + y) % 2 === 0 ? 1 : 0);
    }
  }
  const path = m.flatMap((row, y) => row.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : ""))).join("");
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h99v99H0z"/><path d="${path}"/></svg>`)}`;
}

/** What a window says in words: a name, a line, and perhaps a picture. */
const words = ({ title, text, icon, qr: code, picture }) => {
  const box = document.createElement("div");
  box.className = picture ? "card pinned" : "card";
  const put = (src, w, h) => { const i = new Image(w, h); i.src = src; i.alt = ""; i.draggable = false; box.append(i); };
  if (code) put(qr(text), 200, 200);
  if (picture) put(picture);
  if (icon) put(icon, 44, 44);
  if (title) { const b = document.createElement("b"); b.textContent = title; box.append(b); }
  if (text) { const p = document.createElement("p"); p.textContent = text; box.append(p); }
  return box;
};
/** The same at the foot of the page, for a window that is not on the first screen. */
const notice = (what) => {
  document.querySelector(".notice")?.remove();
  const box = words(what);
  box.classList.add("notice");
  box.setAttribute("role", "status");
  document.body.append(box);
  setTimeout(() => box.remove(), what.qr ? 15000 : 5000);
};
/** The docks on the page, each with the width of its screen. Wide and edge to edge reach that screen's sides; on a phone the whole dock is shrunk into it. */
const docks = new Map();
const widen = () => {
  const broad = /^(wide|full)$/.test(settings["portik-dock-width"]) && settings["portik-legacy-mode"] !== "true";
  for (const [el, across] of docks) {
    el.style.width = `${broad && !small ? across() : 1460}px`;
    el.style.scale = broad && small ? across() / 1460 : "";
    el.style.transformOrigin = "50% 100%";
  }
};
let looks = () => {}, modes = () => {}, tellNotch = () => {}, room = () => {}, hear = () => {}, seen = false; // what the first screen does with a window's words, and whether it is in view

const SIZE = { search: [640, 420], clipboard: [420, 560], downloads: [820, 560], calendar: [980, 600], devtools: [900, 580], assistant: [900, 580], settings: [820, 580], "claude-usage": [760, 560], converter: [620, 640] };

/** The screenshot tool covers the whole screen, as on a real one. */
const size = (page) => page === "shot" ? (small ? [1000, 620] : [1120, 640]) : small && page !== "search" && page !== "clipboard" ? [700, 620] : SIZE[page];

/**
 * A place for Portik's windows, one at a time: a box drawn `W` wide. `on` hears what the window says, `changed` which window is open now (null when it closes).
 */
function place(box, W, height, on, changed) {
  const wins = document.createElement("div");
  wins.className = "wins";
  let win = null, before = null; // the window that is open, and the one it takes over from
  // A closed window stays for a moment, out of sight: what it still has to say (a file saved, a timer set) is heard.
  const drop = (old) => { if (old) { old.hidden = true; setTimeout(() => old.remove(), 4000); } };
  const close = () => { if (!win) return; drop(before); drop(win); win = before = null; changed(null); };
  /** Until a window has something to show, the one before it stays. */
  const reveal = (next) => { if (next !== win || !next.classList.contains("soon")) return; next.classList.remove("soon"); drop(before); before = null; };
  const show = (next, page, w, h, own, loads) => {
    if (before) drop(win); else before = win; // a window that never got to show makes way at once
    win = next;
    win.className = loads ? "win soon" : "win";
    if (loads) setTimeout(reveal, 3000, next); else { drop(before); before = null; }
    const k = Math.min(1, (W - (small ? 24 : 48)) / w, h ? (height() - (small ? 92 : 24)) / h : 1), x = document.createElement("button");
    x.type = "button";
    x.className = "x";
    x.ariaLabel = say("Pencereyi kapat", "Close the window");
    x.addEventListener("click", close);
    if (small) x.style.scale = 1 / k;
    if (small || !own) win.append(x); // most windows have a button of their own, too small only on a phone
    win.style.cssText = `width:${w}px;height:${h ? `${h}px` : "auto"};transform:translate(-50%, -50%) scale(${k})`;
    let [dx, dy] = [0, 0];
    win.shift = (x, y) => { const z = box.clientWidth / W; dx += x / z; dy += y / z; win.style.translate = `${dx}px ${dy}px`; };
    wins.append(win);
    changed(page);
  };
  /** `first` hears when the window is ready. */
  const open = (page, mode, first, more) => {
    const own = document.createElement("div"), [w, h] = size(page);
    show(own, page, w, h, page !== "search" && page !== "shot", true);
    let large = false;
    frame(own, page, w, h, { trap: 1, ...(mode ? { mode } : {}), ...more }, (m, el) => {
      if (m.ready) { greet(page, el); first?.(el); setTimeout(reveal, 60, own); } // what is typed into it shows with it
      if (m.close && own === win) close();
      if (m.move) own.shift(...m.move);
      if (m.grow && !small) {
        large = !large;
        const [tw, th] = large ? [Math.min(W - 60, 1280), height() - (W > 1200 ? 150 : 40)] : [w, h];
        for (const x of [own, el]) { x.style.width = `${tw}px`; x.style.height = `${th}px`; }
      }
      said(m);
    });
  };
  /** The small window of a screen recording: the time, a stop button, then the file. */
  const record = () => {
    const own = document.createElement("div");
    show(own, "record", 420, 56, true, true);
    own.style.top = "78%";
    frame(own, "shot", 420, 56, { label: "rec" }, (m) => { if (m.ready) reveal(own); if (m.close && own === win) close(); said(m); });
  };
  const note = (what) => {
    const own = document.createElement("div");
    own.append(words(what));
    show(own, "card", what.picture ? 460 : what.qr ? 264 : 380);
    let last = null;
    own.addEventListener("pointerdown", (e) => { if (e.target.closest("button")) return; own.setPointerCapture(e.pointerId); last = [e.clientX, e.clientY]; });
    own.addEventListener("pointermove", (e) => { if (last) { own.shift(e.clientX - last[0], e.clientY - last[1]); last = [e.clientX, e.clientY]; } });
    for (const end of ["pointerup", "pointercancel"]) own.addEventListener(end, () => { last = null; });
  };
  const said = (m) => {
    if (m.open) open(m.open, m.mode);
    if (m.card) note(m.card);
    if (m.record) record();
    on(m);
  };
  return { wins, open, close, said, page: () => win, wide: (w) => { W = w; } };
}
/** What windows further down the page say to the notch is out of sight there: it shows at the foot of the page too. */
const afar = (m) => {
  if (m.emit?.[0] === "notification-toast" && !seen) notice({ title: m.emit[1].title, text: m.emit[1].body });
  if (m.emit?.[0] === "notch-ask") scrollTo({ top: 0, behavior: "smooth" }); // that page is in the notch
  if (m.restart || m.forget) hear(m);
};

const screen = document.querySelector("[data-screen]");
if (screen) {
  // It is drawn 1460 wide (480 on a phone) and scaled; as tall as its box asks. A large window gets more room, not a larger Portik.
  const wide = () => (small ? 480 : Math.max(1460, Math.round(screen.clientWidth / 0.9)));
  let W = wide();
  let H = small ? 680 : 790;
  const glass = document.createElement("div");
  glass.className = "glass";
  glass.style.width = `${W}px`;
  screen.append(glass);
  let notch, dock;
  tellNotch = (event) => tell(notch, { emit: event });
  // A large notch would cover the headline and the bar when open: then it waits closed, until the pointer is on it.
  room = (large) => tell(notch, large ? { away: true } : { page: "music" });

  /** In smart mode the notch and dock step aside for a window. */
  const covered = (on) => { if (notch) tell(notch, { emit: ["notch-overlap", on] }); if (dock) tell(dock, { emit: ["dock-overlap", on] }); };
  const desk = place(screen, W, () => H, (m) => hear(m), (page) => { covered(!!page); if (page && notch) tell(notch, { away: true }); });
  glass.append(desk.wins);
  // The desktop's widgets: each is a window of its own, moved and resized as on a real one.
  const widgets = new Map();
  new ResizeObserver(() => {
    const more = wide() - W;
    W += more;
    H = Math.round(screen.clientHeight * W / screen.clientWidth);
    glass.style.height = `${H}px`;
    glass.style.transform = `scale(${screen.clientWidth / W})`;
    clear();
    if (!more) return;
    glass.style.width = `${W}px`;
    if (notch) notch.style.width = `${W}px`;
    widen();
    desk.wide(W);
    for (const w of widgets.values()) w.put(w.x + w.w / 2 > (W - more) / 2 ? w.x + more : w.x, w.y); // those on the right stay at the right
  }).observe(screen);
  // An open notch hides what it would cover of the bar's right end.
  let reach = small ? 0 : W * 0.78; // the picture that stands in for it is open
  const clear = () => { if (seen) for (const el of document.querySelectorAll(".bar .lang, .bar .theme, .bar .get, .bar .menu")) el.classList.toggle("under", screen.getBoundingClientRect().left + reach * screen.clientWidth / W + 6 > el.getBoundingClientRect().left); };
  let page = 0, top = 1;
  const put = (w, x, y) => {
    if (x === undefined) { // the first free spot, or on top of the others
      const free = (x, y) => [...widgets.values()].every((o) => o.page !== w.page || x + w.w + 12 < o.x || o.x + o.w + 12 < x || y + w.h + 12 < o.y || o.y + o.h + 12 < y);
      [x, y] = [30 + (widgets.size % 6) * 30, 90 + (widgets.size % 6) * 30];
      find: for (const col of small ? [20] : [30, 400, 780, 1130]) for (let t = 60; t < H - w.h - 110; t += 20) if (col + w.w < W && free(col, t)) { [x, y] = [col, t]; break find; }
    }
    const el = frame(glass, "widget", w.w + 20, w.h + 20, { kind: w.kind, id: w.id, w: w.w, h: w.h, label: `widget-${w.id}`, trap: 1 }, (m) => {
      if (m.front) el.style.zIndex = ++top;
      if (m.move) { const k = screen.clientWidth / W; at(w.x + m.move[0] / k, w.y + m.move[1] / k); }
      if (m.size) { [w.w, w.h] = m.size; el.style.width = `${w.w + 20}px`; el.style.height = `${w.h + 20}px`; }
      desk.said(m);
    });
    const at = (x, y) => {
      w.x = Math.max(0, Math.min(W - w.w - 20, x));
      w.y = Math.max(0, Math.min(H - w.h - 20, y));
      el.style.left = `${w.x}px`;
      el.style.top = `${w.y}px`;
    };
    el.classList.add("f-widget");
    w.el = el;
    w.put = at;
    widgets.set(w.id, w);
    at(x, y);
  };
  hear = (m) => {
    if (m.widget) put(m.widget);
    if (m.unwidget) { widgets.get(m.unwidget)?.el.remove(); widgets.delete(m.unwidget); tell(dock, { unwidget: m.unwidget }); }
    if (m.widgetPage !== undefined) { page = m.widgetPage; for (const w of widgets.values()) w.el.hidden = w.page !== page; }
    if (m.desktop) desk.close();
    if (m.forget) { for (const k in settings) delete settings[k]; looks(); }
    if (m.restart || m.forget) { desk.close(); for (const el of [notch, dock]) { el.classList.remove("ready"); el.src = `${el.src.split("#")[0]}&again=${Date.now()}#${encodeURIComponent(JSON.stringify(settings))}`; } }
  };

  // The shortcuts work here too, where the browser leaves them to the page.
  const KEYS = { KeyS: ["shot"], KeyV: ["shot", "record"], KeyC: ["shot", "color"], KeyT: ["shot", "translate"], KeyI: ["downloads"] };
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") { endTour(); desk.close(); }
    const what = e.altKey && e.shiftKey && KEYS[e.code];
    if (what) { e.preventDefault(); desk.open(...what); scrollTo({ top: 0, behavior: "smooth" }); }
  });
  screen.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".win, .tour, [data-tour]")) return;
    endTour();
    desk.close();
    for (const el of [notch, dock]) if (el) tell(el, { away: true });
  });

  // Where the pointer is while it is off the notch: Portik asks before it closes.
  const edge = {};
  const near = (el, event, on) => { if (edge[event] !== on) { edge[event] = on; tell(el, { emit: [event, on] }); } };
  const point = (e) => {
    if (touring) return; // the tour holds the notch open
    const box = screen.getBoundingClientRect(), k = box.width / W;
    tell(notch, { pointer: e ? [(e.clientX - box.left) / k, (e.clientY - box.top) / k] : null });
    // At the edge of the screen a hidden notch or dock comes back.
    const y = e ? (e.clientY - box.top) / k : H / 2;
    near(notch, "notch-edge-hover", y < 8 || (!!edge["notch-edge-hover"] && y < 90));
    near(dock, "dock-edge-hover", y > H - 60 || (!!edge["dock-edge-hover"] && y > H - 110));
  };
  // In Peek mode the dock is out of sight, as on Windows. Here nobody should have to guess where it went.
  const hint = document.createElement("p");
  hint.className = "peek";
  hint.hidden = true;
  hint.append(say("Dock gizleniyor, imleç alt kenara gelince çıkar.", "The dock hides until the pointer reaches the bottom edge."));
  const back = document.createElement("button");
  back.type = "button";
  back.textContent = say("Hep göster", "Always show");
  hint.append(back);
  screen.append(hint);
  modes = () => { hint.hidden = world.modes?.dock !== "peek"; };
  back.addEventListener("click", () => {
    world.modes = { ...world.modes, dock: "fixed" };
    settings["portik-dock-mode"] = "fixed";
    others(null, { store: ["portik-dock-mode", "fixed"] });
    others(null, { share: { modes: world.modes } });
    modes();
  });
  screen.addEventListener("pointermove", (e) => { if (notch) point(e); });
  screen.addEventListener("pointerleave", () => { if (notch) point(); });
  // Turning the wheel over the notch changes its page. It shrinks and grows under the pointer, so the page stays put around it too.
  screen.addEventListener("wheel", (e) => { if (e.clientY - screen.getBoundingClientRect().top < screen.clientHeight * 0.45 && Date.now() - turned < 1200) e.preventDefault(); }, { passive: false });
  let turned = 0;

  // The tour: Portik works by itself for half a minute, with a line on what is seen.
  let touring = false, endTour = () => {};
  const watch = screen.querySelector("[data-tour]");
  const tour = () => {
    const box = document.createElement("div"), line = document.createElement("p"), quit = document.createElement("button");
    const slow = (text) => (el) => { let n = 0; const id = setInterval(() => { if (!touring || ++n > text.length) return clearInterval(id); tell(el, { type: text.slice(0, n) }); }, 130); };
    const fold = () => { desk.close(); tell(notch, { away: true }); };
    const steps = [
      [4800, say("Çentikte çalan şarkı ve akan sözleri", "The notch shows the song and its lyrics"), () => tell(notch, { page: "music" })],
      [4000, say("Wi-Fi, ses ve parlaklık aynı yerde", "Wi-Fi, volume and brightness in one place"), () => tell(notch, { page: "sliders-horizontal" })],
      [5200, say("Alt+Boşluk: ara, hesapla, uygulama aç", "Alt+Space: search, do sums, open apps"), () => { fold(); desk.open("search", undefined, slow("12*(3+1)")); }],
      [4300, say("Kopyaladığın her şey pano geçmişinde", "Everything you copied, in the clipboard history"), () => desk.open("clipboard")],
      [4300, say("Alt+Shift+S: ekran görüntüsü al ve düzenle", "Alt+Shift+S: take a screenshot and edit it"), () => desk.open("shot")],
      ...(small ? [[4000, say("Uygulamaların dock'ta, bir dokunuş uzakta", "Your apps are in the dock, one tap away"), fold]] : [[4000, say("Dock'ta hava tahmini, masaüstleri ve uygulamaların", "Forecast, desktops and your apps in the dock"), () => { fold(); box.classList.add("aside"); setTimeout(() => { if (touring) tell(dock, { press: ".dock-weather" }); }, 300); }], [3600, say("Masaüstüne istediğin widget'ı koy", "Put the widgets you like on the desktop"), () => { box.classList.remove("aside"); tell(dock, { away: true }); put({ id: "tour", kind: "clock", page, w: 230, h: 200 }, W - 280, 500); }]]),
      [4500, say("Hepsi bu ekranda çalışıyor, şimdi sen dene.", "It all works on this screen. Your turn."), () => { hear({ unwidget: "tour" }); tell(notch, { page: "music" }); }],
    ];
    let timer = 0;
    box.className = "tour";
    line.setAttribute("role", "status");
    quit.type = "button";
    quit.textContent = say("Bitir", "Stop");
    box.append(line, quit);
    endTour = () => {
      clearTimeout(timer);
      endTour = () => {};
      touring = false;
      box.remove();
      watch.disabled = false;
      desk.close();
      tell(dock, { away: true });
      hear({ unwidget: "tour" });
    };
    quit.addEventListener("click", () => { endTour(); tell(notch, { page: "music" }); watch.focus({ preventScroll: true }); });
    const go = (i) => {
      if (i === steps.length) return endTour();
      const [ms, text, act] = steps[i];
      line.textContent = text;
      act();
      timer = setTimeout(go, ms, i + 1);
    };
    desk.close();
    touring = true;
    watch.disabled = true;
    screen.append(box);
    box.style.setProperty("--time", `${steps.reduce((sum, [ms]) => sum + ms, 0)}ms`);
    go(0);
    quit.focus({ preventScroll: true });
  };
  watch.addEventListener("click", () => { if (!touring && notch) tour(); });

  const start = () => {
    const swap = (cls) => (m, el) => {
      if (m.ready) screen.querySelector(cls)?.remove();
      if (m.ready && small && el === dock) tell(dock, { unwidget: "t" }); // the weather widget the sample data starts with
      desk.said(m);
    };
    notch = frame(glass, "index", W, 420, { page: "music", trap: 1 }, (m) => { if (m.turn) turned = Date.now(); if (m.parts && !small) { reach = Math.max(0, ...m.parts.map(([x, , w]) => x + w)); clear(); } swap(".on-notch")(m); });
    notch.className = "f-notch";
    // On a phone the middle of the dock shows, with the apps in it.
    dock = frame(glass, "dock", 1460, small ? 420 : 600, { trap: 1 }, swap(".on-dock"));
    dock.className = "f-dock";
    docks.set(dock, () => W);
    widen();
    if (small) return; // no room for widgets at first
    put({ id: "t", kind: "weather", page: 0, w: 320, h: 200 }, 40, 280);
    put({ id: "todo", kind: "todo", page: 0, w: 230, h: 200 }, W - 280, 280);
  };
  // The bar shows whole once the first screen, where the notch hangs, is behind.
  const bar = document.querySelector(".bar");
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (!seen) endTour(); bar.classList.toggle("over", seen); clear(); }, { rootMargin: "-50% 0px 0px" }).observe(screen);

  if (document.readyState === "complete") start(); else addEventListener("load", start);
}

/** Opens a window among those of the list above. */
let there = () => {};
const far = (m) => { there(m.open, m.mode); document.querySelector("[data-board]").scrollIntoView({ behavior: "smooth", block: "center" }); };

/** Runs `go` once `el` is about to come into view. */
const soon = (el, go) => new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); go(); } }, { rootMargin: "300px" }).observe(el);

// Portik's windows, picked from a list. A picture stands in for the first until it works.
const board = document.querySelector("[data-board]");
if (board) {
  const W = small ? 480 : 1120, H = small ? 480 : 760, glass = document.createElement("div");
  const tabs = [...document.querySelectorAll("[data-tool]")], pics = board.querySelectorAll("img"), abouts = [...document.querySelectorAll("[data-about]")];
  const again = board.querySelector(".again");
  let now = "search";
  const desk = place(board, W, () => H, afar, (page) => {
    again.hidden = !!page;
    if (!tabs.some((t) => t.dataset.tool === page)) return; // closed, or a window of a window
    now = page;
    for (const t of tabs) t.ariaPressed = String(t.dataset.tool === page);
    for (const a of abouts) a.hidden = a.dataset.about !== page;
  });
  glass.className = "glass";
  glass.style.width = `${W}px`;
  glass.style.height = `${H}px`;
  glass.append(desk.wins);
  fit(board, glass, W);
  board.append(glass);
  /** `text` is typed into the window once it is there. */
  const open = (page, mode, text, more) => {
    started = true;
    desk.open(page, mode, (el) => { for (const pic of pics) pic.remove(); if (text !== undefined) tell(el, { type: text }); }, more);
  };
  there = open;
  let started = false;
  const bring = () => document.querySelector("[data-board]").scrollIntoView({ behavior: "smooth", block: "center" });
  for (const t of tabs) t.addEventListener("click", () => { open(t.dataset.tool); t.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" }); });
  for (const b of document.querySelectorAll("[data-type]")) b.addEventListener("click", () => {
    const el = desk.page()?.querySelector("iframe.ready[src*='/search.html']");
    if (el) tell(el, { type: b.dataset.type }); else open("search", null, b.dataset.type);
  });
  for (const b of document.querySelectorAll("[data-open]")) b.addEventListener("click", () => {
    if (b.dataset.open === "ask") { tellNotch(["notch-ask", "ask"]); return scrollTo({ top: 0, behavior: "smooth" }); }
    open(b.dataset.open, b.dataset.mode);
    bring();
  });
  again.addEventListener("click", () => open(now));
  const asked = new URLSearchParams(location.search).get("try"); // from the feature list
  if (tabs.some((t) => t.dataset.tool === asked)) { open(asked, null, undefined, { quiet: 1 }); setTimeout(bring, 300); }
  soon(board, () => { if (!started) open("search", null, say("150 euro", "150 eur"), { quiet: 1 }); });
}

// Design your own: what is chosen here is a setting of Portik's, so every window on the page follows, the first screen too.
const model = document.querySelector("[data-model]");
if (model) {
  const panel = document.querySelector("[data-look]"), size = panel.querySelector("input"), reset = panel.querySelector(".reset");
  const colours = [...panel.querySelectorAll("[data-theme-of]")], values = [...document.querySelectorAll("#design [data-set]")], flips = [...panel.querySelectorAll("[data-flip]")];
  const theme = (b) => {
    if (b.dataset.themeOf === "coast") return { mode: "coast", accent: "mono" };
    const [color, saturation, brightness, accent] = b.dataset.themeOf.split(",");
    return { mode: "custom", color, saturation, brightness, accent: "custom", "accent-color": accent };
  };
  /** What Portik starts with. */
  const first = { "portik-scale": "1" }, coast = colours[0].dataset.themeOf === "coast", opaque = coast ? "0.96" : "0.9";
  if (coast) for (const [k, v] of Object.entries(theme(colours[1]))) first[`portik-theme-${k}`] = v;
  for (const [k, v] of Object.entries(theme(colours[0]))) first[`portik-theme-${k}`] = v;
  for (const b of values) if (b.ariaPressed === "true") first[b.dataset.set] = b.dataset.value;
  for (const b of flips) first[b.dataset.flip] = b.ariaPressed;
  first["portik-theme-opacity"] = opaque;
  const now = (k) => settings[k] ?? first[k];
  let draw = () => {}; // the dock's layout editor
  const set = (some) => {
    for (const [k, v] of Object.entries(some)) {
      if (now(k) === v) continue;
      settings[k] = v;
      others(null, { store: [k, v] });
      others(null, { emit: ["settings-changed", { key: k, value: v === "true" || v === "false" ? v === "true" : k === "portik-scale" ? Number(v) : v }] });
    }
    if (some["portik-scale"]) room(some["portik-scale"] > 1.1);
    looks();
  };
  /** The controls show how things are, also after a change in Portik's own settings window. */
  looks = () => {
    const colour = colours.find((b) => Object.entries(theme(b)).every(([k, v]) => now(`portik-theme-${k}`) === v));
    for (const b of colours) b.ariaPressed = String(b === colour);
    panel.querySelector("legend output").value = colour?.title ?? say("Kendi rengin", "Your own");
    for (const b of values) b.ariaPressed = String(now(b.dataset.set) === b.dataset.value);
    for (const b of flips) b.ariaPressed = now(b.dataset.flip);
    size.value = Math.round(now("portik-scale") * 100);
    panel.querySelector("label output").value = say(`%${size.value}`, `${size.value}%`);
    draw();
    widen();
    reset.disabled = Object.keys(first).every((k) => now(k) === first[k]);
  };
  for (const b of colours) b.addEventListener("click", () => set(Object.fromEntries(Object.entries(theme(b)).map(([k, v]) => [`portik-theme-${k}`, v]))));
  // Each style comes with the opacity it was drawn for, as in Portik.
  for (const b of values) b.addEventListener("click", () => set({ [b.dataset.set]: b.dataset.value, ...(b.dataset.set === "portik-theme-style" ? { "portik-theme-opacity": b.dataset.value === "solid" ? "0.8" : opaque } : {}) }));
  for (const b of flips) b.addEventListener("click", () => set({ [b.dataset.flip]: String(b.ariaPressed !== "true") }));
  size.addEventListener("input", () => set({ "portik-scale": String(size.value / 100) }));
  reset.addEventListener("click", () => { set(first); colours[0].focus({ preventScroll: true }); });
  // The dock's parts, dragged between its three areas as in Settings › Dock, by the app's own rules (window.dockLayout).
  const editor = document.querySelector("[data-parts]");
  if (editor) {
    const { DOCK_ZONES, defaultDockLayout, parseDockLayout, zoneOf, placePart, moveApps } = window.dockLayout;
    const KEY = "portik-dock-layout", chips = new Map([...editor.querySelectorAll("[data-part]")].map((c) => [c.dataset.part, c]));
    const lists = Object.fromEntries([...editor.querySelectorAll("[data-zone]")].map((z) => [z.dataset.zone, z.querySelector("ul")]));
    const apps = [...editor.querySelectorAll("[data-apps]")], status = editor.querySelector("[role=status]");
    first[KEY] = JSON.stringify(defaultDockLayout());
    for (const c of chips.values()) if (c.dataset.switch) first[c.dataset.switch] = c.dataset.usual;
    const layout = () => parseDockLayout(now(KEY));
    const own = (id) => chips.get(id).dataset.switch;
    const shown = (l, id) => !l.off.includes(id) && (!own(id) || now(own(id)) !== "false");
    // A drive has a button only once one is picked, in Portik's settings.
    const known = (id) => { if (id !== "drives") return true; try { return JSON.parse(now("portik-dock-drives") || "[]").length > 0; } catch { return false; } };
    draw = () => {
      const l = layout(), held = editor.contains(document.activeElement) ? document.activeElement : null;
      const all = [...DOCK_ZONES.flatMap((z) => l[z]), ...l.off];
      const fill = (list, ids) => list.replaceChildren(...ids.map((id) => chips.get(id)));
      for (const zone of DOCK_ZONES) fill(lists[zone], l[zone].filter((id) => known(id) && shown(l, id)));
      fill(lists.off, all.filter((id) => known(id) && !shown(l, id)));
      if (held?.isConnected) held.focus({ preventScroll: true });
      for (const b of apps) b.ariaPressed = String(zoneOf(l, "apps") === b.dataset.apps);
      editor.hidden = now("portik-legacy-mode") === "true"; // that dock has no layout of its own
    };
    /** Puts a part into an area before the part `before`, or takes it out ("off"). Without an area it goes back to its own. */
    const move = (id, zone, before) => {
      if (zone === "off" && id === "apps") return;
      let l = layout();
      const some = {}, setting = own(id);
      if (zone === "off") { if (setting) some[setting] = "false"; else l = placePart(l, id, "off"); } else {
        const to = zone ?? zoneOf(l, id) ?? zoneOf(defaultDockLayout(), id), at = l[to].filter((x) => x !== id).indexOf(before);
        if (zone || l.off.includes(id)) l = placePart(l, id, to, at < 0 ? Infinity : at);
        if (setting) some[setting] = "true";
      }
      set({ ...some, [KEY]: JSON.stringify(l) });
      const chip = chips.get(id), list = chip.parentElement;
      status.textContent = (zone === "off" ? editor.dataset.out : editor.dataset.moved).replace("{part}", chip.dataset.name).replace("{zone}", list.getAttribute("aria-label")).replace("{n}", [...list.children].indexOf(chip) + 1);
    };
    for (const b of apps) b.addEventListener("click", () => set({ [KEY]: JSON.stringify(moveApps(layout(), b.dataset.apps)) }));

    const mark = document.createElement("li");
    mark.className = "mark";
    mark.ariaHidden = "true";
    let drag = null, dragged = false;
    const end = () => {
      drag?.ghost?.remove();
      drag?.chip.classList.remove("lifted");
      mark.remove();
      for (const z of editor.querySelectorAll(".over")) z.classList.remove("over");
      drag = null;
    };
    for (const [id, chip] of chips) {
      const grab = chip.querySelector(".grab"), out = chip.querySelector(".out");
      const home = () => chip.parentElement === lists.off;
      const takeOut = () => { move(id, "off"); grab.focus({ preventScroll: true }); };
      out?.addEventListener("click", takeOut);
      grab.addEventListener("click", () => { if (!dragged && home()) { move(id); grab.focus({ preventScroll: true }); } });
      grab.addEventListener("keydown", (e) => {
        if (home()) return;
        if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); return takeOut(); }
        const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
        if (!step) return;
        e.preventDefault();
        const zone = chip.parentElement.closest("[data-zone]").dataset.zone, row = [...chip.parentElement.children].map((c) => c.dataset.part), i = row.indexOf(id);
        const other = DOCK_ZONES[DOCK_ZONES.indexOf(zone) + step];
        if (row[i + step]) move(id, zone, step < 0 ? row[i - 1] : row[i + 2]);
        else if (other) move(id, other, step < 0 ? undefined : lists[other].firstElementChild?.dataset.part);
      });
      grab.addEventListener("pointerdown", (e) => {
        dragged = false;
        if (e.button) return;
        grab.setPointerCapture(e.pointerId);
        drag = { chip, x: e.clientX, y: e.clientY };
      });
      grab.addEventListener("pointermove", (e) => {
        if (!drag || (!drag.ghost && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6)) return;
        if (!drag.ghost) {
          drag.ghost = chip.cloneNode(true);
          drag.ghost.classList.add("ghost");
          drag.ghost.ariaHidden = "true";
          editor.append(drag.ghost);
          chip.classList.add("lifted");
          dragged = true;
        }
        drag.ghost.style.left = `${e.clientX}px`;
        drag.ghost.style.top = `${e.clientY}px`;
        if (e.clientY < 70 || e.clientY > innerHeight - 50) scrollBy({ top: e.clientY < 70 ? -12 : 12, behavior: "instant" });
        const zone = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-zone]");
        for (const z of editor.querySelectorAll("[data-zone]")) z.classList.toggle("over", z === zone && !(id === "apps" && z.dataset.zone === "off"));
        if (!zone?.classList.contains("over")) return mark.remove();
        const next = [...zone.querySelectorAll(".part")].find((c) => { const r = c.getBoundingClientRect(); return c !== chip && (e.clientY < r.top || (e.clientY <= r.bottom && e.clientX < r.left + r.width / 2)); });
        zone.querySelector("ul").insertBefore(mark, next ?? null);
      });
      grab.addEventListener("pointerup", () => {
        const zone = mark.parentElement?.parentElement.dataset.zone;
        let next = mark.nextElementSibling;
        if (next === chip) next = next.nextElementSibling;
        const moved = !!drag?.ghost && !!zone;
        end();
        if (moved) move(id, zone, next?.dataset.part);
      });
      grab.addEventListener("pointercancel", end);
    }
  }
  looks();
  soon(model, () => {
    const W = small ? 480 : 1460, glass = document.createElement("div");
    glass.className = "glass";
    glass.style.width = `${W}px`;
    model.append(glass);
    new ResizeObserver(() => { glass.style.height = `${model.clientHeight * W / model.clientWidth}px`; }).observe(model);
    fit(model, glass, W);
    const on = (m) => { if (m.card) notice(m.card); if (m.open) far(m); afar(m); };
    frame(glass, "index", W, 460, { page: "music" }, on).className = "f-notch";
    const dock = frame(glass, "dock", 1460, small ? 420 : 600, {}, on);
    dock.className = "f-dock";
    docks.set(dock, () => W);
    widen();
  });
}

// The keyboard of the shortcuts: the keys of the one under the pointer light up, and in between each has its turn.
const pad = document.querySelector(".keypad");
if (pad) {
  const list = [...pad.querySelectorAll("[data-keys]")], caps = [...pad.querySelectorAll("[data-cap]")];
  const light = (b) => {
    const need = b?.dataset.keys.split("+") ?? [];
    for (const x of list) x.classList.toggle("lit", x === b);
    for (const c of caps) c.classList.toggle("lit", need.includes(c.dataset.cap) && caps.find((o) => o.dataset.cap === c.dataset.cap) === c); // the left one of two
  };
  const of = (e) => { const cap = e.target.closest("[data-cap]"); return e.target.closest("[data-keys]") ?? (cap && list.find((b) => b.dataset.keys.split("+").at(-1) === cap.dataset.cap)); };
  let held = false, inView = false, turn = -1;
  pad.addEventListener("pointerover", (e) => { held = true; const b = of(e); if (b) light(b); });
  pad.addEventListener("pointerleave", () => { held = false; });
  pad.addEventListener("focusin", (e) => { if (of(e)) { held = true; light(of(e)); } });
  pad.addEventListener("focusout", () => { held = false; });
  pad.addEventListener("click", (e) => { if (e.target.closest("[data-cap]")) of(e)?.click(); });
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; }, { threshold: 0.4 }).observe(pad);
  light(list[0]);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setInterval(() => { if (inView && !held) light(list[++turn % list.length]); }, 1800);
}

// The notch pages: a click opens that page in a working notch. Until it is there the pictures change.
const stage = document.querySelector("[data-stage]");
if (stage) {
  const picks = [...document.querySelectorAll("[data-page]")], shots = [...stage.querySelectorAll("[data-shot]")], lines = [...document.querySelectorAll("[data-line]")];
  const W = small ? 480 : 820, glass = document.createElement("div");
  glass.className = "glass";
  let notch, ready = false;
  const turn = (tab) => {
    tell(notch, { page: tab });
    if (tab === "languages") setTimeout(() => tell(notch, { type: say("Toplantı saat kaçta başlıyor?", "What time does the meeting start?") }), 900);
  };
  let alert = null; // one asked for before the notch is there
  const wake = (tab) => {
    if (notch) return;
    stage.append(glass);
    glass.style.width = `${W}px`;
    fit(stage, glass, W);
    notch = frame(glass, "index", W, 460, tab ? { page: tab } : {}, (m) => {
      if (m.card) notice(m.card);
      if (m.open) far(m);
      afar(m);
      if (!m.ready) return;
      ready = true;
      for (const s of shots) s.remove();
      if (alert) tell(notch, { alert });
      else turn(picks.find((p) => p.ariaPressed === "true").dataset.tab);
    });
  };
  const ring = (kind) => {
    alert = kind;
    wake();
    if (ready) tell(notch, { alert });
    stage.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  for (const b of document.querySelectorAll("[data-alert]")) b.addEventListener("click", () => ring(b.dataset.alert));
  for (const pick of picks) pick.addEventListener("click", () => {
    alert = null;
    for (const p of picks) p.ariaPressed = String(p === pick);
    for (const x of lines) x.hidden = x.dataset.line !== pick.dataset.page;
    if (shots.some((s) => s.dataset.shot === pick.dataset.page)) for (const s of shots) s.hidden = s.dataset.shot !== pick.dataset.page;
    pick.parentElement.scrollTo({ left: pick.offsetLeft - (pick.parentElement.clientWidth - pick.offsetWidth) / 2, behavior: "smooth" });
    wake(pick.dataset.tab);
    if (ready) turn(pick.dataset.tab);
  });
  soon(stage, () => wake("sliders-horizontal"));
  // From the feature list: a page of the notch, or an alert.
  const asked = new URLSearchParams(location.search);
  const page = picks.find((p) => p.dataset.page === asked.get("page")), kind = asked.get("alert");
  if (page || kind) setTimeout(() => {
    if (page) page.click(); else ring(kind);
    stage.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 300);
}

// A few widgets on a desktop of their own: they are dragged and resized as on the real one.
// The phone on the desk: Portik's own phone page, for the same sample computer.
const phone = document.querySelector("[data-phone-page]");
if (phone) soon(phone, () => {
  const [w, h] = small ? [390, 780] : [844, 390], glass = document.createElement("div"), bar = document.querySelector(".turn-phone"), [back, next] = bar.querySelectorAll("button");
  glass.className = "glass";
  glass.style.width = `${w}px`;
  phone.append(glass);
  fit(phone, glass, w);
  // The phone's trackpad moves a pointer of its own over this page.
  let mouse = null, x = innerWidth / 2, y = innerHeight / 2, rest = 0;
  const point = ([dx, dy], click) => {
    if (!mouse) {
      document.body.insertAdjacentHTML("beforeend", '<svg class="phone-cursor" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2.5v17l4.6-4.3 2.9 6.3 3-1.4-2.9-6.2 6.2-.4z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>');
      mouse = document.body.lastElementChild;
    }
    x = Math.max(4, Math.min(innerWidth - 8, x + dx * 1.6));
    y = Math.max(4, Math.min(innerHeight - 8, y + dy * 1.6));
    mouse.style.cssText = `left:${x - 5}px;top:${y - 2}px;opacity:1`;
    if (click) document.elementFromPoint(x, y)?.closest("a[href^='#'], button, summary")?.click();
    clearTimeout(rest);
    rest = setTimeout(() => { mouse.style.opacity = 0; }, 2500);
  };
  const el = frame(glass, `phone-${lang}`, w, h, {}, (m) => {
    if (m.ready) for (const pic of phone.querySelectorAll("img")) pic.remove();
    if (m.phonePage) { bar.hidden = false; bar.querySelector("output").value = m.phonePage; back.disabled = m.first; next.disabled = m.last; }
    if (m.cursor) point(m.cursor, m.click);
    if (m.scroll) scrollBy(0, m.scroll);
    if (m.card) notice(m.card);
    if (m.open) far(m);
    afar(m);
  });
  for (const b of [back, next]) b.addEventListener("click", () => tell(el, { turnPhone: Number(b.dataset.turn) }));
});

const table = document.querySelector("[data-desk]");
if (table) {
  const W = small ? 460 : 786, H = small ? 700 : 552, glass = document.createElement("div");
  const pics = [...table.querySelectorAll("[data-kind]")], keys = [...document.querySelectorAll("[data-widget]")], open = new Map();
  let top = 1, made = false;
  glass.className = "glass";
  glass.style.width = `${W}px`;
  glass.style.height = `${H}px`;
  const press = (kind, on) => { for (const k of keys) if (k.dataset.widget === kind) k.ariaPressed = String(on); };
  const remove = (kind) => { open.get(kind)?.el.remove(); open.delete(kind); press(kind, false); };
  /** A widget's own window on the desk: where its picture was, or where there is room. */
  const add = (kind, w, h, x, y, pic) => {
    const box = { x, y, w, h };
    if (x === undefined) {
      // The spot where the fewest are in the way, the oldest first; those go, so that none lies on another.
      const list = [...open], hit = (tx, ty) => list.filter(([, o]) => tx < o.x + o.w + 8 && o.x < tx + w + 8 && ty < o.y + o.h + 8 && o.y < ty + h + 8);
      let best = Infinity, gone = [];
      find: for (let ty = 0; ty <= H - h; ty += 8) for (let tx = 0; tx <= W - w; tx += 8) {
        const now = hit(tx, ty), cost = now.reduce((sum, one) => sum + 1 + list.indexOf(one) / 100, 0);
        if (cost < best) [best, gone, box.x, box.y] = [cost, now, tx, ty];
        if (!cost) break find;
      }
      for (const [k] of gone) remove(k);
    }
    const put = () => {
      box.x = Math.max(0, Math.min(W - box.w, box.x));
      box.y = Math.max(0, Math.min(H - box.h, box.y));
      el.style.cssText += `;left:${box.x - 10}px;top:${box.y - 10}px;width:${box.w + 20}px;height:${box.h + 20}px`;
    };
    const el = frame(glass, "widget", w + 20, h + 20, { kind, id: `d-${kind}`, w, h, label: `widget-d-${kind}` }, (m) => {
      if (m.ready) pic?.remove();
      if (m.front) el.style.zIndex = ++top;
      if (m.move) { const k = table.clientWidth / W; box.x += m.move[0] / k; box.y += m.move[1] / k; put(); }
      if (m.size) { [box.w, box.h] = m.size; put(); }
      if (m.unwidget) remove(kind);
      if (m.card) notice(m.card);
      if (m.open) far(m);
      afar(m);
    });
    box.el = el;
    open.set(kind, box);
    press(kind, true);
    el.className = "f-widget";
    el.style.zIndex = ++top;
    put();
  };
  /** The windows are made only once the desk is near, or a widget is asked for. */
  const make = () => {
    if (made) return;
    made = true;
    table.append(glass);
    fit(table, glass, W);
    for (const pic of pics) {
      const at = small ? pic.dataset.phone : pic.dataset.at;
      if (!at) continue;
      const [x, y, w, h] = at.split(",").map(Number);
      add(pic.dataset.kind, w, h, x, y, pic);
    }
  };
  for (const pic of pics) if (small && !pic.dataset.phone) press(pic.dataset.kind, false);
  const toggle = (key) => {
    make();
    if (open.has(key.dataset.widget)) return remove(key.dataset.widget);
    add(key.dataset.widget, ...key.dataset.size.split(",").map(Number));
  };
  for (const key of keys) key.addEventListener("click", () => toggle(key));
  soon(table, make);
  const asked = keys.find((k) => k.dataset.widget === new URLSearchParams(location.search).get("widget")); // from the feature list
  if (asked) setTimeout(() => { make(); if (!open.has(asked.dataset.widget)) toggle(asked); table.scrollIntoView({ behavior: "smooth", block: "center" }); }, 300);
}

// The feature list and the release notes: one topic at a time, or everything that holds the words in the search box.
const find = document.getElementById("find");
if (find) {
  const fold = (s) => s.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").replace(/i̇/g, "i");
  const guide = document.querySelector(".guide"), count = document.querySelector(".count"), links = [...document.querySelectorAll(".rail a")];
  const topics = [...document.querySelectorAll(".topics section")].map((el) => ({
    el,
    name: fold(el.querySelector("h2").textContent),
    items: [...el.querySelectorAll("dl > div, .notes li")].map((item) => ({ item, text: fold(item.textContent) })),
  }));
  const show = () => {
    const words = fold(find.value).split(/\s+/).filter(Boolean), id = topics.some((t) => `#${t.el.id}` === location.hash) ? location.hash.slice(1) : topics[0].el.id;
    let hits = 0;
    for (const { el, name, items } of topics) {
      let left = 0;
      for (const { item, text } of items) {
        item.hidden = !words.every((w) => `${name} ${text}`.includes(w));
        if (!item.hidden) left++;
      }
      el.hidden = words.length ? !left : el.id !== id;
      hits += left;
    }
    guide.classList.toggle("finding", words.length > 0);
    count.textContent = !words.length ? "" : hits ? `${hits} ${count.dataset.found}` : count.dataset.none;
    for (const a of links) if (!words.length && a.hash === `#${id}`) { a.setAttribute("aria-current", "true"); a.parentElement.scrollTo({ left: a.offsetLeft - (a.parentElement.clientWidth - a.offsetWidth) / 2, behavior: "smooth" }); } else a.removeAttribute("aria-current");
  };
  /** To the start of the topic, if it is out of view or far down. */
  const bring = () => { const y = guide.getBoundingClientRect().top + scrollY - 96; if (scrollY > y || y - scrollY > innerHeight * 0.5) scrollTo({ top: y, behavior: "smooth" }); };
  document.querySelector(".guide").addEventListener("click", (e) => {
    const a = e.target.closest("a[href^='#']");
    if (!a) return;
    e.preventDefault();
    find.value = "";
    if (a.hash !== location.hash) history.pushState(null, "", a.hash);
    show();
    bring();
  });
  addEventListener("popstate", show);
  addEventListener("hashchange", show);
  find.addEventListener("input", show);
  show();
  if (location.hash) bring();
}
