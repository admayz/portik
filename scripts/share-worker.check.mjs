// bun scripts/share-worker.check.mjs
import worker from "../share/worker.js";
const store = new Map();
const env = {
  KEY: "secret\n",
  AI: { run: async (_model, { messages }) => ({ response: ` <text>çeviri:${messages[1].content.split("\n")[2]}</text> ` }) },
  BUCKET: {
    put: async (k, body, o) => store.set(k, { body, ...o }),
    get: async (k) => store.get(k) ?? null,
    delete: async (k) => store.delete(k),
    list: async () => ({ objects: [...store].map(([key, o]) => ({ key, size: o.body.length, uploaded: new Date(), customMetadata: o.customMetadata })) }),
  },
};
const ask = (path, init) => worker.fetch(new Request(`https://ss.example.com${path}`, init), env);
const same = (a, b, what) => { if (a !== b) throw new Error(`${what}: ${a} != ${b}`); };
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const auth = { authorization: "Bearer secret" };

same((await ask("/upload?days=1", { method: "POST", body: png })).status, 401, "no key");
same((await ask("/upload?days=1", { method: "POST", body: png, headers: { authorization: "Bearer wrong" } })).status, 401, "wrong key");
same((await ask("/upload?days=3", { method: "POST", body: png, headers: auth })).status, 400, "days");
same((await ask("/upload?days=1", { method: "POST", body: "<html>", headers: auth })).status, 415, "not a png");
const { url } = await (await ask("/upload?days=1", { method: "POST", body: png, headers: auth })).json();
const path = new URL(url).pathname;
same(/^\/1\/[\w-]{22}\.png$/.test(path), true, `link shape ${path}`);
same((await ask(path)).headers.get("content-type"), "image/png", "served");
same((await ask("/list")).status, 401, "list without key");
same((await (await ask("/list", { headers: auth })).json())[0].url, url, "listed");
same((await ask(path, { method: "DELETE" })).status, 401, "delete without key");
store.get(path.slice(1)).customMetadata.expires = "1";
same((await ask(path)).status, 404, "expired");
same((await (await ask("/list", { headers: auth })).json()).length, 0, "expired not listed");
same((await ask(path, { method: "DELETE", headers: auth })).status, 200, "delete");
same(store.size, 0, "gone");
same((await ask("/upload")).status, 404, "upload by GET");
same((await worker.fetch(new Request("https://x/upload?days=1", { method: "POST", body: png, headers: auth }), { ...env, KEY: "" })).status, 401, "no key configured");
const say = (body, headers = auth) => ask("/translate", { method: "POST", body: JSON.stringify(body), headers });
same((await say({ text: "hi" }, {})).status, 401, "translate without key");
same((await say({ text: "" })).status, 400, "nothing to translate");
same((await say({ text: "x".repeat(4001) })).status, 400, "too long");
same((await (await say({ text: " hi " })).json()).text, "çeviri:hi", "translated");
env.AI.run = async () => { throw new Error("quota"); };
same((await say({ text: "hi" })).status, 502, "model failure");
const send = (query, body = "<script>x</script>", headers = auth) => ask(`/file?${query}`, { method: "POST", body, headers: { ...headers, "content-length": String(body.length) } });
same((await send("days=1&name=a.html", "x", {})).status, 401, "file without key");
same((await send("days=0&name=a.html")).status, 400, "files must expire");
const shared = (await (await send(`days=7&name=${encodeURIComponent("../deneme dosyası.html")}`)).json()).url;
same(/\/7\/[\w-]{22}\/_deneme%20dosyas%C4%B1\.html$/.test(shared), true, `file link ${shared}`);
const got = await ask(new URL(shared).pathname);
same(got.headers.get("content-type"), "application/octet-stream", "never a page");
same(got.headers.get("content-disposition").startsWith("attachment;"), true, "downloaded");
same((await ask(new URL(shared).pathname, { method: "DELETE", headers: auth })).status, 200, "file delete");
same(store.size, 0, "file gone");
// What the link is named, and that it opens: no name, only dots, a normal one, one over 120 characters (the end is kept, for the extension).
for (const [query, name] of [
  ["", "dosya"],
  ["&name=", "dosya"],
  ["&name=...", "dosya"],
  ["&name=rapor.pdf", "rapor.pdf"],
  [`&name=${encodeURIComponent(`${"😀".repeat(200)}.pdf`)}`, `${"😀".repeat(116)}.pdf`],
]) {
  const path = new URL((await (await send(`days=1${query}`, "içerik")).json()).url).pathname;
  const file = await ask(path);
  same(file.status, 200, `opens ${path}`);
  same(await file.text(), "içerik", "file content");
  same(decodeURIComponent(path.split("/")[3]), name, "file name");
  same(file.headers.get("content-disposition"), `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "download name");
}
console.log("share worker ok");
