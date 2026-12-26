const root = document.documentElement, lang = root.lang;
const say = (tr, en) => (lang === "tr" ? tr : en);

// Dark or light. The page starts with the visitor's last choice, or the system's.
document.querySelector(".theme").addEventListener("click", () => {
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch { /* then only for this page */ }
});
const menu = document.querySelector(".menu");
document.addEventListener("click", (e) => { if (!menu.contains(e.target) || e.target.closest("a")) menu.open = false; });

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
  el.src = `demo/${page}.html?${new URLSearchParams({ lang, small: small ? 1 : 0, ...options })}#${known()}`;
  el.title = "Portik";
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  into.append(el);
  const self = el.contentWindow;
  heard.set(self, (m) => {
    if (m.hello) tell(el, { world });
    if (m.share) { Object.assign(world, m.share); others(self, { share: m.share }); }
    if (m.emit) others(self, { emit: m.emit });
    if (m.store) { if (m.store[1] === null) delete settings[m.store[0]]; else settings[m.store[0]] = m.store[1]; others(self, { store: m.store }); }
    // The notch and dock are see-through around what they draw: there the click goes to what is behind them.
    if (m.parts) el.style.clipPath = `path("${m.parts.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join("")}")`;
    if (m.ready) el.classList.add("ready");
    on(m, el);
  });
  return el;
}
const tell = (el, message) => el.contentWindow?.postMessage(message, "*");
/** The toolbox opens on JSON: something to format. */
const greet = (page, el) => { if (page === "devtools") tell(el, { type: '{"name":"Portik","version":"1.0.1","shortcuts":{"search":"Alt+Space","ask":"Alt+Shift+A"},"widgets":16}' }); };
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
let tellNotch = () => {}, hear = () => {}, seen = false; // what the first screen does with a window's words, and whether it is in view

const SIZE = { search: [640, 420], clipboard: [420, 560], downloads: [820, 560], calendar: [980, 600], devtools: [900, 580], assistant: [900, 580], settings: [820, 580], "claude-usage": [760, 560] };

/**
 * A place for Portik's windows, one at a time: a box drawn `W` wide. `size` gives a window its width and height there,
 * `on` hears what the window says, `changed` which window is open now (null when it closes).
 */
