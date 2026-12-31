// bun scripts/speed-test.check.ts
// The NDT7 client against a fake server: the speeds it reports and the ways a test can fail.
import assert from "node:assert";
import { speedTest, type Speed } from "../src/speedTest";

let now = 0;
performance.now = () => now;
let refuse = false, silent = false, slept = false;

class Server {
  static OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  onopen?: (() => void) | null;
  onmessage?: ((e: { data: unknown }) => void) | null;
  onclose?: (() => void) | null;
  constructor(url: string, protocol: string) {
    assert.strictEqual(protocol, "net.measurementlab.ndt.v7");
    setTimeout(() => {
      if (refuse) return this.onclose?.();
      this.onopen?.();
      if (silent) return;
      if (url.includes("down")) {
        now += 1000;
        this.onmessage?.({ data: new Blob([new Uint8Array(2_500_000)]) }); // 20 Mbit in a second
        this.onmessage?.({ data: JSON.stringify({ TCPInfo: { MinRTT: 12_000 } }) });
      } else {
        now += 1000;
        this.onmessage?.({ data: JSON.stringify({ TCPInfo: { BytesReceived: 1_250_000, ElapsedTime: 1_000_000 } }) });
      }
      if (slept) now += 60_000;
      this.onclose?.();
    });
  }
  send() { this.bufferedAmount = Infinity; }
  close() { }
}
const reply = { results: [{ location: { city: "Istanbul", country: "TR" }, urls: { "wss:///ndt/v7/download": "wss://a/down", "wss:///ndt/v7/upload": "wss://a/up" } }] };
let status = 200;
Object.assign(globalThis, { WebSocket: Server, fetch: async () => ({ status, ok: status === 200, json: async () => reply }) });

const seen: Speed[] = [];
const run = () => speedTest(new AbortController().signal, (s) => seen.push(s));

assert.deepStrictEqual(await run(), { down: 20, up: 10, ping: 12, server: "Istanbul, TR" });
assert.deepStrictEqual(seen.at(-1), { phase: "up", mbps: 10, ping: 12, server: "Istanbul, TR" });

refuse = true;
await assert.rejects(run(), /bağlanılamadı/);
refuse = false;

// A page that slept through the end of a test must not report what it had.
slept = true;
await assert.rejects(run(), /yarıda/);
slept = false;

status = 204;
await assert.rejects(run(), /dolu/);
status = 200;

silent = true;
const stopped = new AbortController();
const waiting = speedTest(stopped.signal, () => { });
setTimeout(() => stopped.abort(new Error("stopped")), 10);
await assert.rejects(waiting, /stopped/);

console.log("speed test ok");
