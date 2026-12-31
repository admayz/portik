/** The emoji and symbol picker's lists and its search. */
import data from "./emojiData.json";

/** `skins` are the five skin tones, light to dark. */
export type Pick = { char: string; tr: string; en: string; words: string; version: number; skins?: string[]; skinsSince?: number };

type Row = [string, string, string, string, number, string[]?, number?];
/** Nine groups: faces, people, nature, food, travel, activities, objects, signs, flags. */
export const EMOJI: Pick[][] = (data as unknown as Row[][]).map((group) => group.map(([char, tr, en, words, version, skins, skinsSince]) => ({ char, tr, en, words, version, skins, skinsSince })));

// Signs that are not on the keyboard: "char Turkish name | English name".
const SIGNS = `
₺ Türk lirası | Turkish lira
€ avro euro | euro
$ dolar | dollar
£ sterlin | pound sterling
¥ yen yuan | yen yuan
₽ ruble | ruble
₹ rupi | rupee
₩ won | won
₼ manat | manat
₸ tenge | tenge
₴ grivna | hryvnia
₿ bitcoin | bitcoin
¢ sent | cent
→ sağ ok | right arrow
← sol ok | left arrow
↑ yukarı ok | up arrow
↓ aşağı ok | down arrow
↔ çift yönlü ok | left right arrow
↕ yukarı aşağı ok | up down arrow
⇒ çift çizgili sağ ok ise | double right arrow implies
⇐ çift çizgili sol ok | double left arrow
⇔ ancak ve ancak çift ok | if and only if double arrow
↗ sağ üst ok | up right arrow
↘ sağ alt ok | down right arrow
↩ geri dönüş oku | return arrow
↻ yenile dönen ok | clockwise arrow
± artı eksi | plus minus
× çarpı | multiply times
÷ bölü | divide
≈ yaklaşık | approximately
≠ eşit değil | not equal
≤ küçük eşit | less than or equal
≥ büyük eşit | greater than or equal
∞ sonsuz | infinity
√ karekök | square root
∑ toplam sigma | sum
∏ çarpım | product
∫ integral | integral
∂ kısmi türev | partial derivative
∆ delta fark | delta difference
∇ nabla | nabla
∈ elemanı | element of
∉ elemanı değil | not an element of
⊂ alt küme | subset
∪ birleşim | union
∩ kesişim | intersection
∅ boş küme | empty set
∀ her | for all
∃ vardır | there exists
¬ değil | not
∧ ve | and
∨ veya | or
∴ o halde | therefore
° derece | degree
℃ santigrat derece | celsius
℉ fahrenhayt | fahrenheit
µ mikro | micro
Ω ohm omega | ohm omega
‰ binde | per mille
½ yarım | one half
⅓ üçte bir | one third
¼ çeyrek | one quarter
¾ dörtte üç | three quarters
⅔ üçte iki | two thirds
⅛ sekizde bir | one eighth
¹ üst bir | superscript one
² kare üst iki | squared
³ küp üst üç | cubed
ⁿ üst n | superscript n
₁ alt bir | subscript one
₂ alt iki | subscript two
— uzun çizgi | em dash
– orta çizgi | en dash
… üç nokta | ellipsis
• madde imi nokta | bullet
· orta nokta | middle dot
« sol açılı tırnak | left angle quote
» sağ açılı tırnak | right angle quote
“ açan tırnak | left double quote
” kapatan tırnak | right double quote
‘ açan tek tırnak | left single quote
’ kesme işareti tek tırnak | apostrophe right single quote
„ alt tırnak | low quote
¿ ters soru işareti | inverted question mark
¡ ters ünlem | inverted exclamation mark
‽ soru ünlem | interrobang
§ paragraf bölüm | section
¶ paragraf sonu | paragraph
† haç dipnot | dagger
© telif hakkı | copyright
® tescilli marka | registered
™ ticari marka | trademark
№ numara | numero
℗ ses kaydı hakkı | sound recording copyright
✓ onay tik | check mark
✔ kalın onay tik | heavy check mark
✗ çarpı işareti | cross mark
★ dolu yıldız | black star
☆ boş yıldız | white star
♥ kalp | heart
♡ boş kalp | white heart
♦ karo | diamond suit
♣ sinek | club suit
♠ maça | spade suit
♪ nota | music note
♫ notalar | music notes
● dolu daire | black circle
○ boş daire | white circle
■ dolu kare | black square
□ boş kare | white square
▲ yukarı üçgen | up triangle
▼ aşağı üçgen | down triangle
◆ dolu baklava | black diamond
⌘ komut tuşu | command key
⌥ option tuşu | option key
⇧ shift üst karakter tuşu | shift key
⏎ enter giriş tuşu | enter return key
⌫ silme tuşu | backspace key
⇥ sekme tuşu | tab key
α alfa | alpha
β beta | beta
γ gama | gamma
δ delta küçük | delta small
ε epsilon | epsilon
θ teta | theta
λ lambda | lambda
π pi | pi
ρ ro | rho
σ sigma küçük | sigma small
τ tau | tau
φ fi | phi
ψ psi | psi
ω omega küçük | omega small
â şapkalı a | a circumflex
î şapkalı i | i circumflex
û şapkalı u | u circumflex
ß keskin s | sharp s
æ ae | ae ligature
ø çizgili o | o slash
å halkalı a | a ring
ñ tilde n | n tilde
é vurgulu e | e acute
`;

