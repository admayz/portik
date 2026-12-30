// Finds a sign-in or confirmation code in a notification, so the notch can offer to copy it. It only looks:
// the code is not kept, logged or sent anywhere.

// Words that say a code is for signing in or confirming something.
const STRONG = /doğrulama|dogrulama|onay kodu|şifre|sifre|parola|tek kullanımlık|tek seferlik|güvenlik kodu|giriş kodu|verification|verify|one[- ]time|passcode|\botp\b|2fa|sign[- ]?in|log[- ]?in|security code|confirmation code|bestätigungs|sicherheitscode|einmal|vérification|verificación|de un solo uso|weryfikac|jednorazow|logowani|رمز التحقق|رمز التأكيد|验证码|校验码|动态码|确认码|驗證碼|確認碼/g;
// "code" alone may also belong to a parcel or a discount.
const WEAK = /\bcode\b|\bkod(u|unuz)?\b|\bcódigo\b|رمز/g;
const NOT_FOR_SIGNING_IN = /indirim|kampanya|kupon|hediye|promosyon|promo|coupon|discount|voucher|takip|tracking|kargo|rabatt|gutschein|réduction|descuento|rabat|zniżk/;

// 4 to 8 digits, "123 456" or "123-456", or 6 to 8 capitals and digits with at least two of the digits.
const CANDIDATE = /(?<![\p{L}\p{N}])(\d{3}[ -]\d{3}|\d{4,8}|(?=[A-Z]*\d[A-Z]*\d)[A-Z0-9]{6,8})(?![\p{L}\p{N}])/gu;

/** An amount, date, time, phone or card number, or a year. */
function somethingElse(text: string, at: number, token: string): boolean {
  const before = text.slice(0, at);
  const after = text.slice(at + token.length);
  if (/[$€£₺+#*/.,]$/.test(before) || /\d[ :-]$/.test(before)) return true;
  if (/^([.,:/-]\d|[ ]\d{2,}|%| ?(tl|try|usd|eur|gbp|zł|₺|€|\$)(?![\p{L}]))/iu.test(after)) return true;
  if (/(ending in|ends with|sonu|no:|numaralı)\s*$/i.test(before) || /^\s*(ile biten|numaralı|nolu)/i.test(after)) return true;
  // "2026" is a code only when the words right before or after it say so. "Kodunuz" (your code) needs nothing in between.
  return /^(19|20)\d\d$/.test(token) && !/((code|kod|kodu|şifre|otp)\s*(is|:|：)|(kodunuz|şifreniz)\s*(:|：)?)\s*$/i.test(before) && !/^\s*(is your|doğrulama|onay)/i.test(after);
}

export function findLoginCode(title: string, body: string): string | null {
  const text = `${title}\n${body}`;
  // The Turkish İ would get a second dot in small letters and match nothing.
  const low = text.replace(/İ/g, "i").toLowerCase();
  const strong = [...low.matchAll(STRONG)];
  const hints = [...strong, ...low.matchAll(WEAK)];
  if (!hints.length || (!strong.length && NOT_FOR_SIGNING_IN.test(low))) return null;
  let best: { code: string; far: number } | null = null;
  for (const m of text.matchAll(CANDIDATE)) {
    const [token, at] = [m[1], m.index];
    if (somethingElse(text, at, token)) continue;
    // The one closest to a word that names it.
    const far = Math.min(...hints.map((h) => (at >= h.index ? at - h.index - h[0].length : h.index - at - token.length)));
    if (far <= 80 && (!best || far < best.far)) best = { code: token.replace(/[ -]/g, ""), far };
  }
  return best?.code ?? null;
}
