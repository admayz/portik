// bun scripts/quick-calc.check.ts
import { calculate, convertUnit, moneyQuestion } from "../src/quickCalc";
const same = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
same(calculate("2+3*4"), 14);
same(calculate("(2+3) x 4"), 20);
same(calculate("200*18%"), 36);
same(calculate("-2^2"), 4);
same(calculate("1,5+1"), 2.5);
same(calculate("2026"), null);
same(calculate("1/0"), null);
same(calculate("2+"), null);
same(convertUnit("10 km mil")?.value.toFixed(3), "6.214");
same(convertUnit("100 c to f"), { value: 212, unit: "F" });
same(convertUnit("5 kg km"), null);
same(moneyQuestion("100 dolar"), { n: 100, from: "USD", to: "TRY" });
same(moneyQuestion("50 euro usd"), { n: 50, from: "EUR", to: "USD" });
same(moneyQuestion("3 elma"), null);
console.log("quick calc ok");