function place(box, W, height, size, on, changed) {
  const wins = document.createElement("div");
  wins.className = "wins";
  let win = null;
  // A closed window stays for a moment, out of sight: what it still has to say (a file saved, a timer set) is heard.
  const drop = () => { const old = win; win = null; if (old) { old.hidden = true; setTimeout(() => old.remove(), 4000); } };
  const close = () => { if (win) { drop(); changed(null); } };
  const show = (next, page, w, h, own) => {
    drop();
    win = next;
    win.className = "win";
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
    show(own, page, w, h, page !== "search" && page !== "shot");
    let large = false;
    frame(own, page, w, h, { trap: 1, ...(mode ? { mode } : {}), ...more }, (m, el) => {
      if (m.ready) { greet(page, el); first?.(el); }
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
    show(own, "record", 420, 56, true);
    own.style.top = "78%";
    frame(own, "shot", 420, 56, { label: "rec" }, (m) => { if (m.close && own === win) close(); said(m); });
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
  return { wins, open, close, said, page: () => win };
}
/** What windows further down the page say to the notch is out of sight there: it shows at the foot of the page too. */
const afar = (m) => {
  if (m.emit?.[0] === "notification-toast" && !seen) notice({ title: m.emit[1].title, text: m.emit[1].body });
  if (m.emit?.[0] === "notch-ask") scrollTo({ top: 0, behavior: "smooth" }); // that page is in the notch
  if (m.restart || m.forget) hear(m);
};

const screen = document.querySelector("[data-screen]");
if (screen) {
  // It is drawn 1460 wide (480 on a phone) and scaled; as tall as its box asks.
  const W = small ? 480 : 1460;
  let H = small ? 680 : 790;
  const glass = document.createElement("div");
  glass.className = "glass";
  glass.style.width = `${W}px`;
  new ResizeObserver(() => { H = Math.round(screen.clientHeight * W / screen.clientWidth); glass.style.height = `${H}px`; }).observe(screen);
  screen.append(glass);
  fit(screen, glass, W);
  let notch, dock;
  tellNotch = (event) => tell(notch, { emit: event });

  /** In smart mode the notch and dock step aside for a window. */
  const covered = (on) => { if (notch) tell(notch, { emit: ["notch-overlap", on] }); if (dock) tell(dock, { emit: ["dock-overlap", on] }); };
  // The screenshot tool covers the whole screen, as on a real one.
  const size = (page) => page === "shot" ? (small ? [1000, 620] : [1120, 640]) : small && page !== "search" && page !== "clipboard" ? [700, 620] : SIZE[page];
  const desk = place(screen, W, () => H, size, (m) => hear(m), (page) => { covered(!!page); if (page && notch) tell(notch, { away: true }); });
  glass.append(desk.wins);
  // The desktop's widgets: each is a window of its own, moved and resized as on a real one.
  const widgets = new Map();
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
    widgets.set(w.id, w);
    at(x, y);
  };
  hear = (m) => {
    if (m.widget) put(m.widget);
    if (m.unwidget) { widgets.get(m.unwidget)?.el.remove(); widgets.delete(m.unwidget); tell(dock, { unwidget: m.unwidget }); }
    if (m.widgetPage !== undefined) { page = m.widgetPage; for (const w of widgets.values()) w.el.hidden = w.page !== page; }
    if (m.desktop) desk.close();
    if (m.forget) for (const k in settings) delete settings[k];
    if (m.restart || m.forget) { desk.close(); for (const el of [notch, dock]) { el.classList.remove("ready"); el.src = `${el.src.split("#")[0]}&again=${Date.now()}#${encodeURIComponent(JSON.stringify(settings))}`; } }
  };

  // The shortcuts work here too, where the browser leaves them to the page.
  const KEYS = { KeyS: ["shot"], KeyV: ["shot", "record"], KeyC: ["shot", "color"], KeyT: ["shot", "translate"], KeyI: ["downloads"] };
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") desk.close();
    const what = e.altKey && e.shiftKey && KEYS[e.code];
    if (what) { e.preventDefault(); desk.open(...what); scrollTo({ top: 0, behavior: "smooth" }); }
  });
  screen.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".win")) return;
    desk.close();
    for (const el of [notch, dock]) if (el) tell(el, { away: true });
  });

  // Where the pointer is while it is off the notch: Portik asks before it closes.
  const edge = {};
  const near = (el, event, on) => { if (edge[event] !== on) { edge[event] = on; tell(el, { emit: [event, on] }); } };
  const point = (e) => {
    const box = screen.getBoundingClientRect(), k = box.width / W;
    tell(notch, { pointer: e ? [(e.clientX - box.left) / k, (e.clientY - box.top) / k] : null });
    // At the edge of the screen a hidden notch or dock comes back.
    const y = e ? (e.clientY - box.top) / k : H / 2;
    near(notch, "notch-edge-hover", y < 8 || (!!edge["notch-edge-hover"] && y < 90));
    near(dock, "dock-edge-hover", y > H - 8 || (!!edge["dock-edge-hover"] && y > H - 110));
  };
  screen.addEventListener("pointermove", (e) => { if (notch) point(e); });
  screen.addEventListener("pointerleave", () => { if (notch) point(); });
  // Turning the wheel over the notch changes its page. It shrinks and grows under the pointer, so the page stays put around it too.
  screen.addEventListener("wheel", (e) => { if (e.clientY - screen.getBoundingClientRect().top < screen.clientHeight * 0.45 && Date.now() - turned < 1200) e.preventDefault(); }, { passive: false });
  let turned = 0;

  const start = () => {
    const swap = (cls) => (m, el) => {
      if (m.ready) screen.querySelector(cls)?.remove();
      if (m.ready && small && el === dock) tell(dock, { unwidget: "t" }); // the weather widget the sample data starts with
      desk.said(m);
    };
    notch = frame(glass, "index", W, 420, { page: 1, trap: 1 }, (m) => { if (m.turn) turned = Date.now(); swap(".on-notch")(m); });
    notch.className = "f-notch";
    // On a phone the middle of the dock shows, with the apps in it.
    dock = frame(glass, "dock", 1460, small ? 420 : 600, { trap: 1 }, swap(".on-dock"));
    dock.className = "f-dock";
    if (small) return; // no room for widgets at first
    put({ id: "t", kind: "weather", page: 0, w: 320, h: 200 }, 40, 280);
    put({ id: "todo", kind: "todo", page: 0, w: 230, h: 200 }, 1180, 280);
  };
  // The bar shows whole once the first screen, where the notch hangs, is behind.
  const bar = document.querySelector(".bar");
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; bar.classList.toggle("over", seen); }, { rootMargin: "-50% 0px 0px" }).observe(screen);

  if (document.readyState === "complete") start(); else addEventListener("load", start);
}

/** Opens a window among those of the list above. */
let there = () => {};
const far = (m) => { there(m.open, m.mode); document.querySelector("[data-board]").scrollIntoView({ behavior: "smooth", block: "center" }); };

/** Runs `go` once `el` is about to come into view. */
const soon = (el, go) => new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); go(); } }, { rootMargin: "300px" }).observe(el);

