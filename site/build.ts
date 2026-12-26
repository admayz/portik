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
import { ASK, DOCK, KEYS, OPEN, PAGES, T, WINDOWS } from "./texts";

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

const atRelease = (path: string) => execFileSync("git", ["show", `${release.tag_name}:${path}`], { cwd: join(HERE, ".."), encoding: "utf8" });
const changes = (JSON.parse(atRelease("src/changelog.json")) as Change[]).filter((c) => !c.prerelease);
const temp = mkdtempSync(join(tmpdir(), "portik-site-"));
writeFileSync(join(temp, "guide.ts"), atRelease("src/settings/guide.ts"));
const { GUIDE } = (await import(join(temp, "guide.ts"))) as { GUIDE: GuideTopic[] };
rmSync(temp, { recursive: true });

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const keys = (s: string) => s.split("+").map((k) => `<kbd>${esc(k)}</kbd>`).join("");
/** `code` in a guide text is a key or something to type. */
const rich = (s: string) => esc(s).replace(/`([^`]+)`/g, "<kbd>$1</kbd>");

/** Width and height out of a WebP file's header. */
function size(path: string): [number, number] {
  const b = readFileSync(path), kind = b.toString("latin1", 12, 16);
  if (kind === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  throw new Error(`${path}: unknown WebP kind ${kind}`);
}
/** Drawn at twice the size, so half of it is its natural width on the page. */
function img(name: string, lang: Lang, alt: string, more = 'loading="lazy"') {
  const file = `${name}-${lang ? "en" : "tr"}.webp`, [w, h] = size(join(HERE, "img", file));
  return `<img src="img/${file}" width="${Math.round(w / 2)}" height="${Math.round(h / 2)}" alt="${esc(alt)}" ${more}>`;
}

/** The arches of the logo, as the wallpaper behind the pictures. */
const ARCHES = '<svg class="arches" viewBox="0 0 1440 620" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="M250 620V560a470 470 0 0 1 940 0v60z"/><path d="M385 620V560a335 335 0 0 1 670 0v60z"/><path d="M520 620V560a200 200 0 0 1 400 0v60z"/></svg>';
const icon = (d: string, cls = "") => `<svg${cls && ` class="${cls}"`} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const SUN = icon("M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4", "sun");
const MOON = icon("M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z", "moon");
const DOWN = icon("M12 4v11M7 11l5 5 5-5M5 20h14"), MENU = icon("M4 8h16M4 16h16");

/** A picture that turns into the working window when it is clicked. */
const live = (id: string, lang: Lang, alt: string, page: string, w: number, h: number) =>
  `<div class="live" data-live="${page}" data-w="${w}" data-h="${h}">${img(id, lang, alt)}<button type="button" class="try">${esc(T.try[lang])}</button></div>`;

const HOME = ["index.html", "en.html"], ALL = ["ozellikler.html", "features.html"];

function page(lang: Lang, files: string[], title: string, body: string, home: boolean) {
  const t = (k: keyof typeof T) => esc(T[k][lang]);
  const other = lang ? "tr" : "en";
  const links = `<a href="${ALL[lang]}">${t("features")}</a><a href="${HOME[lang]}#news">${t("news")}</a><a href="${GITHUB}">${t("source")}</a>`;
  const url = (f: string) => SITE + (f === "index.html" ? "" : f);
  return `<!doctype html>
<html lang="${lang ? "en" : "tr"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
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
<meta property="og:image" content="${SITE}img/og.jpg">
<meta name="twitter:card" content="summary_large_image">
<script>(() => { let t; try { t = localStorage.getItem("theme"); } catch {} document.documentElement.dataset.theme = t || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); })()</script>
<link rel="icon" href="logo.svg" type="image/svg+xml">
<link rel="preload" href="fonts/latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="style.css">
</head>
<body class="${home ? "home" : "inner"}">
<a class="skip" href="#main">${t("skip")}</a>
<header class="bar"><div>
<a class="name" href="${HOME[lang]}"><img src="logo.svg" width="32" height="32" alt="">Portik</a>
<nav class="links">${links}</nav>
<a class="lang" href="${files[1 - lang]}" hreflang="${other}" lang="${other}" title="${t("other")}">${other.toUpperCase()}</a>
<button type="button" class="theme" aria-label="${t("theme")}" title="${t("theme")}">${MOON}${SUN}</button>
<a class="get" href="${esc(setup.browser_download_url)}">${DOWN}<span>${t("get")}</span></a>
<details class="menu"><summary aria-label="${t("menu")}">${MENU}</summary><nav>${links}</nav></details>
</div></header>
${body}
<footer>${ARCHES}<div>
<div class="brand"><a class="name" href="${HOME[lang]}"><img src="logo.svg" width="44" height="44" alt="">Portik</a>
<p>${t("tagline")}</p>
<a class="button" href="${esc(setup.browser_download_url)}">${DOWN}${t("download")}</a></div>
<nav aria-label="Portik"><h2>Portik</h2><a href="${ALL[lang]}">${t("features")}</a><a href="${HOME[lang]}#news">${t("news")}</a><a href="${HOME[lang]}#download">${t("install")}</a><a href="${esc(portable.browser_download_url)}">${t("portable")}</a></nav>
<nav aria-label="${t("project")}"><h2>${t("project")}</h2><a href="${GITHUB}">${t("code")}</a><a href="${GITHUB}/releases">${t("releases")}</a><a href="${GITHUB}/issues">${t("report")}</a><a href="${GITHUB}/blob/main/LICENSE">${t("licence")}</a></nav>
<p class="fine">${t("credit")} ${t("sample")}</p>
</div></footer>
<script src="site.js"></script>
</body>
</html>
`;
}

