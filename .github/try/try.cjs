const { chromium } = require("playwright-core");
const { spawn, spawnSync } = require("child_process");
const fs = require("fs"), path = require("path"), http = require("http");
const T = "C:\\try", F = T + "\\files", DATA = process.env.APPDATA + "\\com.admayz.portik";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (file, ...a) => { const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(__dirname, file), ...a.map(String)], { encoding: "utf8" }); if (r.stderr.trim()) console.log("ps:", r.stderr.slice(0, 400)); return r.stdout.trim(); };
const sh = (c) => { const r = spawnSync("powershell", ["-NoProfile", "-Command", c], { encoding: "utf8" }); return (r.stdout + r.stderr).trim(); };
const picture = (name, bytes) => console.log(`@@PIC ${name} ${bytes.toString("base64")}`);
const shot = (name) => { const f = `${T}\\shot.jpg`; ps("win.ps1", "shot", f); picture(name, fs.readFileSync(f)); };
const pass = (n, d = "") => console.log(`@@PASS ${n} ${d}`), fail = (n, d = "") => console.log(`@@FAIL ${n} ${d}`);
const check = (n, ok, d = "") => (ok ? pass : fail)(n, typeof d === "string" ? d : JSON.stringify(d));
const step = async (name, f) => { console.log(`\n=== ${name}`); try { await Promise.race([f(), wait(300000).then(() => { throw Error("5 minutes passed"); })]); } catch (e) { fail(name, String(e.stack || e).slice(0, 700)); shot(name.replace(/\W+/g, "-") + "-error"); } };
const until = async (f, s = 30, every = 400) => { const end = Date.now() + s * 1000; for (;;) { const v = await Promise.resolve().then(f).catch(() => null); if (v) return v; if (Date.now() > end) return null; await wait(every); } };
let browser, exe;
const connect = (port) => until(() => chromium.connectOverCDP(`http://127.0.0.1:${port}`), 60, 1000);
const spot = async (p, l) => { await l.scrollIntoViewIfNeeded(); const r = await l.boundingBox(); const o = await p.evaluate(() => [screenX, screenY, devicePixelRatio]); return [Math.round((o[0] + r.x + r.width / 2) * o[2]), Math.round((o[1] + r.y + r.height / 2) * o[2])]; };
const real = async (p, l, how = "click") => { const at = await spot(p, l); console.log(how, at.join()); return ps("win.ps1", how, ...at); };
const pages = () => browser.contexts().flatMap((c) => c.pages());
const page = (part, s = 25) => until(() => pages().find((p) => p.url().includes(part)), s);
const inv = (p, c, a = {}) => p.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a), [c, a]);
const main = () => page("index.html", 3).then((p) => p || pages().find((p) => /localhost\/?$/.test(p.url())));
const closePortik = () => sh("Get-Process portik -ErrorAction SilentlyContinue | Stop-Process -Force");
const launch = async () => { spawn(exe, [], { detached: true, stdio: "ignore" }).unref(); browser = await connect(9222); await wait(6000); };


