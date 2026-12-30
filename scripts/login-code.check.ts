import assert from "node:assert";
import { findLoginCode } from "../src/loginCode";

const found: [string, string][] = [
  ["Doğrulama kodunuz: 482913", "482913"],
  ["482913 is your verification code", "482913"],
  ["G-771204 is your Google verification code.", "771204"],
  ["Your code is 123 456. Don't share it.", "123456"],
  ["1234 ile biten kartınızla 1.250,00 TL işlem için tek kullanımlık şifreniz 905512", "905512"],
  ["ONAY KODU: 2024", "2024"],
  ["Doğrulama kodunuz 2024", "2024"],
  ["Sign in with code X7K92Q", "X7K92Q"],
  ["Sipariş 771204 için giriş kodu 7391", "7391"],
  ["【Portik】验证码 664201，5分钟内有效", "664201"],
  ["İşleminizin şifresi 55012. B002", "55012"],
];
for (const [text, code] of found) assert.strictEqual(findLoginCode("Banka", text), code, text);

for (const text of [
  "Toplantı 14:30'da, oda 1204",
  "Kargo takip kodunuz 88213455",
  "İndirim kodu: YAZ2026",
  "Şifrenizi değiştirmeyeli 2026 yılından beri çok oldu",
  "Doğrulama için 0850 222 0 333 numarasını arayın",
  "Verify your payment of 4500 TL",
  "Fatura tutarı 1250 TL, son gün 12.01.2027",
]) assert.strictEqual(findLoginCode("", text), null, text);
assert.strictEqual(findLoginCode("Kodunuz 4821", ""), "4821");
console.log("login code ok");
