/**
 * The words of the website, Turkish and English side by side. The full feature list and the release notes are not here:
 * build.ts takes them from the app itself (src/settings/guide.ts and src/changelog.json) at the last published version.
 */
type Pair = [tr: string, en: string];

export const T = {
  title: ["Portik: Windows için çentik ve dock", "Portik: a notch and dock for Windows"],
  description: [
    "Windows için ücretsiz ve açık kaynak çentik ve dock. Pano geçmişi, hızlı arama, ekran görüntüsü, çeviri, indirmeler ve widget'lar tek uygulamada.",
    "A free, open source notch and dock for Windows. Clipboard history, quick search, screenshots, translation, downloads and widgets in one app.",
  ],
  skip: ["İçeriğe geç", "Skip to content"],
  features: ["Tüm özellikler", "All features"],
  news: ["Yenilikler", "What's new"],
  source: ["GitHub", "GitHub"],
  other: ["English", "Türkçe"],
  get: ["İndir", "Download"],
  menu: ["Menü", "Menu"],
  theme: ["Koyu ya da açık görünüm", "Dark or light look"],

  heading: ["Windows için çentik ve dock", "A notch and dock for Windows"],
  lead: [
    "Pano geçmişi, hızlı arama, ekran görüntüsü, çeviri, indirmeler ve widget'lar da içinde. Ücretsiz ve açık kaynak.",
    "With clipboard history, quick search, screenshots, translation, downloads and widgets built in. Free and open source.",
  ],
  download: ["Windows için indir", "Download for Windows"],
  heroAlt: ["Açık çentikte çalan şarkı", "The open notch with the playing song"],
  dockAlt: ["Dock: güç, hava durumu, masaüstleri, uygulamalar, saat ve bildirimler", "The dock: power, weather, desktops, apps, clock and notifications"],

  screen: ["Deneyebileceğin Portik ekranı", "A Portik screen to try"],
  hint: ["Bu ekran çalışıyor, dene.", "This screen works, try it."],
  hintMouse: ["Çentiğin üstüne gel, dock'taki simgelere tıkla ya da aşağıdan bir pencere aç.", "Hover over the notch, click the icons in the dock, or open a window from below."],
  hintTouch: ["Çentiğe ve dock'taki simgelere dokun ya da aşağıdan bir pencere aç.", "Tap the notch and the icons in the dock, or open a window from below."],
  try: ["Burada dene", "Try it here"],
  close: ["Pencereyi kapat", "Close the window"],

  notch: ["Çentik", "The notch"],
  notchText: [
    "Ekranın üstünde saat ve çalan şarkı durur. Üstüne gelince açılır, tekerlekle sayfalar arasında gezersin. Hangi sayfaların görüneceğini sen seçersin.",
    "The time and the playing song sit at the top of the screen. Hover to open it and turn the wheel to change pages. You choose which pages it has.",
  ],

  dock: ["Dock", "The dock"],
  dockText: [
    "Görev çubuğunun yerine geçer. Her monitörde ayrı durabilir, pencere gelince gizlenebilir.",
    "Takes the place of the taskbar. It can sit on every monitor and hide when a window covers it.",
  ],

  search: ["Hızlı arama", "Quick search"],
  searchText: ["Uygulama açar, hesap yapar, birim ve para çevirir, hatırlatıcı kurar.", "Opens apps, does sums, converts units and money, and sets reminders."],
  clipboard: ["Pano geçmişi", "Clipboard history"],
  clipboardText: [
    "Kopyaladığın yazı, resim, renk, bağlantı ve dosyalar 30 gün durur. Resimlerin içindeki yazı da aranır. Kayıtlar diskte şifrelidir.",
    "Text, images, colours, links and files you copy stay for 30 days. The text inside images is searched too. Everything is encrypted on disk.",
  ],

  shot: ["Ekran görüntüsü ve kaydı", "Screenshots and recording"],
  shotText: [
    "Alanı seç, ok ve numara koy, görünmesini istemediğini bulanıklaştır. Resimdeki yazıyı kopyalar, QR kodu okur. Ekranı 5 dakikaya kadar sessiz video olarak da kaydeder.",
    "Select an area, add arrows and numbers, blur what should stay private. It copies the text in a picture and reads QR codes. It also records the screen as silent video, up to 5 minutes.",
  ],

  widgets: ["Masaüstünde 16 widget", "16 widgets on the desktop"],
  widgetsText: [
    "Dock'taki araçlardan ekle, sürükle, köşesinden büyüt. Hava, sistem ve müzik büyüdükçe daha çok şey gösterir.",
    "Add them from the dock's tools, drag them around and resize from the corner. Weather, system and music show more as they grow.",
  ],

  keys: ["Kısayollar", "Shortcuts"],
  keysText: ["Hepsi Ayarlar'dan değişir.", "All of them can be changed in Settings."],

  privacy: ["Verilerin sende kalır", "Your data stays with you"],
  privacyText: [
    "Portik hesap istemez. Ayarlar, pano geçmişi, notlar ve kullanım kayıtları kendi bilgisayarında durur. Hava durumu, şarkı sözü, kur ve şarkı tanıma gibi özellikler internete çıkar; hangisinin nereye bağlandığı listede yazar.",
    "Portik has no account. Settings, clipboard history, notes and usage records stay on your computer. Weather, lyrics, exchange rates and song recognition use the internet; the list says what connects where.",
  ],
  privacyLink: ["Neyin nereye bağlandığını gör", "See what connects where"],

  install: ["Kurulum", "Installing"],
  version: ["Sürüm", "Version"],
  warnTitle: ["“Bilinmeyen yayıncı” uyarısı çıkarsa", "If Windows warns about an unknown publisher"],
  warn: [
    "Windows ilk açılışta uyarabilir, çünkü Portik'in ücretli bir imza sertifikası yok. Devam etmek için Ek bilgi'ye, sonra Yine de çalıştır'a tıkla.",
    "Windows may warn you the first time, because Portik has no paid signing certificate. To go on, click More info, then Run anyway.",
  ],
  check: [
    "İndirdiğin dosyanın değişmediğini SHA-256 kodlarıyla karşılaştırabilirsin.",
    "You can compare the file you downloaded with its SHA-256 code.",
  ],
  checkLink: ["Kodları aç", "Open the codes"],
  updates: [
    "Ayarlar › Hakkında'da Otomatik Güncelleme'yi açarsan yeni sürümler kendiliğinden kurulur.",
    "Turn on Auto Update in Settings › About and new versions install by themselves.",
  ],
  portable: ["Kurulumsuz sürüm (zip)", "Portable version (zip)"],

  added: ["Eklenenler", "Added"],
  fixed: ["Düzeltilenler", "Fixed"],
  older: ["Önceki sürümler", "Earlier versions"],
  tagline: ["Windows için ücretsiz ve açık kaynak çentik ve dock.", "A free and open source notch and dock for Windows."],
  project: ["Proje", "Project"],
  code: ["Kaynak kod", "Source code"],
  releases: ["Bütün sürümler", "All versions"],
  sample: ["Bu sayfadaki şarkı, dosya ve sayılar örnektir.", "The songs, files and numbers on this page are examples."],
  licence: ["GPLv3 lisansı", "GPLv3 licence"],
  credit: ["Nectar'ın değiştirilmiş bir sürümüdür; Nectar da Bloom'dan türemiştir.", "A modified version of Nectar, which comes from Bloom."],
  report: ["Sorun bildir", "Report a problem"],

  featuresTitle: ["Portik'in tüm özellikleri", "Everything Portik can do"],
  featuresLead: ["Uygulamadaki rehberin aynısı. Orada Ayarlar › Rehber'de durur.", "The same guide is in the app, under Settings › Guide."],
  find: ["Özellik ara", "Search features"],
  none: ["Eşleşen özellik yok.", "No feature matches."],
} satisfies Record<string, Pair>;