(async () => {
  sh(`foreach ($r in 'HKLM:','HKCU:') { $k = "$r\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments"; New-Item -Force $k | Out-Null; Set-ItemProperty $k 'portik.exe' '--remote-debugging-port=9222' }`);
  spawnSync(process.argv[2], ["/S", "/CURRENTUSER"]);
  exe = await until(() => [process.env.LOCALAPPDATA + "\\Programs\\Portik\\portik.exe", process.env.LOCALAPPDATA + "\\Portik\\portik.exe"].find(fs.existsSync), 60);
  ps("win.ps1", "clear"); await launch();
  let m = await main(); await m.evaluate(() => { for (const [k, v] of [["portik-language", "tr"], ["portik-first-run", "done"], ["portik-tour-seen", "1"]]) { localStorage.setItem(k, v); window.__TAURI_INTERNALS__.invoke("save_setting", { key: k, value: v }); } });
  await wait(2500); closePortik(); await wait(2000); await launch(); m = await main();
  let dock = await page("dock.html"); await dock.waitForSelector(".ds-tray");
  for (const p of [m, dock]) p.on("pageerror", (e) => console.log("page error", p.url(), e.message.slice(0, 300)));
  check("starts", ps("win.ps1", "taskbar") === "False"); await wait(3000); shot("0-start");
  const toast = async (s = 20) => until(async () => (await m.locator(".toast-panel").count()) && (await m.locator(".toast-panel").innerText()).replace(/\n/g, " | "), s, 200);
  const big = T + "\\big.bin";


  const s = async () => { await inv(m, "open_settings_window"); const p = await page("settings.html"); await wait(1500); return p; };
  const tab = async (p, name) => { await p.getByText(name, { exact: true }).first().click(); await wait(1000); };
  const save = (k, v) => inv(m, "save_setting", { key: k, value: v });
  // Where the parts of the dock are, and whether any two lie over each other or leave the screen.
  const lay = () => dock.evaluate(() => {
    const all = [...document.querySelectorAll(".ds-btn, .dock-icon, .ds-weather, .ds-sep")].filter((e) => e.offsetWidth > 6 && getComputedStyle(e).visibility !== "hidden" && !e.parentElement.closest(".ds-btn,.dock-icon"));
    const box = all.map((e) => { const r = e.getBoundingClientRect(); return { n: (e.getAttribute("aria-label") || e.className).slice(0, 26), l: Math.round(r.left), r: Math.round(r.right) }; }).sort((a, b) => a.l - b.l);
    return { first: box[0], last: box.at(-1), over: box.slice(1).filter((b, i) => b.l < box[i].r - 2).map((b) => b.n), out: box.filter((b) => b.l < 0 || b.r > innerWidth).map((b) => b.n), names: box.map((b) => b.n).join(","), wide: innerWidth };
  });

  await step("77 recycle bin", async () => {
    sh(`Add-Type -AssemblyName Microsoft.VisualBasic; 1..3 | % { $f="${T}\\cop$_.txt"; Set-Content $f x; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($f,'OnlyErrorDialogs','SendToRecycleBin') }`);
    console.log("in the bin:", await inv(dock, "recycle_bin_count")); await dock.locator('.ds-btn[aria-label="Araçlar"]').click(); const row = dock.locator(".tl-row", { hasText: "Çöp kutusu" }); await row.waitFor(); await wait(1200);
    await row.click({ button: "right" }); await wait(500); shot("77-asked"); const asked = await row.innerText(); check("first right click asks", /tekrar sağ/.test(asked) && await inv(dock, "recycle_bin_count") > 0, asked.replace(/\n/g, " | "));
    await row.click({ button: "right" }); check("second right click empties, no window", !!(await until(async () => (await inv(dock, "recycle_bin_count")) === 0, 10)), String(await inv(dock, "recycle_bin_count"))); shot("77-empty"); await dock.keyboard.press("Escape"); await wait(500);
  });
  await step("79 dock layout", async () => {
    const usual = await lay(); console.log("usual", JSON.stringify(usual)); const p = await s(); await tab(p, "Dock"); const head = p.getByText("Dock genişliği", { exact: true }); if (!(await head.isVisible().catch(() => false))) { await p.getByText("Düzen", { exact: true }).first().click(); await wait(700); } await head.scrollIntoViewIfNeeded(); await wait(500); shot("79-settings");
    const row = (t) => p.locator(".setting-label", { hasText: t }).first().locator("xpath=ancestor::*[.//*[contains(@class,'unit-toggle-minimal') or contains(@class,'dropdown')]][1]");
    await row("Uygulama simgeleri").getByText("Sol", { exact: true }).click(); await wait(1800); const left = await lay(); shot("79-left"); check("icons on the left", !left.over.length && !left.out.length && left.names !== usual.names, left);
    const chip = p.locator(".widget-config-zone .widget-pill, .widget-config-chips > *").filter({ hasText: "Hava durumu" }).first(); await chip.locator("button").last().click(); await wait(1500); check("weather taken out", !/weather/i.test((await lay()).names) && await dock.locator(".ds-weather").count() === 0, (await lay()).names);
    // A part dragged with the mouse from the right end to the middle
    const from = await p.locator(".widget-config-chips > *").filter({ hasText: "Saat ve tarih" }).first().boundingBox(), to = await p.locator(".widget-config-zone").nth(1).boundingBox();
    await p.mouse.move(from.x + 30, from.y + from.height / 2); await p.mouse.down(); await p.mouse.move(from.x + 40, from.y - 10, { steps: 5 }); await p.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 }); await wait(400); shot("79-drag"); await p.mouse.up(); await wait(1500);
    const saved = JSON.parse(fs.readFileSync(DATA + "\\settings.json", "utf8"))["portik-dock-layout"]; console.log("saved", saved); check("clock dragged to the middle", JSON.parse(saved).middle.includes("clock")); 
    for (const w of ["wide", "full"]) { await save("portik-dock-width", w); await wait(2000); const l = await lay(); shot("79-" + w); check("width " + w, !l.over.length && !l.out.length, l); }
    await dock.locator(".ds-group").click(); await wait(1500); shot("79-panel"); const q = await dock.locator(".qp-tiles").boundingBox(); check("panel stays on the screen", q.x >= 0 && q.x + q.width <= left.wide, q); await dock.locator(".ds-group").click();
    await p.getByText(/varsayılan|Sıfırla|Eski/i).last().click({ timeout: 4000 }).catch(() => {}); await save("portik-dock-layout", ""); await save("portik-dock-width", "auto"); await wait(2000); const back = await lay(); check("back to the usual layout", back.names === usual.names && back.first.l === usual.first.l, back.names); shot("79-back");
  });
  await step("79 notch pages", async () => {
    await save("portik-panels-hidden", JSON.stringify(["system", "clipboard"])); await wait(1500); ps("win.ps1", "move", 960, 6); await wait(1500);
    const list = () => m.evaluate(() => [...document.querySelectorAll(".panel-tab")].map((b) => b.getAttribute("aria-label"))); const l = await list(); check("hidden pages are gone", !l.includes("Sistem") && !l.includes("Pano"), l); await save("portik-panels-hidden", "[]"); ps("win.ps1", "move", 700, 600);
    const p = await s(); await tab(p, "Çentik"); await p.getByText("Paneller", { exact: true }).first().click().catch(() => {}); await wait(800); shot("79-notch-settings");
  });
  await step("71 music card", async () => {
    const rate = 8000, len = 225, wav = Buffer.alloc(44 + rate * len, 128); wav.write("RIFF", 0); wav.writeUInt32LE(36 + rate * len, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write("data", 36); wav.writeUInt32LE(rate * len, 40); for (let i = 44; i < wav.length; i++) wav[i] = 128 + 30 * Math.sin(i / 6);
    http.createServer((q, r) => { if (q.url === "/s.wav") { const a = /bytes=(\d+)-/.exec(q.headers.range || ""), at = a ? +a[1] : 0; r.writeHead(a ? 206 : 200, { "content-type": "audio/wav", "accept-ranges": "bytes", "content-length": wav.length - at, ...(a ? { "content-range": `bytes ${at}-${wav.length - 1}/${wav.length}` } : {}) }); return r.end(wav.subarray(at)); } r.setHeader("content-type", "text/html"); r.end(`<title>Ornek</title><audio id=a src=/s.wav autoplay loop></audio><script>navigator.mediaSession.metadata=new MediaMetadata({title:"Ornek sarki",artist:"Ornek sanatci"});for(const k of ["play","pause"])navigator.mediaSession.setActionHandler(k,()=>a[k]());navigator.mediaSession.setActionHandler("seekto",e=>a.currentTime=e.seekTime)</script>`); }).listen(8098, "127.0.0.1");
    spawn("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", ["--no-first-run", "--no-default-browser-check", "--autoplay-policy=no-user-gesture-required", "http://127.0.0.1:8098/"], { detached: true, stdio: "ignore" }).unref(); await wait(9000); ps("win.ps1", "move", 960, 6); await wait(1500);
    await (await s()).evaluate(() => localStorage.setItem("portik-media-layout", "compact")); await wait(500); const music = m.locator('.panel-tab[aria-label="Müzik"]'); if (await music.count()) await music.click(); await wait(1500); shot("71-music"); const card = await m.locator(".mc-progress").count(); console.log("play and bar colours", await m.evaluate(() => [".mc-play", ".mc-fill"].map(q => { const e = document.querySelector(q); if (!e) return q + " yok"; const c = getComputedStyle(e); return q + " " + c.backgroundColor + " " + c.color; }).join(" | "))); check("music card with song", !!card, (await m.innerText("body")).replace(/\n/g, " | ").slice(0, 200)); ps("win.ps1", "move", 700, 600);
  });
  await step("80 keys", async () => {
    const st = (kind, value) => ({ kind, value, args: null, name: "" }), key = (id, title, icon, steps, color = "") => ({ id, title, icon, auto: "", color, steps });
    const p = await s(); await inv(p, "deck_save", { deck: { pages: [{ id: "p1", name: "Ornek", columns: 0, keys: [key("k1", "Not defteri", "", [st("app", "notepad.exe")]), key("k2", "Yaz ve kopyala", "✍️", [st("type", "Merhaba şğıİ 123"), st("wait", "500"), st("keys", "Ctrl+A"), st("keys", "Ctrl+C")], "#2f7d8c"), key("k3", "Site", "🌍", [st("site", "http://127.0.0.1:8098/anahtar")]), key("k4", "Gece ışığı", "🌙", [st("do", "night")]), key("k5", "Mikrofon", "🎙️", [st("do", "mic")])] }] } });
    await tab(p, "Telefon paneli"); await wait(1500); shot("80-settings"); await p.getByText(/Tuş takımı|Tuşlar/).first().scrollIntoViewIfNeeded().catch(() => {}); await wait(500); shot("80-editor");
    await inv(p, "phone_start"); const v = await until(async () => { const v = await inv(p, "phone_state"); return v?.url && v; }, 20);
    const e = await chromium.launch({ channel: "msedge" }), c = await e.newContext({ ignoreHTTPSErrors: true, hasTouch: true, viewport: { width: 390, height: 844 }, locale: "tr-TR", userAgent: "Mozilla/5.0 (Linux; Android 15) Mobile" }), h = await c.newPage(); h.on("pageerror", (x) => console.log("page error", x.message));
    await h.goto(v.url); await until(async () => (await inv(p, "phone_state")).phone, 20); await inv(p, "phone_answer", { allow: true }); await wait(2500); await inv(p, "phone_keep"); await wait(4000);
    const ids = () => h.evaluate(() => [...document.querySelectorAll("#pages > section")].filter((x) => !x.hidden).map((x) => x.id)), go = async (id) => { const l = await ids(); await h.locator("#dots button").nth(l.indexOf(id)).evaluate((b) => b.click()); await wait(2200); }, pic = async (n) => picture(n, await h.screenshot({ type: "jpeg", quality: 55 }));
    check("keys page is there", (await ids()).includes("deck"), await ids()); await pic("80-phone-music"); const times = await h.locator(".time").first().innerText().catch(() => ""); check("song time on the phone", /3:4[45]/.test(times), times.replace(/\n/g, " "));
    await h.locator(".time input").first().evaluate((b) => { b.value = b.max / 2; b.dispatchEvent(new Event("input", { bubbles: true })); b.dispatchEvent(new Event("change", { bubbles: true })); }).catch((x) => console.log(String(x).slice(0, 200))); await wait(4500); const mid = await h.locator(".time").first().innerText().catch(() => ""); check("song jumps from the phone", /1:5\d|2:0\d/.test(mid), mid.replace(/\n/g, " "));
    await go("deck"); await pic("80-phone-keys"); const press = (t) => h.locator("#deckKeys button", { hasText: t }).first().click();
    sh("Set-Clipboard x"); await press("Not defteri"); await wait(5000); const title = sh("Get-Process notepad -EA SilentlyContinue | % MainWindowTitle"); check("key opens a program", /Notepad/i.test(title), title); shot("80-notepad");
    await press("Yaz ve kopyala"); await wait(3500); const clip = ps("win.ps1", "clip"); check("key types and copies", /Merhaba şğıİ 123/.test(clip) || /Merhaba/.test(clip), clip.split(/\r?\n/)[0]); shot("80-typed"); sh("Stop-Process -Name notepad -Force -EA SilentlyContinue");
    await press("Gece"); await wait(2500); console.log("night", await h.locator("#deckKeys button", { hasText: "Gece" }).getAttribute("aria-pressed")); await press("Gece"); await wait(1500); await press("Site"); await wait(3000); shot("80-site");
    await go("options"); await pic("80-phone-order"); const before = await ids(); const grip = h.locator("#options [aria-roledescription], #options .grip, #options button.grip").nth(2); if (await grip.count()) { await grip.focus(); await h.keyboard.press("ArrowUp"); await h.keyboard.press("ArrowUp"); await wait(1500); } const after = await ids(); check("page order changes", before.join() !== after.join(), after); await pic("80-phone-order2");
    await e.close(); await inv(p, "phone_forget").catch(() => {}); await inv(p, "phone_stop").catch(() => {}); sh("Stop-Process -Name chrome -Force -EA SilentlyContinue");
  });
  console.log("\n=== logs"); for (const f of fs.readdirSync(DATA, { recursive: true }).filter((f) => /\.log$/.test(f))) console.log("--", f, "\n", fs.readFileSync(`${DATA}\\${f}`, "utf8").slice(-3000));
  closePortik(); process.exit(0);
})();
