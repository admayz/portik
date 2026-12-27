/** "ses 30", "gece ışığı aç", "spotify 20" typed into the quick search. Checked by scripts/quick-commands.check.ts. */
export type Command =
  | { kind: "volume"; value: number }
  | { kind: "brightness"; value: number }
  | { kind: "app-volume"; name: string; pids: number[]; value: number }
  | { kind: "wifi"; on: boolean }
  | { kind: "bluetooth"; on: boolean }
  | { kind: "night-light"; on: boolean };

const fold = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "").replace(/[\s\-_.]+/g, "");
const LEVELS = new Map<string, "volume" | "brightness">([["ses", "volume"], ["volume", "volume"], ["parlaklik", "brightness"], ["brightness", "brightness"]]);
const SWITCHES = new Map<string, "wifi" | "bluetooth" | "night-light">([["wifi", "wifi"], ["bluetooth", "bluetooth"], ["geceisigi", "night-light"], ["nightlight", "night-light"]]);
const ON = ["aç", "on"], OFF = ["kapat", "off"];

export function parseCommand(input: string, sessions: { pid: number; name: string }[]): Command | null {
  const words = /^(.*\S)\s+(\S+)$/.exec(input.trim());
  if (!words) return null;
  const subject = fold(words[1]), last = words[2].toLocaleLowerCase("tr-TR");
  const number = /^%?(\d{1,3})%?$/.exec(last);
  if (number) {
    const value = Number(number[1]);
    if (value > 100 || !subject) return null;
    const level = LEVELS.get(subject);
    if (level) return { kind: level, value };
    // Two letters and up, so "a 5" does not pick a program.
    const name = subject.length > 1 && sessions.find((s) => fold(s.name).startsWith(subject))?.name;
    return name ? { kind: "app-volume", name, pids: sessions.filter((s) => s.name === name).map((s) => s.pid), value } : null;
  }
  const target = SWITCHES.get(subject);
  if (!target) return null;
  return ON.includes(last) ? { kind: target, on: true } : OFF.includes(last) ? { kind: target, on: false } : null;
}
