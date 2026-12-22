// bun scripts/text-tools.check.ts
import { caseForms, colorForms, diffLines, matches } from "../src/textTools";
const same = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
const marks = (a: string, b: string) => diffLines(a, b).map((l) => l.mark + l.text);

same(marks("a\nb\nc", "a\nx\nc"), [" a", "-b", "+x", " c"]);
same(marks("a\r\nb", "a\nb"), [" a", " b"]);
same(marks("", "a"), ["+a"]);
same(marks('{"b":1,"a":2}', '{ "a": 2, "b": 1 }').every((m) => m.startsWith(" ")), true);

same(matches("\\d+", "g", "a1b22").map((m) => [m.at, m.text]), [[1, "1"], [3, "22"]]);
same(matches("(\\w)=(\\w)", "", "a=b c=d").map((m) => m.groups), [["a", "b"]]);
same(matches("x*", "g", "ab").length, 3);

same(colorForms("#ff8800"), { hex: "#ff8800", rgb: "rgb(255, 136, 0)", hsl: "hsl(32, 100%, 50%)" });
same(colorForms("rgb(255,136,0)")?.hex, "#ff8800");
same(colorForms("hsl(0, 100%, 50%)")?.hex, "#ff0000");
same(colorForms("#f80")?.hex, "#ff8800");
same(colorForms("rgb(300,0,0)"), null);
same(colorForms("mavi"), null);

const c = caseForms("Merhaba dünya_fooBar", "tr-TR");
same([c.camel, c.snake, c.kebab], ["merhabaDünyaFooBar", "merhaba_dünya_foo_bar", "merhaba-dünya-foo-bar"]);
same(caseForms("istanbul", "tr-TR").upper, "İSTANBUL");
console.log("text tools ok");
