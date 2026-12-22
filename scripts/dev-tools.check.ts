// bun scripts/dev-tools.check.ts
import { base64, cronDescribe, cronNext, detect, formatJson, hashes, jwtDecode, lorem, password, timestamp } from "../src/devTools";
const same = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
const throws = (f: () => unknown) => { try { f(); } catch { return; } throw new Error("should have thrown"); };

same(timestamp("1797964496")?.toISOString(), "2026-12-22T18:34:56.000Z");
same(timestamp("1797964496000")?.getTime(), 1797964496000);
same(timestamp("abc"), null);

const from = new Date(2026, 11, 22, 21, 35, 4);
const at = (d: Date) => [d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()];
same(cronNext("* * * * * *", 2, from).map(at), [[12, 22, 21, 35, 5], [12, 22, 21, 35, 6]]);
same(cronNext("30 9 * * *", 1, from).map(at), [[12, 23, 9, 30, 0]]);
same(cronNext("0 0 1 JAN *", 1, from).map((d) => d.getFullYear()), [2027]);
same(cronNext("0 12 * * MON", 1, from).map(at), [[12, 28, 12, 0, 0]]);
same(cronNext("*/15 22 * * *", 2, from).map(at), [[12, 22, 22, 0, 0], [12, 22, 22, 15, 0]]);
same(cronNext("0 0 30 2 *", 1, from), []);
throws(() => cronNext("61 * * * *", 1, from));
throws(() => cronNext("* * *", 1, from));
same(cronDescribe("* * * * * *"), "Her saniye");

same(base64("Şöför ✓", true), "xZ7DtmbDtnIg4pyT");
same(base64("xZ7DtmbDtnIg4pyT", false), "Şöför ✓");
throws(() => base64("%%%", false));

const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig";
same(JSON.parse(jwtDecode(jwt).payload), { sub: "1" });
throws(() => jwtDecode("abc"));

same(formatJson('{"b":1,"a":{"d":2,"c":3}}', 2, true).text, '{\n  "a": {\n    "c": 3,\n    "d": 2\n  },\n  "b": 1\n}');
same(formatJson("[12345678901234567890]", 2, false).rounded, true);
same(formatJson("[1.5]", 2, false).rounded, false);

const h = await hashes("abc");
same(h.MD5, "900150983cd24fb0d6963f7d28e17f72");
same(h.SHA1, "a9993e364706816aba3e25717850c26c9cd0d89d");
same(h.SHA256.slice(0, 16), "ba7816bf8f01cfea");
same((await hashes("")).MD5, "d41d8cd98f00b204e9800998ecf8427e");
same((await hashes("a".repeat(100))).MD5, "36a92cc94a9e0fa21f625f8bfb007adf");

same(password(30, ["ab", "12"], "a,1").split("").every((c) => "b2".includes(c)), true);
same(password(30, ["ab"], "").length, 30);
throws(() => password(5, ["a"], "a"));

same(lorem("words", 5, true), "Lorem ipsum dolor sit amet");
same(lorem("sentences", 3, false).split(".").length, 4);

same(detect(jwt), "jwt");
same(detect(' {"a":1} '), "json");
same(detect("1797964496"), "time");
same(detect("merhaba"), null);
console.log("dev tools ok");
