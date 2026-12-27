import assert from "node:assert";
import { parseCommand } from "../src/quickCommands";

const sessions = [{ pid: 1, name: "Spotify" }, { pid: 2, name: "Google Chrome" }, { pid: 3, name: "Google Chrome" }];
const go = (input: string) => parseCommand(input, sessions);

assert.deepStrictEqual(go("ses 30"), { kind: "volume", value: 30 });
assert.deepStrictEqual(go("Volume 30%"), { kind: "volume", value: 30 });
assert.deepStrictEqual(go("PARLAKLIK %60"), { kind: "brightness", value: 60 });
assert.deepStrictEqual(go("spotify 0"), { kind: "app-volume", name: "Spotify", pids: [1], value: 0 });
assert.deepStrictEqual(go("google 20"), { kind: "app-volume", name: "Google Chrome", pids: [2, 3], value: 20 });
assert.deepStrictEqual(go("wi-fi kapat"), { kind: "wifi", on: false });
assert.deepStrictEqual(go("Bluetooth AÇ"), { kind: "bluetooth", on: true });
assert.deepStrictEqual(go("gece ışığı aç"), { kind: "night-light", on: true });
assert.deepStrictEqual(go("night light off"), { kind: "night-light", on: false });
for (const not of ["ses", "ses 101", "30", "10 dk", "g 5", "fifa 23", "wifi 30", "ses aç", "wifi parola", "constructor 5", "constructor aç", ""]) assert.strictEqual(go(not), null, not);
console.log("quick commands ok");
