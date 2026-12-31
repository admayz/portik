// Marks the first-run tour as seen, so the notch is at rest in the pictures.
const { chromium } = require("playwright-core");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.connectOverCDP("http://127.0.0.1:9222");
  const p = b.contexts().flatMap((c) => c.pages()).find((p) => /localhost\/?$|index\.html/.test(p.url()));
  await p.evaluate(async () => { for (const [k, v] of [["portik-first-run", "done"], ["portik-tour-seen", "1"]]) { localStorage.setItem(k, v); await window.__TAURI_INTERNALS__.invoke("save_setting", { key: k, value: v }); } });
  await wait(2000);
  process.exit(0);
})();
