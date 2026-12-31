/**
 * Internet speed with M-Lab's NDT7: one WebSocket stream down, then one up, to the nearest public server.
 * https://github.com/m-lab/ndt-server/blob/main/spec/ndt7-protocol.md
 * M-Lab publishes every result with the IP address, so callers ask the user before the first run.
 */
export type Speed = { phase: "down" | "up"; mbps: number; ping?: number; server: string };

const LOCATE = "https://locate.measurementlab.net/v2/nearest/ndt/ndt7?client_name=portik";
const RUN_MS = 10_000;
const mbps = (bytes: number, ms: number) => (ms > 0 ? (bytes * 8) / ms / 1000 : 0);

type Stream = { url: string; signal: AbortSignal; upload: boolean; on: (mbps: number, ping?: number) => void };

function stream({ url, signal, upload, on }: Stream) {
  return new Promise<number>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const ws = new WebSocket(url, "net.measurementlab.ndt.v7");
    // Blobs: only their size is wanted, so the bytes never have to reach the page.
    ws.binaryType = "blob";
    let start = 0, bytes = 0, shown = 0, speed = 0;
    let ping: number | undefined;
    let pump: ReturnType<typeof setTimeout> | undefined;
    const report = (value: number) => {
      speed = value;
      if (performance.now() - shown < 200) return;
      shown = performance.now();
      on(speed, ping);
    };
    const done = (error?: unknown) => {
      clearTimeout(limit);
      clearTimeout(pump);
      signal.removeEventListener("abort", stop);
      ws.onclose = ws.onmessage = ws.onopen = null;
      ws.close();
      if (error) return reject(error);
      // Far past its time means the page was asleep in between, and the figure is not the line's.
      if (start && performance.now() - start > RUN_MS + 5000) return reject(new Error("Ölçüm yarıda kaldı"));
      if (!speed) return reject(new Error("Ölçüm sunucusuna bağlanılamadı"));
      on(speed, ping);
      resolve(speed);
    };
    const stop = () => done(signal.reason);
    // The server ends a test after about ten seconds; this is for one that never does.
    const limit = setTimeout(() => done(), RUN_MS + 5000);
    signal.addEventListener("abort", stop);
    ws.onclose = () => done();
    ws.onopen = () => {
      start = performance.now();
      if (!upload) return;
      let chunk = new Uint8Array(1 << 13);
      const send = () => {
        if (performance.now() - start >= RUN_MS) return done();
        // Bigger messages as more has gone out, and only a few of them waiting at a time.
        while (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 7 * chunk.length) {
          ws.send(chunk);
          bytes += chunk.length;
          if (chunk.length < 1 << 20 && chunk.length < bytes / 16) chunk = new Uint8Array(chunk.length * 2);
        }
        pump = setTimeout(send, 0);
      };
      send();
    };
    ws.onmessage = ({ data }) => {
      const ms = performance.now() - start;
      if (typeof data !== "string") {
        bytes += data.size;
        return report(mbps(bytes, ms));
      }
      try {
        const tcp = JSON.parse(data).TCPInfo;
        if (tcp?.MinRTT > 0) ping = tcp.MinRTT / 1000;
        // Uploading, what counts is what arrived, not what is still waiting here.
        if (upload && tcp?.ElapsedTime > 0) report(mbps(tcp.BytesReceived, tcp.ElapsedTime / 1000));
      } catch { /* a message we don't understand changes nothing */ }
    };
  });
}

export async function speedTest(signal: AbortSignal, on: (s: Speed) => void) {
  const reply = await fetch(LOCATE, { signal });
  if (reply.status === 204 || reply.status === 429) throw new Error("Ölçüm sunucuları bu bağlantı için dolu; biraz sonra yeniden dene");
  if (!reply.ok) throw new Error("Ölçüm sunucusu bulunamadı");
  const near = (await reply.json()).results?.[0];
  const down = near?.urls?.["wss:///ndt/v7/download"], up = near?.urls?.["wss:///ndt/v7/upload"];
  if (!down || !up) throw new Error("Ölçüm sunucusu bulunamadı");
  const server = [near.location?.city, near.location?.country].filter(Boolean).join(", ");
  let ping: number | undefined;
  const run = (url: string, phase: Speed["phase"]) => stream({
    url, signal, upload: phase === "up",
    on: (value, rtt) => on({ phase, mbps: value, ping: phase === "down" ? (ping = rtt) : ping, server }),
  });
  return { down: await run(down, "down"), up: await run(up, "up"), ping, server };
}
