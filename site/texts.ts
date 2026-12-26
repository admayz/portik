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
  tools: ["Kurmadan dene", "Try it before you install"],
  toolsText: [
    "Bunlar Portik'in kendi pencereleri. Burada örnek verilerle çalışıyorlar, hepsine tıklayabilirsin.",
    "These are Portik's own windows. They work here with sample data, so click anything you like.",
  ],
  again: ["Yeniden aç", "Open again"],
  type: ["Şunları yazmayı dene:", "Try typing:"],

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

  widgets: ["Masaüstünde 16 widget", "16 widgets on the desktop"],
  widgetsText: [
    "Dock'taki araçlardan ekle, sürükle, köşesinden büyüt. Hava, sistem ve müzik büyüdükçe daha çok şey gösterir.",
    "Add them from the dock's tools, drag them around and resize from the corner. Weather, system and music show more as they grow.",
  ],

  keys: ["Kısayollar", "Shortcuts"],
  keysText: ["Tıkla, araç yukarıda açılsın. Tuşları Ayarlar'dan değiştirebilirsin.", "Click one and its tool opens above. You can change the keys in Settings."],

  questions: ["Kurmadan önce", "Before you install"],
  privacy: ["Verilerim nerede duruyor?", "Where is my data kept?"],
  privacyText: [
    "Portik hesap istemez. Ayarlar, pano geçmişi, notlar ve kullanım kayıtları kendi bilgisayarında durur. Hava durumu, şarkı sözü, kur ve şarkı tanıma gibi özellikler internete çıkar; hangisinin nereye bağlandığı listede yazar.",
    "Portik has no account. Settings, clipboard history, notes and usage records stay on your computer. Weather, lyrics, exchange rates and song recognition use the internet; the list says what connects where.",
  ],
  privacyLink: ["Neyin nereye bağlandığını gör", "See what connects where"],

  install: ["Kurulum", "Installing"],
  version: ["Sürüm", "Version"],
  installText: ["Ücretsiz, açık kaynak ve hesap istemez.", "Free, open source, and no account needed."],
  warnTitle: ["Windows “bilinmeyen yayıncı” diye uyarırsa?", "What if Windows warns about an unknown publisher?"],
  warn: [
    "Windows ilk açılışta uyarabilir, çünkü Portik'in ücretli bir imza sertifikası yok. Devam etmek için Ek bilgi'ye, sonra Yine de çalıştır'a tıkla.",
    "Windows may warn you the first time, because Portik has no paid signing certificate. To go on, click More info, then Run anyway.",
  ],
  checkTitle: ["Dosyanın doğru olduğunu nasıl anlarım?", "How do I know the file is genuine?"],
  check: [
    "İndirdiğin dosyanın değişmediğini SHA-256 kodlarıyla karşılaştırabilirsin.",
    "You can compare the file you downloaded with its SHA-256 code.",
  ],
  checkLink: ["Kodları aç", "Open the codes"],
  updatesTitle: ["Yeni sürümler nasıl geliyor?", "How do updates arrive?"],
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

