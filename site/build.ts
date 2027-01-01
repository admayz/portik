/**
 * Builds the website into site/dist:  bun site/build.ts
 *
 * The download button, the feature list and the release notes follow the last published version: its files come from the
 * GitHub release, the texts from src/settings/guide.ts and src/changelog.json as they were in that version. So nothing
 * that is only on main shows up here. The rest of the page is in texts.ts, the pictures come from scripts/site-shots.mjs.
 *
 * The notch, dock and windows that can be clicked are that version's own pages, built here into site/dist/demo. demo.js
 * stands in for the part of Portik that runs on Windows.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GuideTopic } from "../src/settings/guide";
import { scene } from "./scene";
import { ALERTS, ASK, BUTTONS, COMPARE, DESK, DOCK, FAQ, GAPS, KEYBOARD, KEYS, NEEDS, PAGES, PARTS, PHONE, STYLES, SWITCHES, T, THEMES, TOOLS as ALL_TOOLS, TOPICS } from "./texts";

const REPO = "admayz/portik", GITHUB = `https://github.com/${REPO}`, SITE = "https://admayz.github.io/portik/";
const HERE = import.meta.dir, OUT = join(HERE, "dist");
type Lang = 0 | 1;
type Change = { version: string; date: string; prerelease?: boolean } & Record<"tr" | "en", { added: string[]; fixed: string[] }>;
type Release = { tag_name: string; assets: { name: string; size: number; browser_download_url: string }[] };

const token = process.env.GITHUB_TOKEN;
const reply = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
if (!reply.ok) throw new Error(`The last release could not be read: ${reply.status}`);
const release = (await reply.json()) as Release;
const asset = (match: RegExp) => {
  const found = release.assets.find((a) => match.test(a.name));
  if (!found) throw new Error(`${release.tag_name} has no file like ${match}`);
  return found;
};
const setup = asset(/^Portik-Setup-.*\.exe$/), portable = asset(/portable.*\.zip$/), sums = asset(/^SHA256SUMS/);

/** What the site shows: the released version. SITE_REF=origin/main looks at what comes next, on your own computer. */
const REF = process.env.SITE_REF || release.tag_name;
const git = (...args: string[]) => execFileSync("git", args, { cwd: join(HERE, ".."), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const atRelease = (path: string) => git("show", `${REF}:${path}`);
/** Whether that version has a feature: whether it has the file the feature came with. */
const has = (path?: string) => { if (!path) return true; try { git("cat-file", "-e", `${REF}:${path}`); return true; } catch { return false; } };
const TOOLS = ALL_TOOLS.filter(([, , , , , since]) => has(since));
const changes = (JSON.parse(atRelease("src/changelog.json")) as Change[]).filter((c) => !c.prerelease);
const temp = mkdtempSync(join(tmpdir(), "portik-site-"));
writeFileSync(join(temp, "guide.ts"), atRelease("src/settings/guide.ts"));
const { GUIDE } = (await import(join(temp, "guide.ts"))) as { GUIDE: GuideTopic[] };
rmSync(temp, { recursive: true });

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const keys = (s: string) => s.split("+").map((k) => `<kbd>${esc(k)}</kbd>`).join("");
/** `code` in a guide text is a key or something to type. */
const rich = (s: string) => esc(s).replace(/`([^`]+)`/g, "<kbd>$1</kbd>");

/** The app's own words for the dock's settings, in both languages. */
const LOCALES = ["tr", "en"].map((l) => JSON.parse(atRelease(`src/locales/${l}.json`)) as Record<string, string>);

/** The widgets of the dock's library: kind, its name in both languages, and its size (widgets.rs). */
function widgetKinds(): [kind: string, name: [string, string], size: string][] {
  if (!has("src/components/DockMore.tsx")) return [];
  const english = new Map(atRelease("src/uiEnglish.ts").split("\n").map((l) => l.split(" ~ ") as [string, string]));
  const rust = atRelease("src-tauri/src/widgets.rs");
  const size = new Map([...rust.matchAll(/"(\w+)" => (?:Some\(\[\([^)]*\), )?\((\d+)\.0, (\d+)\.0\)/g)].map(([, kind, w, h]) => [kind, `${w},${h}`]));
  return [...atRelease("src/components/DockMore.tsx").matchAll(/\{ kind: "(\w+)", name: "([^"]+)"/g)]
    .filter(([, kind]) => size.has(kind)).map(([, kind, tr]) => [kind, [tr, english.get(tr) ?? tr], size.get(kind)!]);
}
const WIDGETS = widgetKinds();

/** The dock's layout editor. The rules are the app's own src/dockLayout.ts, made into a script the page can run. */
function dockParts(lang: Lang) {
  const t = (k: keyof typeof T) => esc(T[k][lang]), word = (k: string) => esc(LOCALES[lang][k]);
  const ts = new Bun.Transpiler({ loader: "ts" }), source = atRelease("src/dockLayout.ts");
  const logic = `window.dockLayout = (() => {\n${ts.transformSync(source).replace(/^export /gm, "")}return { ${ts.scan(source).exports.join(", ")} };\n})();`;
  const chip = ([id, d]: [string, string]) => {
    const name = word(`dock.part.${id}`), own = SWITCHES[id];
    return `<li class="part" data-part="${id}" data-name="${name}"${own ? ` data-switch="${own[0]}" data-usual="${own[1]}"` : ""}><button type="button" class="grab" aria-describedby="part-keys">${icon(d)}<span>${name}</span></button>${id === "apps" ? "" : `<button type="button" class="out" aria-label="${word("widgets.remove")}: ${name}" title="${word("widgets.remove")}">×</button>`}</li>`;
  };
  const zone = (id: string, name: string, more = "") => `<div class="zone ${id}" data-zone="${id}"><b>${name}</b><ul aria-label="${name}">${more}</ul></div>`;
  const pair = (legend: string, buttons: string) => `<fieldset><legend>${legend}</legend><div class="pair">${buttons}</div></fieldset>`;
  return `<div class="tile parts" data-parts data-moved="${t("partMoved")}" data-out="${t("partOut")}">
<div><h3>${t("partsHead")}</h3><p>${t("partsText")}</p></div>
<div class="ways">${pair(word("dock.width"), ["auto", "wide", "full"].map((v) => `<button type="button" data-set="portik-dock-width" data-value="${v}" aria-pressed="${v === "auto"}">${word(`dock.width.${v}`)}</button>`).join(""))}
${pair(word("dock.appsAt"), ["left", "middle"].map((z) => `<button type="button" data-apps="${z}" aria-pressed="${z === "middle"}">${word(`dock.zone.${z}`)}</button>`).join(""))}</div>
<div class="zones">${["left", "middle", "right"].map((z) => zone(z, word(`dock.zone.${z}`))).join("")}</div>
${zone("off", word("dock.layout.off"), Object.entries(PARTS).map(chip).join(""))}
<span class="sr" id="part-keys">${t("partKeys")}</span><span class="sr" role="status"></span>
</div>
<script>${logic}</script>`;
}

/** Width and height out of a WebP file's header. */
function size(path: string): [number, number] {
  const b = readFileSync(path), kind = b.toString("latin1", 12, 16);
  if (kind === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  throw new Error(`${path}: unknown WebP kind ${kind}`);
}
/** Drawn at twice the size, so half of it is its natural width on the page. */
function img(name: string, lang: Lang, alt: string, more = 'loading="lazy"') {
  // Portik's windows are light by day and dark by night, as the page is. A picture that is not shown doesn't load.
  if (existsSync(join(HERE, `img/${name}-dark-tr.webp`))) return one(`${name}-dark`, lang, alt, `class="night" loading="lazy"`) + one(name, lang, alt, `class="day" ${more || 'loading="lazy"'}`);
  return one(name, lang, alt, more);
}
function one(name: string, lang: Lang, alt: string, more: string) {
  const file = `${name}-${lang ? "en" : "tr"}.webp`, [w, h] = size(join(HERE, "img", file));
  return `<img src="img/${file}" width="${Math.round(w / 2)}" height="${Math.round(h / 2)}" alt="${esc(alt)}" ${more}>`;
}

const icon = (d: string, cls = "") => `<svg${cls && ` class="${cls}"`} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const SUN = icon("M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4", "sun");
const MOON = icon("M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z", "moon");
const DOWN = icon("M12 4v11M7 11l5 5 5-5M5 20h14"), MENU = icon("M4 8h16", "a") + icon("M4 16h16", "b");

const HOME = ["index.html", "en.html"], ALL = ["ozellikler.html", "features.html"], RELEASES = ["surumler.html", "releases.html"];

function page(lang: Lang, files: string[], title: string, body: string, home: boolean) {
  const t = (k: keyof typeof T) => esc(T[k][lang]);
  const other = lang ? "tr" : "en";
  const links = `<a href="${ALL[lang]}">${t("features")}</a><a href="${HOME[lang]}#news">${t("news")}</a><a href="${GITHUB}">${t("source")}</a>`;
  const entry = (href: string, d: string, name: string, line: string) => `<a href="${href}">${icon(d)}<span><b>${name}</b>${line}</span></a>`;
  const menu = entry(`${HOME[lang]}#tools`, "M4 5h16v11H4zM9 20h6M12 16v4", t("tools"), t("menuTools"))
    + entry(ALL[lang], "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", t("features"), t("menuFeatures"))
    + entry(`${HOME[lang]}#news`, "M12 3l2 6.5L20.5 12 14 14l-2 7-2-7-6.5-2L10 9.5z", t("news"), `${t("version")} ${esc(changes[0].version)}`)
    + entry(`${HOME[lang]}#download`, "M12 4v11M7 11l5 5 5-5M5 20h14", t("install"), t("menuInstall"))
    + entry(`${HOME[lang]}#faq`, "M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", t("faq"), t("menuFaq"))
    + `<a class="out" href="${GITHUB}">${t("code")}, GitHub${icon("M8 16l8-8M9 8h7v7")}</a>`;
  const url = (f: string) => SITE + (f === "index.html" ? "" : f);
  return `<!doctype html>
<html lang="${lang ? "en" : "tr"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="google-site-verification" content="cw6QoBCbew06LXaWsFJgs78DpWtXgq1I4uXWnVTjSzg">
<title>${esc(title)}</title>
<meta name="description" content="${t("description")}">
<link rel="canonical" href="${url(files[lang])}">
<link rel="alternate" hreflang="tr" href="${url(files[0])}">
<link rel="alternate" hreflang="en" href="${url(files[1])}">
<link rel="alternate" hreflang="x-default" href="${url(files[1])}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${t("description")}">
<meta property="og:url" content="${url(files[lang])}">
<meta property="og:image" content="${SITE}img/og-${lang ? "en" : "tr"}.jpg">
<meta name="twitter:card" content="summary_large_image">
<script>(() => { let t; try { t = localStorage.getItem("theme"); } catch {} document.documentElement.dataset.theme = t || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); })()</script>
<link rel="icon" href="logo.svg" type="image/svg+xml">
<link rel="preload" href="fonts/latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="style.css">
</head>
<body class="${home ? "home" : "inner"}">
<a class="skip" href="#main">${t("skip")}</a>
<header class="bar${home ? " over" : ""}"><div>
<a class="name" href="${HOME[lang]}"><img src="logo.svg" width="32" height="32" alt="">Portik</a>
<nav class="links">${links}</nav>
<a class="lang" href="${files[1 - lang]}" hreflang="${other}" lang="${other}" title="${t("other")}">${other.toUpperCase()}</a>
<button type="button" class="theme" aria-label="${t("theme")}" title="${t("theme")}">${MOON}${SUN}</button>
<a class="get" href="${esc(setup.browser_download_url)}">${DOWN}<span>${t("get")}</span></a>
<details class="menu"><summary aria-label="${t("menu")}">${MENU}</summary><nav>${menu}</nav></details>
</div></header>
${body}
<footer>${scene("foot")}<div>
<div class="brand"><a class="name" href="${HOME[lang]}"><img src="logo.svg" width="44" height="44" alt="">Portik</a>
<p>${t("tagline")}</p>
<a class="button" href="${esc(setup.browser_download_url)}">${DOWN}${t("download")}</a></div>
<nav aria-label="Portik"><h2>Portik</h2><a href="${ALL[lang]}">${t("features")}</a><a href="${HOME[lang]}#news">${t("news")}</a><a href="${HOME[lang]}#download">${t("install")}</a><a href="${HOME[lang]}#faq">${t("faq")}</a><a href="${esc(portable.browser_download_url)}">${t("portable")}</a></nav>
<nav aria-label="${t("project")}"><h2>${t("project")}</h2><a href="${GITHUB}">${t("code")}</a><a href="${RELEASES[lang]}">${t("releases")}</a><a href="${GITHUB}/issues">${t("report")}</a><a href="${GITHUB}/blob/main/LICENSE">${t("licence")}</a></nav>
</div></footer>
<script src="site.js"></script>
</body>
</html>
`;
}

/** What a version added and fixed; `most` lines of each, or all. */
function notes(c: Change, lang: Lang, most = Infinity) {
  const list = (name: "added" | "fixed") => {
    const lines = c[lang ? "en" : "tr"][name].slice(0, most);
    return lines.length ? `<div class="${name}"><h3>${esc(T[name][lang])}</h3><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></div>` : "";
  };
  return `<div class="notes">${list("added") + list("fixed")}</div>`;
}
const day = (d: string, lang: Lang) => new Date(`${d}T12:00`).toLocaleDateString(lang ? "en-GB" : "tr-TR", { day: "numeric", month: "long", year: "numeric" });

/** The phone as a panel on the desk. */
function phone(lang: Lang) {
  const t = (k: keyof typeof T) => esc(T[k][lang]);
  return `<section class="by-phone" id="phone">
<div class="cover">${scene("phone")}<div class="phone"><div data-phone-page>${img("phone", lang, T.phoneAlt[lang])}</div></div>
<p class="turn-phone" hidden><button type="button" data-turn="-1" aria-label="${t("before")}">${icon("M15 5l-7 7 7 7")}</button><output></output><button type="button" data-turn="1" aria-label="${t("next")}">${icon("M9 5l7 7-7 7")}</button></p></div>
<div class="tile"><h2>${t("phone")}</h2><p>${t("phoneText")}</p>
<dl>${PHONE.filter(([, , , since]) => has(since)).map(([d, n, x]) => `<div>${icon(d)}<dt>${esc(n[lang])}</dt><dd>${esc(x[lang])}</dd></div>`).join("")}</dl></div>
</section>
`;
}

function home(lang: Lang) {
  const t = (k: keyof typeof T) => esc(T[k][lang]);
  const mb = `${Math.round(setup.size / 1048576)} MB`;
  const last = changes[0];
  return page(lang, HOME, T.title[lang], `<main id="main">
<section class="desktop" aria-label="${t("screen")}">
<div class="screen" data-screen>${scene("top")}
<div class="hero">
<h1>${t("heading")}</h1>
<p>${t("lead")}</p>
<div class="go"><a class="button" href="${esc(setup.browser_download_url)}">${DOWN}${t("download")}</a><button type="button" class="play" data-tour><i>${icon("M8 5.5v13l11-6.5z")}</i>${t("tour")}</button></div>
<small>${t("version")} ${esc(last.version)}, ${mb}</small>
</div>
${img("notch-music", lang, T.heroAlt[lang], 'class="on-notch" fetchpriority="high"')}
<div class="on-dock">${img("dock", lang, T.dockAlt[lang], "")}</div>
</div>
</section>

<section class="tools" id="tools">
<div class="head"><h2>${t("tools")}</h2><p>${t("toolsText")}</p></div>
<div class="rail" role="group" aria-label="${t("tools")}">${TOOLS.map(([page, d, name, key], i) => `<button type="button" data-tool="${page}" aria-pressed="${i === 0}">${icon(d)}<span>${esc(name[lang])}</span>${key ? `<small>${keys(key[lang])}</small>` : ""}</button>`).join("")}</div>
<div class="board" data-board>${scene("board")}${img("search", lang, "")}<button type="button" class="again" hidden>${t("again")}</button></div>
<div class="about" aria-live="polite">${TOOLS.map(([page, , , , x], i) => `<div data-about="${page}"${i ? " hidden" : ""}><p>${esc(x[lang])}</p>${page === "search" ? `<p class="ask"><span>${t("type")}</span>${ASK.map(([q, a]) => `<button type="button" data-type="${esc(q[lang])}" title="${esc(a[lang])}">${esc(q[lang])}</button>`).join("")}</p>` : ""}</div>`).join("")}</div>
</section>

<section class="notch" id="notch">
<div class="head"><h2>${t("notch")}</h2><p>${t("notchText")}</p></div>
<div class="stage">${scene("stage")}<div class="hang" data-stage>${PAGES.filter(([id]) => existsSync(join(HERE, `img/${id}-tr.webp`))).map(([id, , name, line], i) => img(id, lang, `${name[lang]}: ${line[lang]}`, `data-shot="${id}"${i === 0 ? "" : " hidden"}`)).join("")}</div>
<div class="turn">${PAGES.map(([id, , , line], i) => `<p data-line="${id}"${i ? " hidden" : ""}>${esc(line[lang])}</p>`).join("")}
<div class="picks">${PAGES.map(([id, tab, name, , d], i) => `<button type="button" data-page="${id}" data-tab="${tab}" aria-pressed="${i === 0}">${icon(d)}${esc(name[lang])}</button>`).join("")}</div></div></div>
<div class="tile alerts" id="alerts"><h3>${t("alerts")}</h3><div class="chips">${ALERTS.filter(([, , since]) => has(since)).map(([kind, name]) => `<button type="button" data-alert="${kind}">${esc(name[lang])}</button>`).join("")}</div></div>
</section>

<section class="halves">
<div class="tile dock"><h2>${t("dock")}</h2><p>${t("dockText")}</p>
<dl>${DOCK.filter(([, , , since]) => has(since)).map(([d, n, x]) => `<div>${icon(d)}<dt>${esc(n[lang])}</dt><dd>${esc(x[lang])}</dd></div>`).join("")}</dl></div>
<div class="tile widgets" id="widgets">${scene("desk")}<h2>${t("widgets")}</h2><p>${t("widgetsText")}</p>
<div class="desk" data-desk>${DESK.map(([kind, x, y, w, h, phone]) => img(`widget-${kind}`, lang, "", `loading="lazy" data-kind="${kind}" data-at="${[x, y, w, h]}" data-phone="${phone}" style="left:${(x / 7.86).toFixed(2)}%;top:${(y / 5.52).toFixed(2)}%;width:${(w / 7.86).toFixed(2)}%"`)).join("")}</div>
<div class="chips" role="group" aria-label="${t("widgets")}">${WIDGETS.map(([kind, name, size]) => `<button type="button" data-widget="${kind}" data-size="${size}" aria-pressed="${DESK.some(([k]) => k === kind)}">${icon("M5 12.5l4.5 4.5L19 7.5")}${esc(name[lang])}</button>`).join("")}</div></div>
</section>

${has("src-tauri/src/phone_desk.rs") ? phone(lang) : ""}
<section class="design" id="design">
<div class="head"><h2>${t("design")}</h2><p>${t("designText")}</p></div>
<div class="tile" data-look>
<fieldset><legend>${t("colour")}<output>${has("src/look.css") ? "Portik" : esc(THEMES[0][0][lang])}</output></legend><div class="swatches">${has("src/look.css") ? `<button type="button" data-theme-of="coast" aria-pressed="true" aria-label="Portik" title="Portik" style="--back:#0f1120;--dot:#8cc7d8"></button>` : ""}${THEMES.map(([n, color, s, b, accent], i) => `<button type="button" data-theme-of="${[color, s, b, accent]}" aria-pressed="${i === 0 && !has("src/look.css")}" aria-label="${esc(n[lang])}" title="${esc(n[lang])}" style="--back:hsl(from ${color} h ${s * 100} ${b * 100});--dot:${accent}"></button>`).join("")}</div></fieldset>
${([["surface", "portik-theme-style", STYLES, "material"], ["gap", "portik-dock-float-gap", GAPS, "16"]] as const).map(([name, setting, values, first]) => `<fieldset><legend>${t(name)}</legend><div class="pair">${values.map(([v, n]) => `<button type="button" data-set="${setting}" data-value="${v}" aria-pressed="${v === first}">${esc(n[lang])}</button>`).join("")}</div></fieldset>`).join("\n")}
<label>${t("size")}<output>${lang ? "100%" : "%100"}</output><input type="range" min="80" max="130" step="10" value="100"></label>
${has("src/dockLayout.ts") ? "" : `<fieldset><legend>${t("buttons")}</legend><div class="chips">${BUTTONS.map(([setting, on, n]) => `<button type="button" data-flip="${setting}" aria-pressed="${on}">${icon("M5 12.5l4.5 4.5L19 7.5")}${esc(n[lang])}</button>`).join("")}</div></fieldset>`}
<button type="button" class="reset" disabled>${t("reset")}</button>
</div>
<div class="board" data-model>${scene("model")}</div>
${has("src/dockLayout.ts") ? dockParts(lang) : ""}
<p class="aside">${t("designNote")}${has("src/look.css") ? ` ${t("designLook")}` : ""}</p>
</section>

<section class="compare" id="compare">
<div class="head"><h2>${t("compare")}</h2><p>${t("compareText")}</p></div>
<table><thead><tr><td></td><th scope="col">${t("taskbar")}<span class="strip" aria-hidden="true">${"<i></i>".repeat(6)}</span></th><th scope="col">Portik${img("dock", lang, "", 'loading="lazy"')}</th></tr></thead>
<tbody>${COMPARE.map(([d, n, w, p]) => `<tr><th scope="row">${icon(d)}${esc(n[lang])}</th><td data-of="${t("taskbar")}">${esc(w[lang])}</td><td data-of="Portik">${esc(p[lang])}</td></tr>`).join("\n")}</tbody></table>
<p class="aside">${t("compareNote")}</p>
</section>

<section class="keys">
<div class="head"><h2>${t("keys")}</h2><p>${t("keysText")}</p></div>
<div class="keypad"><div class="rail">${KEYS.map(([k, x, d, page, mode]) => `<button type="button" data-open="${page}"${mode ? ` data-mode="${mode}"` : ""} data-keys="${esc(k[lang])}">${icon(d)}<span>${esc(x[lang])}</span><small>${keys(k[lang])}</small></button>`).join("")}</div>
<div class="board" aria-hidden="true">${scene("keys")}<div class="keyboard">${KEYBOARD.map((row) => `<div>${row[lang].split(" ").map((key) => {
    const [, name, wide = "1"] = /^(.+?)(?::([\d.]+))?$/.exec(key)!, own = KEYS.find(([k]) => k[lang].split("+").at(-1) === name);
    return `<i data-cap="${esc(name)}" style="flex-grow:${wide}"${own ? ' class="own"' : ""}>${own ? icon(own[2]) : ""}${esc(name)}</i>`;
  }).join("")}</div>`).join("")}</div></div></div>
</section>

<section class="install" id="download"><div class="tile">
<div><h2>${t("install")}</h2><p>${t("installText")}</p>
<a class="button" href="${esc(setup.browser_download_url)}">${DOWN}${t("download")}</a>
<p class="facts">${t("version")} ${esc(last.version)}, ${day(last.date, lang)}, ${mb}<br><a href="${esc(portable.browser_download_url)}">${t("portable")}</a></p>
</div>
<div><h3>${t("questions")}</h3>
<details name="q"><summary>${t("warnTitle")}</summary><p>${t("warn")}</p></details>
<details name="q"><summary>${t("privacy")}</summary><p>${t("privacyText")} <a href="${ALL[lang]}#privacy">${t("privacyLink")}</a></p></details>
<details name="q"><summary>${t("updatesTitle")}</summary><p>${t("updates")}</p></details>
<details name="q"><summary>${t("checkTitle")}</summary><p>${t("check")} <a href="${esc(sums.browser_download_url)}">${t("checkLink")}</a></p></details></div>
</div>
<div class="tile needs" id="needs"><h2>${t("needs")}</h2><dl>${NEEDS.map(([d, n, need, more]) => `<div>${icon(d)}<dt>${esc(n[lang])}</dt><dd><b>${esc(need[lang])}</b>${esc(more[lang])}</dd></div>`).join("")}</dl>
</div></section>

<section class="news" id="news">
<div class="cover">${scene("news")}<div><h2>${t("news")}</h2><p><b>${esc(last.version)}</b><span>${t("newest")}<time datetime="${last.date}">${day(last.date, lang)}</time></span></p></div></div>
<div class="sheet">${notes(last, lang, 5)}
<a class="more" href="${RELEASES[lang]}">${t("whole")}${icon("M5 12h14M13 6l6 6-6 6")}</a></div>
</section>

<section class="faq" id="faq">
<div class="head"><h2>${t("faq")}</h2><p>${t("faqText")}</p><a class="more" href="${GITHUB}/issues">${t("faqAsk")}${icon("M8 16l8-8M9 8h7v7")}</a></div>
<div>${FAQ.filter(([, , since, until]) => has(since) && !(until && has(until))).map(([q, a]) => `<details name="faq"><summary>${esc(q[lang])}</summary><p>${esc(a[lang])}</p></details>`).join("\n")}</div>
</section>
</main>`, true);
}

function features(lang: Lang) {
  const t = (k: keyof typeof T) => esc(T[k][lang]);
  // "This guide shows the keys you chose" is only true inside the app
  const topics = GUIDE.map((g) => ({ ...g, items: g.items.filter((i) => !(g.id === "start" && i.name[1] === "Shortcuts")) }));
  const draw = (id: string) => icon(TOPICS[id]?.[0] ?? "M12 5v14M5 12h14"); // a topic newer than this page still shows
  const topic = (g: (typeof topics)[number], i: number) => {
    const [, picture, link] = TOPICS[g.id] ?? [], next = topics[(i + 1) % topics.length];
    // Not every version has the widget a link would put on the desktop.
    const asked = link?.match(/widget=(\w+)/)?.[1], at = asked && !WIDGETS.some(([kind]) => kind === asked) ? "" : link;
    return `<section id="${g.id}"><header>${scene(`t${i}`)}<div>${draw(g.id)}<h2>${esc(g.name[lang])}</h2><p>${esc(g.about[lang])}</p>
${at ? `<a class="button" href="${HOME[lang]}${at}">${t("tryIt")}</a>` : ""}</div>${picture ? img(picture, lang, "") : ""}</header>
<dl>${g.items.map((i) => `<div><dt>${esc(i.name[lang])}</dt><dd>${rich(i.text[lang])}</dd></div>`).join("")}</dl>
<a class="next" href="#${next.id}"><span>${t("next")}</span><b>${esc(next.name[lang])}</b>${icon("M5 12h14M13 6l6 6-6 6")}</a></section>`;
  };
  return page(lang, ALL, `${T.featuresHead[lang]}`, `<main id="main">
<div class="top">${scene("top")}<h1>${t("featuresHead")}</h1><p>${t("featuresLead")}</p>
<label>${icon("M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5")}<span>${t("find")}</span><input id="find" type="search" autocomplete="off" placeholder="${t("findHint")}"></label></div>
<div class="guide">
<nav class="rail" aria-label="${t("topics")}">${topics.map((g) => `<a href="#${g.id}">${draw(g.id)}<span>${esc(g.name[lang])}</span></a>`).join("")}</nav>
<div class="topics"><p class="count" role="status" data-found="${t("found")}" data-none="${t("none")}"></p>${topics.map(topic).join("\n")}</div>
</div>
</main>`, false);
}

/** Every version, one at a time, laid out like the feature list. */
function releases(lang: Lang) {
  const t = (k: keyof typeof T) => esc(T[k][lang]);
  const one = (c: Change, i: number) => {
    const next = changes[i + 1];
    return `<section id="v${esc(c.version)}"><header class="plain"><h2>${esc(c.version)}</h2>${i ? "" : `<b>${t("newest")}</b>`}<time datetime="${c.date}">${day(c.date, lang)}</time><a href="${GITHUB}/releases/tag/v${esc(c.version)}">${t("onGithub")}${icon("M8 16l8-8M9 8h7v7")}</a></header>
${notes(c, lang)}${next ? `<a class="next" href="#v${esc(next.version)}"><span>${t("before")}</span><b>${esc(next.version)}</b>${icon("M5 12h14M13 6l6 6-6 6")}</a>` : ""}</section>`;
  };
  return page(lang, RELEASES, `Portik: ${T.releasesHead[lang]}`, `<main id="main">
<div class="top">${scene("top")}<h1>${t("releasesHead")}</h1><p>${t("releasesLead")}</p>
<label>${icon("M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5")}<span>${t("releasesFind")}</span><input id="find" type="search" autocomplete="off" placeholder="${t("releasesHint")}"></label></div>
<div class="guide releases">
<nav class="rail" aria-label="${t("releases")}">${changes.map((c) => `<a href="#v${esc(c.version)}"><span>${esc(c.version)}</span><small>${day(c.date, lang)}</small></a>`).join("")}</nav>
<div class="topics"><p class="count" role="status" data-found="${t("found")}" data-none="${t("releasesNone")}"></p>${changes.map(one).join("\n")}</div>
</div>
</main>`, false);
}

/** Builds the pages of the published version that the site shows live. Kept in site/.demo, so the next build here is quick. */
const LIVE = ["index", "dock", "widget", "search", "clipboard", "downloads", "calendar", "devtools", "assistant", "shot", "settings", "claude-usage", ...(has("converter.html") ? ["converter"] : [])];
function demo(): string {
  const kept = join(HERE, ".demo", git("rev-parse", `${REF}^{commit}`).trim());
  if (LIVE.every((f) => existsSync(join(kept, `${f}.html`)))) return kept;
  const root = join(HERE, ".."), tree = mkdtempSync(join(tmpdir(), "portik-demo-")), out = join(tree, "out");
  const run = (cmd: string, args: string[], cwd: string) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
  try {
    run("git", ["worktree", "add", "--detach", "--force", tree, REF], root);
    run("bun", ["install", "--frozen-lockfile", "--ignore-scripts"], tree);
    run("bun", ["x", "vite", "build", "--base", "./", "--outDir", out, "--logLevel", "error"], tree);
    const assets = join(out, "assets");
    for (const f of readdirSync(assets)) {
      if (f.endsWith(".svg")) rmSync(join(assets, f)); // 270 flags, for proxies the sample has none of
      else if (f.endsWith(".js")) writeFileSync(join(assets, f), readFileSync(join(assets, f), "utf8").replace(/(["`])\/(portik\.png|windows\.svg)\1/g, "$1$2$1"));
    }
    // Portik runs in Edge's engine and styles sliders and scrollbars for that one. Firefox gets the same under its own names.
    for (const f of readdirSync(assets)) if (f.endsWith(".css")) writeFileSync(join(assets, f), readFileSync(join(assets, f), "utf8")
      .replace(/([^{}]*::-webkit-slider-(?:thumb|runnable-track)[^{}]*)\{([^}]*)\}/g, (rule, where: string, style: string) => `${rule}${where.replace(/-webkit-slider-thumb/g, "-moz-range-thumb").replace(/-webkit-slider-runnable-track/g, "-moz-range-track")}{border:0;${style}}`)
      // ui.css sets scrollbar-width on everything with !important, so these have to weigh more; a rule for all that is !important weighs most.
      .replace(/([^{};]*::-webkit-scrollbar)\{([^}]*)\}/g, (rule, where: string, style: string) => {
        const all = style.includes("!important") ? "html :not(#_)" : "html *";
        const places = where.split(",").map((w) => w.trim().replace(/::-webkit-scrollbar$/, "")).map((w) => (w === "" || w === "*" ? all : w));
        return `${rule}@supports not selector(::-webkit-scrollbar){${places.join()}{scrollbar-width:${/display:none|(?:width|height):0/.test(style) ? "none" : "thin"}!important}}`;
      }));
    for (const f of readdirSync(out)) if (f.endsWith(".html") && !LIVE.includes(f.slice(0, -5))) rmSync(join(out, f));
    for (const f of LIVE) {
      const file = join(out, `${f}.html`);
      writeFileSync(file, readFileSync(file, "utf8").replace(/<head>/, '<head>\n    <meta name="robots" content="noindex" />\n    <script src="../demo.js" data-version="' + JSON.parse(atRelease("package.json")).version + '"></script>'));
    }
    mkdirSync(join(HERE, ".demo"), { recursive: true });
    cpSync(out, kept, { recursive: true });
  } finally {
    execFileSync("git", ["worktree", "remove", "--force", tree], { cwd: root });
  }
  return kept;
}

/** The page Portik opens on the phone, filled in as phone.rs does. phone.js answers it. */
function phonePage(lang: string) {
  const words = Object.entries<string>(JSON.parse(atRelease(`src/locales/${lang}.json`))).filter(([k]) => /^(phone\.page|agent)\./.test(k)).map(([k, v]) => [k.replace("phone.page.", "").replace("agent.", "agent_"), v]);
  const font = (f: string) => readFileSync(join(HERE, `fonts/${f}.woff2`)).toString("base64");
  const fill = { lang, dir: "ltr", nonce: "", latin: font("latin"), latinExt: font("latin-ext"), texts: JSON.stringify(Object.fromEntries(words)).replaceAll("<", "\\u003c") };
  return Object.entries(fill).reduce((all, [k, v]) => all.replaceAll(`{{${k}}}`, () => v), atRelease("src-tauri/src/phone.html"))
    .replace("<head>", '<head>\n<meta name="robots" content="noindex">\n<script src="../demo.js"></script>\n<script src="../phone.js"></script>');
}

/** For a wrong address, at any depth: so its own addresses are whole ones. One file serves both languages. */
function lost() {
  const both = (k: keyof typeof T, tag: string, more = "") => T[k].map((x, i) => `<${tag} lang="${i ? "en" : "tr"}"${more.replace("HOME", i ? HOME[1] : "./")}>${esc(x)}</${tag}>`).join("");
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Portik</title>
<meta name="robots" content="noindex">
<base href="${new URL(SITE).pathname}">
<script>(() => { const root = document.documentElement; let t; try { t = localStorage.getItem("theme"); } catch {} root.dataset.theme = t || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); if (!/^tr/i.test(navigator.language)) root.lang = "en"; })()</script>
<link rel="icon" href="logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="style.css">
</head>
<body class="lost">
<main class="screen">${scene("top")}
<p class="code">404</p>
<a class="name" href="./"><img src="logo.svg" width="32" height="32" alt="">Portik</a>
<div class="hero"><h1>${both("lost", "span")}</h1>${both("lostText", "p")}${both("toHome", "a", ' class="button" href="HOME"')}</div>
</main>
</body>
</html>
`;
}

const pages = demo();
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const lang of [0, 1] as Lang[]) {
  writeFileSync(join(OUT, HOME[lang]), home(lang));
  writeFileSync(join(OUT, ALL[lang]), features(lang));
  writeFileSync(join(OUT, RELEASES[lang]), releases(lang));
}
writeFileSync(join(OUT, "404.html"), lost());
for (const f of ["img", "fonts", "style.css", "site.js", "demo.js", "phone.js", "logo.svg"]) cpSync(join(HERE, f), join(OUT, f), { recursive: true });
cpSync(pages, join(OUT, "demo"), { recursive: true });
if (has("src-tauri/src/phone_desk.rs")) for (const lang of ["tr", "en"]) writeFileSync(join(OUT, `demo/phone-${lang}.html`), phonePage(lang));
// For search engines: every page, each with its other language.
const at = (f: string) => SITE + (f === "index.html" ? "" : f);
writeFileSync(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${[HOME, ALL, RELEASES].flatMap((two) => two.map((f) => `<url><loc>${at(f)}</loc>${two.map((o, i) => `<xhtml:link rel="alternate" hreflang="${i ? "en" : "tr"}" href="${at(o)}"/>`).join("")}<xhtml:link rel="alternate" hreflang="x-default" href="${at(two[1])}"/></url>`)).join("\n")}
</urlset>
`);
console.log(`site/dist is ready, for ${REF}`);