/** Windows to open on the screen at the top: page, name, shortcut. */
export const OPEN: [string, Pair, Pair?][] = [
  ["search", ["Hızlı arama", "Quick search"], ["Alt+Boşluk", "Alt+Space"]],
  ["clipboard", ["Pano geçmişi", "Clipboard history"], ["Alt+\"", "Alt+`"]],
  ["shot", ["Ekran görüntüsü", "Screenshot"], ["Alt+Shift+S", "Alt+Shift+S"]],
  ["downloads", ["İndirmeler", "Downloads"], ["Alt+Shift+I", "Alt+Shift+I"]],
  ["calendar", ["Takvim", "Calendar"]],
  ["devtools", ["Araç kutusu", "Toolbox"]],
  ["assistant", ["Sistem asistanı", "System assistant"]],
  ["settings", ["Ayarlar", "Settings"]],
];

/** The notch pages to click through: picture, place in the notch's row of dots, name, one line. */
export const PAGES: [string, number, Pair, Pair][] = [
  ["notch-control", 0, ["Denetim Merkezi", "Control Center"], ["Wi-Fi, Bluetooth, ses, parlaklık ve odak modu.", "Wi-Fi, Bluetooth, volume, brightness and focus mode."]],
  ["notch-summary", 2, ["Özet", "Summary"], ["Hava, pil, sıradaki etkinlik ve hızlı not.", "Weather, battery, your next event and a quick note."]],
  ["notch-music", 1, ["Müzik", "Music"], ["Akan şarkı sözleri, istersen altında Türkçesi.", "Lyrics that follow the song, with a Turkish translation if you like."]],
  ["notch-calendar", 4, ["Takvim ve zamanlayıcı", "Calendar and timer"], ["Etkinlikler, zamanlayıcı ve kronometre.", "Events, a timer and a stopwatch."]],
  ["notch-system", 3, ["Sistem", "System"], ["İşlemci, ekran kartı, bellek ve ağ.", "Processor, graphics card, memory and network."]],
  ["notch-translate", 10, ["Çeviri", "Translate"], ["Yazarken çevirir. OpenCode ya da kendi sunucunla çalışır.", "Translates as you type. Works with OpenCode or your own server."]],
];