function notes(c: Change, lang: Lang) {
  const list = (name: "added" | "fixed") => {
    const lines = c[lang ? "en" : "tr"][name];
    return lines.length ? `<h4>${esc(T[name][lang])}</h4><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "";
  };
  return list("added") + list("fixed");
}

function home(lang: Lang) {
  const t = (k: keyof typeof T) => esc(T[k][lang]);
  const day = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(lang ? "en-GB" : "tr-TR", { day: "numeric", month: "long", year: "numeric" });
  const mb = `${Math.round(setup.size / 1048576)} MB`;
  const [last, ...older] = changes;
  return page(lang, HOME, T.title[lang], `<main id="main">
<section class="hero">
<h1>${t("heading")}</h1>
<p>${t("lead")}</p>
<div class="go"><a class="button" href="${esc(setup.browser_download_url)}">${DOWN}${t("download")}</a><small>${t("version")} ${esc(last.version)}, ${mb}</small></div>
</section>

<section class="desktop" aria-label="${t("screen")}">
<div class="screen" data-screen>${ARCHES}
<div class="wins"></div>
${img("notch-music", lang, T.heroAlt[lang], 'class="on-notch" fetchpriority="high"')}
<div class="on-dock">${img("dock", lang, T.dockAlt[lang], "")}</div>
</div>
<p class="hint"><b>${t("hint")}</b> <span class="mouse">${t("hintMouse")}</span><span class="touch">${t("hintTouch")}</span></p>
<div class="open">${OPEN.map(([page, name, key]) => `<button type="button" data-open="${page}">${esc(name[lang])}${key ? `<span>${keys(key[lang])}</span>` : ""}</button>`).join("")}</div>
</section>

<section class="pages">
<div class="text"><h2>${t("notch")}</h2><p>${t("notchText")}</p>
<div class="picks">${PAGES.map(([id, tab, name, line], i) => `<button type="button" data-page="${id}" data-tab="${tab}" aria-pressed="${i === 0}"><b>${esc(name[lang])}</b><span>${esc(line[lang])}</span></button>`).join("")}</div>
</div>
<div class="stage" data-stage>${ARCHES}${PAGES.map(([id, , name, line], i) => img(id, lang, `${name[lang]}: ${line[lang]}`, `data-shot="${id}"${i === 0 ? "" : " hidden"}`)).join("")}</div>
</section>

<section class="dock">
<h2>${t("dock")}</h2><p>${t("dockText")}</p>
<dl>${DOCK.map(([n, x]) => `<div><dt>${esc(n[lang])}</dt><dd>${esc(x[lang])}</dd></div>`).join("")}</dl>
</section>

<section class="pair">
<div><h2>${t("search")}</h2><p>${t("searchText")}</p>
${live("search", lang, T.search[lang], "search", 640, 420)}
<dl class="ask">${ASK.map(([q, a]) => `<div><dt><button type="button" data-type="${esc(q[lang])}">${esc(q[lang])}</button></dt><dd>${esc(a[lang])}</dd></div>`).join("")}</dl></div>
<div><h2>${t("clipboard")}</h2><p>${t("clipboardText")}</p>
${live("clipboard", lang, T.clipboard[lang], "clipboard", 440, 620)}</div>
</section>

<section class="shot">
<div class="text"><h2>${t("shot")}</h2><p>${t("shotText")}</p></div>
${img("shot", lang, T.shot[lang])}
</section>

<section class="windows">${WINDOWS.map(([id, page, w, h, n, x]) => `<figure>${live(id, lang, n[lang], page, w, h)}<figcaption><h3>${esc(n[lang])}</h3><p>${esc(x[lang])}</p></figcaption></figure>`).join("")}</section>

<section class="widgets">
<div class="text"><h2>${t("widgets")}</h2><p>${t("widgetsText")}</p></div>
<div class="desk">${["weather", "clock", "system", "music", "todo"].map((w) => img(`widget-${w}`, lang, "", `loading="lazy" class="w-${w}"`)).join("")}</div>
</section>

<section class="two">
<div><h2>${t("keys")}</h2><p>${t("keysText")}</p>
<dl class="keys">${KEYS.map(([k, x]) => `<div><dt>${keys(k[lang])}</dt><dd>${esc(x[lang])}</dd></div>`).join("")}</dl></div>
<div><h2>${t("privacy")}</h2><p>${t("privacyText")}</p><p><a href="${ALL[lang]}#privacy">${t("privacyLink")}</a></p></div>
</section>

<section class="install" id="download">
<div><h2>${t("install")}</h2>
<a class="button" href="${esc(setup.browser_download_url)}">${DOWN}${t("download")}</a>
<p class="facts">${t("version")} ${esc(last.version)}, ${day(last.date)}, ${mb}<br><a href="${esc(portable.browser_download_url)}">${t("portable")}</a></p></div>
<div><h3>${t("warnTitle")}</h3><p>${t("warn")}</p><p>${t("check")} <a href="${esc(sums.browser_download_url)}">${t("checkLink")}</a></p><p>${t("updates")}</p></div>
</section>

<section class="news" id="news">
<h2>${t("news")}</h2>
<article><header><h3>${esc(last.version)}</h3><time datetime="${last.date}">${day(last.date)}</time></header><div>${notes(last, lang)}</div></article>
${older.length ? `<details><summary>${t("older")}</summary>${older.map((c) => `<article><header><h3>${esc(c.version)}</h3><time datetime="${c.date}">${day(c.date)}</time></header><div>${notes(c, lang)}</div></article>`).join("")}</details>` : ""}
</section>
</main>`, true);
}

function features(lang: Lang) {
  const t = (k: keyof typeof T) => esc(T[k][lang]);
  // "This guide shows the keys you chose" is only true inside the app
  const topics = GUIDE.map((g) => ({ ...g, items: g.items.filter((i) => !(g.id === "start" && i.name[1] === "Shortcuts")) }));
  return page(lang, ALL, `${T.featuresTitle[lang]}`, `<main id="main" class="guide">
<div class="top"><h1>${t("featuresTitle")}</h1><p>${t("featuresLead")}</p>
<label for="find">${t("find")}</label><input id="find" type="search" autocomplete="off"></div>
<nav class="toc">${topics.map((g) => `<a href="#${g.id}">${esc(g.name[lang])}</a>`).join("")}</nav>
<div class="topics">${topics.map((g) => `<section id="${g.id}"><h2>${esc(g.name[lang])}</h2><p>${esc(g.about[lang])}</p><dl>${g.items.map((i) => `<div><dt>${esc(i.name[lang])}</dt><dd>${rich(i.text[lang])}</dd></div>`).join("")}</dl></section>`).join("")}
<p class="none" role="status" hidden>${t("none")}</p></div>
</main>`, false);
}

/** Builds the pages of the published version that the site shows live. Kept in site/.demo, so the next build here is quick. */
const LIVE = ["index", "dock", "widget", "search", "clipboard", "downloads", "calendar", "devtools", "assistant", "shot", "settings"];
function demo(): string {
  const kept = join(HERE, ".demo", release.tag_name);
  if (existsSync(join(kept, "index.html"))) return kept;
  const root = join(HERE, ".."), tree = mkdtempSync(join(tmpdir(), "portik-demo-")), out = join(tree, "out");
  const run = (cmd: string, args: string[], cwd: string) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
  try {
    run("git", ["worktree", "add", "--detach", "--force", tree, release.tag_name], root);
    run("bun", ["install", "--frozen-lockfile", "--ignore-scripts"], tree);
    run("bun", ["x", "vite", "build", "--base", "./", "--outDir", out, "--logLevel", "error"], tree);
    const assets = join(out, "assets");
    for (const f of readdirSync(assets)) {
      if (f.endsWith(".svg")) rmSync(join(assets, f)); // 270 flags, for proxies the sample has none of
      else if (f.endsWith(".js")) writeFileSync(join(assets, f), readFileSync(join(assets, f), "utf8").replace(/(["`])\/(portik\.png|windows\.svg)\1/g, "$1$2$1"));
    }
    for (const f of readdirSync(out)) if (f.endsWith(".html") && !LIVE.includes(f.slice(0, -5))) rmSync(join(out, f));
    for (const f of LIVE) {
      const file = join(out, `${f}.html`);
      writeFileSync(file, readFileSync(file, "utf8").replace(/<head>/, '<head>\n    <meta name="robots" content="noindex" />\n    <script src="../demo.js"></script>'));
    }
    mkdirSync(join(HERE, ".demo"), { recursive: true });
    cpSync(out, kept, { recursive: true });
  } finally {
    execFileSync("git", ["worktree", "remove", "--force", tree], { cwd: root });
  }
  return kept;
}

const pages = demo();
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const lang of [0, 1] as Lang[]) {
  writeFileSync(join(OUT, HOME[lang]), home(lang));
  writeFileSync(join(OUT, ALL[lang]), features(lang));
}
for (const f of ["img", "fonts", "style.css", "site.js", "demo.js", "logo.svg"]) cpSync(join(HERE, f), join(OUT, f), { recursive: true });
cpSync(pages, join(OUT, "demo"), { recursive: true });
console.log(`site/dist is ready, for ${release.tag_name}`);