// Portik's windows, picked from a list. A picture stands in for each until it works.
const board = document.querySelector("[data-board]");
if (board) {
  const W = small ? 480 : 1120, H = small ? 480 : 760, glass = document.createElement("div");
  const tabs = [...document.querySelectorAll("[data-tool]")], pics = [...board.querySelectorAll("[data-pic]")], abouts = [...document.querySelectorAll("[data-about]")];
  const again = board.querySelector(".again");
  let now = "search";
  const picture = (page) => { for (const p of pics) p.hidden = p.dataset.pic !== page; };
  const size = (page) => {
    const pic = pics.find((p) => p.dataset.pic === page);
    return small ? (page === "shot" ? [1000, 620] : page === "search" || page === "clipboard" ? SIZE[page] : [700, 620]) : pic ? [pic.width, pic.height] : SIZE[page];
  };
  const desk = place(board, W, () => H, size, afar, (page) => {
    again.hidden = !!page;
    if (!tabs.some((t) => t.dataset.tool === page)) return picture(null); // closed, or a window of a window
    now = page;
    picture(page);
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
    desk.open(page, mode, (el) => { picture(null); if (text !== undefined) tell(el, { type: text }); }, more);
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
  soon(board, () => { if (!started) open("search", null, say("150 euro", "150 eur"), { quiet: 1 }); });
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
    if (tab === 10) setTimeout(() => tell(notch, { type: say("Toplantı saat kaçta başlıyor?", "What time does the meeting start?") }), 900);
  };
  const wake = (tab) => {
    if (notch) return;
    stage.append(glass);
    glass.style.width = `${W}px`;
    fit(stage, glass, W);
    notch = frame(glass, "index", W, 460, { page: tab }, (m) => {
      if (m.card) notice(m.card);
      if (m.open) far(m);
      afar(m);
      if (!m.ready) return;
      ready = true;
      for (const s of shots) s.remove();
      turn(Number(picks.find((p) => p.ariaPressed === "true").dataset.tab));
    });
  };
  for (const pick of picks) pick.addEventListener("click", () => {
    for (const p of picks) p.ariaPressed = String(p === pick);
    for (const x of [...shots, ...lines]) x.hidden = (x.dataset.shot ?? x.dataset.line) !== pick.dataset.page;
    wake(pick.dataset.tab);
    if (ready) turn(Number(pick.dataset.tab));
  });
  soon(stage, () => wake(0));
}

// A few widgets on a desktop of their own: they are dragged and resized as on the real one.
const table = document.querySelector("[data-desk]");
if (table) soon(table, () => {
  const W = small ? 460 : 786, H = small ? 700 : 552, glass = document.createElement("div");
  let top = 1;
  glass.className = "glass";
  glass.style.width = `${W}px`;
  glass.style.height = `${H}px`;
  table.append(glass);
  fit(table, glass, W);
  for (const pic of table.querySelectorAll("[data-kind]")) {
    const at = small ? pic.dataset.phone : pic.dataset.at;
    if (!at) continue;
    let [x, y, w, h] = at.split(",").map(Number);
    const put = () => {
      x = Math.max(0, Math.min(W - w, x));
      y = Math.max(0, Math.min(H - h, y));
      el.style.cssText += `;left:${x - 10}px;top:${y - 10}px;width:${w + 20}px;height:${h + 20}px`;
    };
    const { kind } = pic.dataset, el = frame(glass, "widget", w + 20, h + 20, { kind, id: `d-${kind}`, w, h, label: `widget-d-${kind}` }, (m) => {
      if (m.ready) pic.remove();
      if (m.front) el.style.zIndex = ++top;
      if (m.move) { const k = table.clientWidth / W; x += m.move[0] / k; y += m.move[1] / k; put(); }
      if (m.size) { [w, h] = m.size; put(); }
      if (m.unwidget) el.remove();
      if (m.card) notice(m.card);
      if (m.open) far(m);
      afar(m);
    });
    el.className = "f-widget";
    put();
  }
});

// The search box on the feature list: keeps the items that hold every word.
const find = document.getElementById("find");
if (find) {
  const fold = (s) => s.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").replace(/i̇/g, "i");
  const topics = [...document.querySelectorAll(".topics section")].map((el) => ({
    el,
    name: fold(el.querySelector("h2").textContent),
    items: [...el.querySelectorAll("dl > div")].map((item) => ({ item, text: fold(item.textContent) })),
  }));
  find.addEventListener("input", () => {
    const words = fold(find.value).split(/\s+/).filter(Boolean);
    let any = false;
    for (const { el, name, items } of topics) {
      let left = 0;
      for (const { item, text } of items) {
        item.hidden = !words.every((w) => `${name} ${text}`.includes(w));
        if (!item.hidden) left++;
      }
      el.hidden = !left;
      any ||= left > 0;
    }
    document.querySelector(".none").hidden = any;
  });
}
