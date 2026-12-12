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
console.log("share worker ok");
