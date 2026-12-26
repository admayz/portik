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

/** Puts one of Portik's windows into `into`, w by h. `on` hears what happens in it. */
function frame(into, page, w, h, options, on) {
  const el = document.createElement("iframe");
  el.src = `demo/${page}.html?${new URLSearchParams({ lang, small: small ? 1 : 0, ...options })}`;
  el.title = "Portik";
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  into.append(el);
  heard.set(el.contentWindow, (m) => {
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

const SIZE = { search: [640, 420], clipboard: [420, 560], downloads: [820, 560], calendar: [980, 600], devtools: [900, 580], assistant: [900, 580], settings: [820, 580] };

const screen = document.querySelector("[data-screen]");
if (screen) {
  const W = small ? 480 : 1460, H = small ? 680 : 790;
  const glass = document.createElement("div"), wins = screen.querySelector(".wins");
  glass.className = "glass";
  glass.style.width = `${W}px`;
  glass.style.height = `${H}px`;
  wins.remove();
  screen.append(glass);
  glass.append(wins);
  fit(screen, glass, W);
  let notch, dock;

  const close = () => { wins.replaceChildren(); for (const b of openers) b.removeAttribute("aria-pressed"); };
  const card = (title, text, icon) => {
    const box = document.createElement("div"), name = document.createElement("b"), line = document.createElement("p");
    box.className = "card";
    if (icon) { const i = new Image(44, 44); i.src = icon; i.alt = ""; box.append(i); }
    name.textContent = title;
    line.textContent = text;
    box.append(name, line);
    return box;
  };
  const show = (win, w, h, own) => {
    const room = small ? 456 : W, k = Math.min(1, room / w);
    const x = document.createElement("button");
    x.type = "button";
    x.className = "x";
    x.ariaLabel = say("Pencereyi kapat", "Close the window");
    x.addEventListener("click", close);
    if (small) x.style.scale = 1 / k;
    if (small || !own) win.append(x); // most windows have a button of their own, too small only on a phone
    win.style.cssText = `width:${w}px;height:${h ? `${h}px` : "auto"};transform:translate(-50%, -50%) scale(${k})`;
    wins.replaceChildren(win);
  };
  const open = (page, mode) => {
    close();
    if (notch) tell(notch, { away: true });
    const win = document.createElement("div");
    win.className = "win";
    for (const b of openers) if (b.dataset.open === page) b.setAttribute("aria-pressed", "true");
    // The screenshot tool covers the whole screen, as on a real one.
    const [w, h] = page === "shot" ? (small ? [1000, 620] : [1120, 640]) : small && page !== "search" && page !== "clipboard" ? [700, 620] : SIZE[page];
    show(win, w, h, page !== "search" && page !== "shot");
    frame(win, page, w, h, mode ? { mode } : {}, (m, el) => { if (m.ready) greet(page, el); if (m.close) close(); if (m.open) open(m.open, m.mode); });
  };
  const hear = (m) => {
    if (m.open) return open(m.open, m.mode);
    if (!m.app && !m.windows) return;
    close();
    const win = document.createElement("div");
    win.className = "win";
    win.append(m.app
      ? card(m.app.name, say("Bu bir örnek uygulama. Senin bilgisayarında burada kendi uygulamaların durur.", "This is a sample app. On your computer your own apps are here."), m.app.icon)
      : m.windows === "start"
        ? card(say("Başlat menüsü", "Start menu"), say("Bu düğme Windows'un kendi Başlat menüsünü açar.", "This button opens Windows' own Start menu."))
        : card(say("Görev görünümü", "Task view"), say("Bu düğme açık pencerelerini yan yana gösterir.", "This button shows your open windows side by side.")));
    show(win, 380);
  };

  const openers = [...document.querySelectorAll("[data-open]")];
  for (const b of openers) b.addEventListener("click", () => {
    open(b.dataset.open);
    const box = screen.getBoundingClientRect();
    if (box.top < 60) scrollBy({ top: box.top - 84, behavior: "smooth" });
  });
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  screen.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".win")) return;
    close();
    for (const el of [notch, dock]) if (el) tell(el, { away: true });
  });

  const start = () => {
    const swap = (cls) => (m) => { if (m.ready) screen.querySelector(cls)?.remove(); hear(m); };
    notch = frame(glass, "index", W, 420, { page: 1 }, swap(".on-notch"));
    notch.className = "f-notch";
    // On a phone the middle of the dock shows, with the apps in it.
    dock = frame(glass, "dock", 1460, small ? 420 : 600, {}, swap(".on-dock"));
    dock.className = "f-dock";
    if (!small) for (const [kind, w, h, x, y] of [["weather", 320, 200, 40, 280], ["todo", 230, 200, 1180, 280]]) {
      const el = frame(glass, "widget", w + 20, h + 20, { kind, id: "t", w, h, label: "widget-t" }, hear);
      el.className = "f-widget";
      el.style.cssText += `left:${x}px;top:${y}px`;
    }
  };
  if (document.readyState === "complete") start(); else addEventListener("load", start);
}

// The notch pages: a click opens that page in a working notch. Until it is there the pictures change.
const stage = document.querySelector("[data-stage]");
if (stage) {
  const turn = (tab) => {
    tell(notch, { page: tab });
    if (tab === 10) setTimeout(() => tell(notch, { type: say("Toplantı saat kaçta başlıyor?", "What time does the meeting start?") }), 900);
  };
  const picks = [...document.querySelectorAll("[data-page]")], shots = [...stage.querySelectorAll("[data-shot]")];
  const W = small ? 480 : 820, glass = document.createElement("div");
  glass.className = "glass";
  let notch, ready = false;
  const wake = (tab) => {
    if (notch) return;
    stage.append(glass);
    glass.style.width = `${W}px`;
    fit(stage, glass, W);
    notch = frame(glass, "index", W, 460, { page: tab }, (m) => {
      if (!m.ready) return;
      ready = true;
      for (const s of shots) s.remove();
      turn(Number(picks.find((p) => p.ariaPressed === "true").dataset.tab));
    });
  };
  for (const pick of picks) pick.addEventListener("click", () => {
    for (const p of picks) p.ariaPressed = String(p === pick);
    for (const s of shots) s.hidden = s.dataset.shot !== pick.dataset.page;
    wake(pick.dataset.tab);
    if (ready) turn(Number(pick.dataset.tab));
  });
  new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); wake(0); } }, { rootMargin: "300px" }).observe(stage);
}

// Pictures of windows that start working when they are clicked.
const wake = (box, text) => {
  let el = box.querySelector("iframe");
  if (el) return text !== undefined && tell(el, { type: text });
  const w = Number(box.dataset.w), h = Number(box.dataset.h), glass = document.createElement("div");
  glass.className = "glass";
  box.append(glass);
  fit(box, glass, w);
  box.classList.add("on");
  el = frame(glass, box.dataset.live, w, h, {}, (m, el) => { if (!m.ready) return; box.querySelector("img").style.visibility = "hidden"; if (text !== undefined) tell(el, { type: text }); else greet(box.dataset.live, el); });
};
for (const box of document.querySelectorAll("[data-live]")) box.addEventListener("click", () => wake(box));
for (const b of document.querySelectorAll("[data-type]")) b.addEventListener("click", () => wake(document.querySelector("[data-live=search]"), b.dataset.type));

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