export const SYMBOLS: Pick[] = SIGNS.trim().split("\n").map((line) => {
  const at = line.indexOf(" ");
  const [tr, en] = line.slice(at + 1).split(" | ");
  return { char: line.slice(0, at), tr, en, words: "", version: 0 };
});

/** Lower case without Turkish letters or accents, so "gulen" finds "gülen". */
export const fold = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "");

/** Punctuation counts as a space, in names and in what is typed, so "e-posta" and "upside-down" are found. */
const plain = (s: string) => fold(s).replace(/[-:,()“”"]+/g, " ").replace(/\s+/g, " ").trim();

// Built at the first search, not when the window opens.
const indexed = new Map<Pick, { names: string[]; all: string }>();
const index = (p: Pick) => {
  let found = indexed.get(p);
  if (!found) {
    const names = [plain(p.tr), plain(p.en)];
    // A space in front of every word, so a search word only matches the start of one.
    indexed.set(p, (found = { names, all: ` ${names.join(" ")} ${plain(p.words)}` }));
  }
  return found;
};

// What people most often mean, so "kalp" or "ok" lead with these rather than with whatever is listed first.
const COMMON = ["❤️", "😂", "😊", "😍", "👍", "🙏", "🔥", "🎉", "✅", "⭐", "→", "←", "↑", "↓", "↔", "👌"];

/** Every word of the query has to start a word of the name or its keywords; names that start with it come first. */
export function search(picks: Pick[], query: string, max = 160): Pick[] {
  if (!query.trim()) return [];
  const exact = picks.filter((p) => p.char === query.trim());
  const q = plain(query);
  if (!q) return exact;
  const words = q.split(" ").map((w) => ` ${w}`);
  const rank = (p: Pick) => {
    const { names, all } = index(p);
    if (!words.every((w) => all.includes(w))) return null;
    if (names.includes(q)) return 0;
    if (names.some((n) => n.startsWith(q))) return 1;
    return words.every((w) => names.some((n) => ` ${n}`.includes(w))) ? 2 : 3;
  };
  const found = picks.flatMap((p) => {
    const r = rank(p);
    if (r === null) return [];
    // A common sign that matches by its name comes before the rest, in the order of the list.
    const common = r < 3 ? COMMON.indexOf(p.char) : -1;
    return [[common < 0 ? r : common / COMMON.length - 1, p] as const];
  });
  return [...exact, ...found.sort((a, b) => a[0] - b[0]).map(([, p]) => p)].slice(0, max);
}
