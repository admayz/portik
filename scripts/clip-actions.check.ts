// bun scripts/clip-actions.check.ts
import { colorFormats, textActions } from "../src/components/clipActions";
const same = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
const sky = [["HEX", "#38BDF8"], ["RGB", "rgb(56, 189, 248)"], ["HSL", "hsl(198, 93%, 60%)"]];
same(colorFormats("#38bdf8"), sky);
same(colorFormats("rgb(56 189 248)"), sky);
same(colorFormats("#f00")[2][1], "hsl(0, 100%, 50%)");
same(colorFormats("hsl(120, 100%, 25%)")[0][1], "#008000");
same(colorFormats("rgba(0,0,0,0.5)")[0][1], "#00000080");
same(colorFormats("merhaba"), []);
same(textActions("ılık İş")[0], ["BÜYÜK HARF", "ILIK İŞ"]);
same(textActions('{"a":1}').at(-1), ["JSON düzenle", '{\n  "a": 1\n}']);
console.log("clip actions ok");