export const DOCK: [Pair, Pair][] = [
  [["Pencere önizlemesi", "Window previews"], ["Simgenin üstünde bekle, pencereleri gör, oradan kapat.", "Rest on an icon to see its windows and close them there."]],
  [["Klasörler", "Folders"], ["Uygulamaları tek simgede topla.", "Keep several apps under one icon."]],
  [["Uygulama başına ses", "Volume per app"], ["Simgenin üstünde Alt ile tekerleği çevir.", "Hold Alt and turn the wheel over an icon."]],
  [["Hava ve masaüstleri", "Weather and desktops"], ["Tahmini aç, sanal masaüstleri arasında geç.", "Open the forecast and switch virtual desktops."]],
];

/** What to type in quick search and what it answers. */
export const ASK: [Pair, Pair][] = [
  [["10 dk çay", "10 min tea"], ["10 dakika sonra haber verir", "reminds you in 10 minutes"]],
  [["150 euro", "150 eur"], ["güncel kurla liraya çevirir", "converts it to lira at today's rate"]],
  [["12*(3+1)", "12*(3+1)"], ["48", "48"]],
  [["10 km mil", "10 km mi"], ["6,214 mil", "6.214 mi"]],
  [["qr portik", "qr portik"], ["QR kod gösterir", "shows a QR code"]],
];

/** Windows of their own: picture, page, width and height, name, text. */
export const WINDOWS: [string, string, number, number, Pair, Pair][] = [
  ["downloads", "downloads", 900, 600, ["İndirmeler", "Downloads"], ["Dosya, video, oynatma listesi ve torrent. Kuyruk, hız sınırı ve saatli indirme var.", "Files, videos, playlists and torrents, with a queue, speed limits and a start time."]],
  ["calendar", "calendar", 1020, 680, ["Takvim", "Calendar"], ["Google, iCloud ve Outlook takvimlerini okur. Kendi etkinlik ve görevlerini eklersin.", "Reads your Google, iCloud and Outlook calendars. Add events and tasks of your own."]],
  ["toolbox", "devtools", 930, 620, ["Araç kutusu", "Toolbox"], ["JSON, regex, hash, şifre, metin karşılaştırma ve portlar dahil 17 araç.", "17 tools, including JSON, regex, hashes, passwords, text compare and ports."]],
  ["assistant", "assistant", 930, 620, ["Sistem asistanı", "System assistant"], ["Hangi uygulamayı ne kadar kullandığını, belleği ve temizlenecek dosyaları gösterir.", "Shows how long you used each app, what fills the memory and what can be cleaned up."]],
];

export const KEYS: [Pair, Pair][] = [
  [["Alt+Boşluk", "Alt+Space"], ["Hızlı arama", "Quick search"]],
  [["Alt+\"", "Alt+`"], ["Pano geçmişi", "Clipboard history"]],
  [["Alt+Shift+S", "Alt+Shift+S"], ["Ekran görüntüsü", "Screenshot"]],
  [["Alt+Shift+V", "Alt+Shift+V"], ["Ekran kaydı", "Screen recording"]],
  [["Alt+Shift+C", "Alt+Shift+C"], ["Renk seçici", "Colour picker"]],
  [["Alt+Shift+T", "Alt+Shift+T"], ["Ekrandan çeviri", "Translate from screen"]],
  [["Alt+Shift+A", "Alt+Shift+A"], ["Sor", "Ask"]],
  [["Alt+Shift+I", "Alt+Shift+I"], ["İndirmeler", "Downloads"]],
];