/** Portik's windows to try: page, picture, drawing of its button, name, shortcut, text. */
export const TOOLS: [string, string, string, Pair, Pair | null, Pair][] = [
  ["search", "search", "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5", ["Hızlı arama", "Quick search"], ["Alt+Boşluk", "Alt+Space"],
    ["Uygulama açar, hesap yapar, birim ve para çevirir, hatırlatıcı kurar.", "Opens apps, does sums, converts units and money, and sets reminders."]],
  ["clipboard", "clipboard", "M9 4h6v3H9zM9 5.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5a2 2 0 0 0-2-2h-2M9 12h6M9 16h4", ["Pano geçmişi", "Clipboard history"], ["Alt+\"", "Alt+`"],
    ["Kopyaladığın yazı, resim, renk, bağlantı ve dosyalar 30 gün durur. Resimlerin içindeki yazı da aranır, kayıtlar diskte şifrelidir.", "Text, images, colours, links and files you copy stay for 30 days. The text inside images is searched too, and everything is encrypted on disk."]],
  ["shot", "shot", "M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", ["Ekran görüntüsü", "Screenshot"], ["Alt+Shift+S", "Alt+Shift+S"],
    ["Bir alan seç, ok ve numara koy, gizli kalacak yeri bulanıklaştır. Resimdeki yazıyı kopyalar, QR kodu okur, ekranı 5 dakikaya kadar sessiz video olarak kaydeder.", "Select an area, add arrows and numbers, blur what should stay private. It copies the text in a picture, reads QR codes and records the screen as silent video for up to 5 minutes."]],
  ["downloads", "downloads", "M12 4v11M7 11l5 5 5-5M5 20h14", ["İndirmeler", "Downloads"], ["Alt+Shift+I", "Alt+Shift+I"],
    ["Dosya, video, oynatma listesi ve torrent. Kuyruk, hız sınırı ve saatli indirme var.", "Files, videos, playlists and torrents, with a queue, speed limits and a start time."]],
  ["calendar", "calendar", "M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM4 10h16M8 3v4M16 3v4", ["Takvim", "Calendar"], null,
    ["Google, iCloud ve Outlook takvimlerini okur. Kendi etkinlik ve görevlerini eklersin.", "Reads your Google, iCloud and Outlook calendars. Add events and tasks of your own."]],
  ["devtools", "toolbox", "M9 7l-5 5 5 5M15 7l5 5-5 5", ["Araç kutusu", "Toolbox"], null,
    ["JSON, regex, hash, şifre, metin karşılaştırma ve portlar dahil 17 araç.", "17 tools, including JSON, regex, hashes, passwords, text compare and ports."]],
  ["assistant", "assistant", "M4 20V10M10 20V4M16 20v-7M21 20H3", ["Sistem asistanı", "System assistant"], null,
    ["Hangi uygulamayı ne kadar kullandığını, belleği ve temizlenecek dosyaları gösterir.", "Shows how long you used each app, what fills the memory and what can be cleaned up."]],
  ["settings", "", "M4 7h9M19 7h1M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM4 17h1M11 17h9M8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", ["Ayarlar", "Settings"], null,
    ["Renk, yerleşim, kısayollar ve hangi parçaların açık olacağı. Buradaki değişiklik yukarıdaki çentiğe ve dock'a da işler.", "Colours, layout, shortcuts and which parts are on. What you change here also reaches the notch and dock above."]],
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

/** What the dock does: drawing, name, one line. */
export const DOCK: [string, Pair, Pair][] = [
  ["M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9 20h6", ["Pencere önizlemesi", "Window previews"], ["Simgenin üstünde bekle, pencereleri gör, oradan kapat.", "Rest on an icon to see its windows and close them there."]],
  ["M4 7a2 2 0 0 1 2-2h4l2 3h6a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z", ["Klasörler", "Folders"], ["Uygulamaları tek simgede topla.", "Keep several apps under one icon."]],
  ["M4 10v4h3l5 4V6l-5 4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11", ["Uygulama başına ses", "Volume per app"], ["Simgenin üstünde Alt ile tekerleği çevir.", "Hold Alt and turn the wheel over an icon."]],
  ["M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11.5 3.3 3.3 0 0 0 7 18z", ["Hava ve masaüstleri", "Weather and desktops"], ["Tahmini aç, sanal masaüstleri arasında geç.", "Open the forecast and switch virtual desktops."]],
];

/** What to type in quick search and what it answers. */
export const ASK: [Pair, Pair][] = [
  [["10 dk çay", "10 min tea"], ["10 dakika sonra haber verir", "reminds you in 10 minutes"]],
  [["150 euro", "150 eur"], ["güncel kurla liraya çevirir", "converts it to lira at today's rate"]],
  [["12*(3+1)", "12*(3+1)"], ["48", "48"]],
  [["10 km mil", "10 km mi"], ["6,214 mil", "6.214 mi"]],
  [["qr portik", "qr portik"], ["QR kod gösterir", "shows a QR code"]],
];

/** Shortcuts: keys, name, the page that opens and what for. */
export const KEYS: [Pair, Pair, string, string?][] = [
  [["Alt+Boşluk", "Alt+Space"], ["Hızlı arama", "Quick search"], "search"],
  [["Alt+\"", "Alt+`"], ["Pano geçmişi", "Clipboard history"], "clipboard"],
  [["Alt+Shift+S", "Alt+Shift+S"], ["Ekran görüntüsü", "Screenshot"], "shot"],
  [["Alt+Shift+V", "Alt+Shift+V"], ["Ekran kaydı", "Screen recording"], "shot", "record"],
  [["Alt+Shift+C", "Alt+Shift+C"], ["Renk seçici", "Colour picker"], "shot", "color"],
  [["Alt+Shift+T", "Alt+Shift+T"], ["Ekrandan çeviri", "Translate from screen"], "shot", "translate"],
  [["Alt+Shift+A", "Alt+Shift+A"], ["Sor", "Ask"], "ask"],
  [["Alt+Shift+I", "Alt+Shift+I"], ["İndirmeler", "Downloads"], "downloads"],
];

/** Widgets on the small desktop, 786 by 552: kind, left, top, width, height, and the same for a phone (460 by 700). */
export const DESK: [string, number, number, number, number, string][] = [
  ["weather", 0, 0, 320, 200, "0,0,460,200"],
  ["system", 336, 0, 450, 270, "0,214,460,270"],
  ["clock", 90, 216, 230, 120, "0,498,223,120"],
  ["todo", 90, 352, 230, 200, "237,498,223,200"],
  ["music", 336, 286, 380, 236, ""],
];
