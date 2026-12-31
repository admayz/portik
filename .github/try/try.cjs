const { chromium } = require("playwright-core");
const { spawn, spawnSync } = require("child_process");
const path = require("path");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, s = 40) => { const end = Date.now() + s * 1000; for (;;) { const v = await Promise.resolve().then(f).catch(() => null); if (v) return v; if (Date.now() > end) throw Error("timed out: " + f); await wait(500); } };
const picture = async (p, name) => console.log(`@@PIC ${name} ${(await p.screenshot({ type: "jpeg", quality: 60 })).toString("base64")}`);
const check = (n, ok, d = "") => console.log(`${ok ? "@@PASS" : "@@FAIL"} ${n} ${JSON.stringify(d)}`);
const exe = path.resolve(process.argv[2]);

(async () => {
  spawnSync("powershell", ["-NoProfile", "-Command", `foreach ($r in 'HKLM:','HKCU:') { $k = "$r\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments"; New-Item -Force $k | Out-Null; Set-ItemProperty $k 'portik.exe' '--remote-debugging-port=9222' }`]);
  spawn(exe, [], { detached: true, stdio: "ignore" }).unref();
  let browser, p;
  const errors = [];
  const pages = () => browser.contexts().flatMap((c) => c.pages());
  const page = (part) => until(() => pages().find((x) => x.url().includes(part)));
  // A connected debugger is sent every WebSocket frame, which slows the test far below the line's speed,
  // so it is detached while a measurement runs.
  const attach = async () => {
    browser = await until(() => chromium.connectOverCDP("http://127.0.0.1:9222"), 90);
    p = await page("assistant.html");
    p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    p.on("pageerror", (e) => errors.push(e.message));
  };
  browser = await until(() => chromium.connectOverCDP("http://127.0.0.1:9222"), 90);
  await wait(8000);
  const main = await until(() => pages().find((x) => x.url().includes("index.html") || /localhost\/?$/.test(x.url())));
  await main.evaluate(() => { localStorage.setItem("portik-language", "tr"); localStorage.setItem("portik-assistant-tab", "speed"); return window.__TAURI_INTERNALS__.invoke("open_assistant_window"); });
  await page("assistant.html");
  await browser.close();
  await attach();
  await p.getByRole("button", { name: "Kabul ediyorum" }).waitFor();
  await picture(p, "1-consent");
  await p.getByRole("button", { name: "Kabul ediyorum" }).click();
  for (const run of [1, 2]) {
    await p.evaluate(() => setTimeout(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "Testi başlat").click(), 1000));
    await browser.close();
    await wait(35000);
    await attach();
    const text = await p.locator(".cu-view").innerText();
    check(`run ${run} measured down and up`, (await p.locator(".sp-row").count()) === run, text);
  }
  await picture(p, "3-done");
  await p.getByRole("button", { name: "Testi başlat" }).click();
  await p.getByRole("button", { name: "Durdur" }).click();
  await wait(1000);
  check("stop ends it without an error", (await p.locator(".as-empty").count()) === 0 && (await p.getByRole("button", { name: "Testi başlat" }).isVisible()));
  // Closing the window in the middle of a test must end it and save nothing.
  await p.getByRole("button", { name: "Testi başlat" }).click();
  await wait(2000);
  await p.locator(".wc-btn.close").click();
  await wait(4000);
  console.log("hidden:", await p.evaluate(() => [document.hidden, document.querySelector(".cu-view").innerText]));
  await wait(30000);
  const main2 = pages().find((x) => x.url().includes("index.html") || /localhost\/?$/.test(x.url()));
  await main2.evaluate(() => window.__TAURI_INTERNALS__.invoke("open_assistant_window"));
  await wait(3000);
  const after = await p.evaluate(() => [localStorage.getItem("portik-speed-results"), document.querySelector(".cu-view").innerText]);
  check("closing the window stops the test and saves nothing", JSON.parse(after[0]).length === 2 && after[1].includes("Testi başlat"), after[1]);
  check("no page errors", errors.length === 0, errors);
  spawnSync("powershell", ["-NoProfile", "-Command", "Get-Process portik | Stop-Process -Force"]);
  process.exit(0);
})().catch((e) => { console.log("@@FAIL run", e.stack); process.exit(1); });
