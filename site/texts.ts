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
  menuTools: ["Pencereler bu sayfada çalışıyor", "The windows work on this page"],
  menuFeatures: ["Konu konu, aramalı liste", "Every topic, with a search box"],
  menuInstall: ["İndirme ve sık sorulanlar", "Download and common questions"],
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
  keysText: ["Bir kısayola ya da klavyedeki renkli bir tuşa tıkla, araç hemen açılsın. Hepsini Ayarlar'dan değiştirebilirsin.", "Click a shortcut or a coloured key and its tool opens. You can change all of them in Settings."],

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
  whole: ["Bütün değişiklikler ve önceki sürümler", "All changes and earlier versions"],
  releasesHead: ["Sürüm notları", "Release notes"],
  releasesLead: ["Her sürümde neyin eklendiği ve düzeldiği. Bir sürüm seç ya da aradığını yaz.", "What each version added and fixed. Pick a version or type what you are looking for."],
  releasesFind: ["Sürüm notlarında ara", "Search the release notes"],
  releasesHint: ["Örneğin müzik, indirme ya da 1.0.1", "Try music, download or 1.0.1"],
  releasesNone: ["Eşleşen değişiklik yok.", "No change matches."],
  newest: ["Son sürüm", "Newest"],
  onGithub: ["Dosyaları GitHub'da", "Files on GitHub"],
  before: ["Bir önceki", "The one before"],
  tagline: ["Windows için ücretsiz ve açık kaynak çentik ve dock.", "A free and open source notch and dock for Windows."],
  project: ["Proje", "Project"],
  code: ["Kaynak kod", "Source code"],
  releases: ["Bütün sürümler", "All versions"],
  licence: ["GPLv3 lisansı", "GPLv3 licence"],
  report: ["Sorun bildir", "Report a problem"],

  featuresTitle: ["Tüm özellikler", "All features"],
  featuresHead: ["Portik'in tüm özellikleri", "Everything Portik can do"],
  featuresLead: ["Bir konu seç ya da aradığını yaz. Aynı rehber uygulamada Ayarlar › Rehber'de de var.", "Pick a topic or type what you are looking for. The same guide is in the app, under Settings › Guide."],
  topics: ["Konular", "Topics"],
  tryIt: ["Sitede dene", "Try it on the site"],
  next: ["Sıradaki", "Next"],
  find: ["Özellik ara", "Search features"],
  findHint: ["Örneğin torrent, QR ya da monitör", "Try torrent, QR or monitor"],
  found: ["sonuç", "found"],
  none: ["Eşleşen özellik yok.", "No feature matches."],
} satisfies Record<string, Pair>;

/** Portik's windows to try: page, drawing of its button, name, shortcut, text. */
export const TOOLS: [string, string, Pair, Pair | null, Pair][] = [
  ["search", "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5", ["Hızlı arama", "Quick search"], ["Alt+Boşluk", "Alt+Space"],
    ["Uygulama açar, hesap yapar, birim ve para çevirir, hatırlatıcı kurar.", "Opens apps, does sums, converts units and money, and sets reminders."]],
  ["clipboard", "M9 4h6v3H9zM9 5.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5a2 2 0 0 0-2-2h-2M9 12h6M9 16h4", ["Pano geçmişi", "Clipboard history"], ["Alt+\"", "Alt+`"],
    ["Kopyaladığın yazı, resim, renk, bağlantı ve dosyalar 30 gün durur. Resimlerin içindeki yazı da aranır, kayıtlar diskte şifrelidir.", "Text, images, colours, links and files you copy stay for 30 days. The text inside images is searched too, and everything is encrypted on disk."]],
  ["shot", "M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", ["Ekran görüntüsü", "Screenshot"], ["Alt+Shift+S", "Alt+Shift+S"],
    ["Bir alan seç, ok ve numara koy, gizli kalacak yeri bulanıklaştır. Resimdeki yazıyı kopyalar, QR kodu okur, ekranı 5 dakikaya kadar sessiz video olarak kaydeder.", "Select an area, add arrows and numbers, blur what should stay private. It copies the text in a picture, reads QR codes and records the screen as silent video for up to 5 minutes."]],
  ["downloads", "M12 4v11M7 11l5 5 5-5M5 20h14", ["İndirmeler", "Downloads"], ["Alt+Shift+I", "Alt+Shift+I"],
    ["Dosya, video, oynatma listesi ve torrent. Kuyruk, hız sınırı ve saatli indirme var.", "Files, videos, playlists and torrents, with a queue, speed limits and a start time."]],
  ["calendar", "M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM4 10h16M8 3v4M16 3v4", ["Takvim", "Calendar"], null,
    ["Google, iCloud ve Outlook takvimlerini okur. Kendi etkinlik ve görevlerini eklersin.", "Reads your Google, iCloud and Outlook calendars. Add events and tasks of your own."]],
  ["devtools", "M9 7l-5 5 5 5M15 7l5 5-5 5", ["Araç kutusu", "Toolbox"], null,
    ["JSON, regex, hash, şifre, metin karşılaştırma ve portlar dahil 17 araç.", "17 tools, including JSON, regex, hashes, passwords, text compare and ports."]],
  ["assistant", "M4 20V10M10 20V4M16 20v-7M21 20H3", ["Sistem asistanı", "System assistant"], null,
    ["Hangi uygulamayı ne kadar kullandığını, belleği ve temizlenecek dosyaları gösterir.", "Shows how long you used each app, what fills the memory and what can be cleaned up."]],
  ["settings", "M4 7h9M19 7h1M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM4 17h1M11 17h9M8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", ["Ayarlar", "Settings"], null,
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

/** Shortcuts: keys, name, drawing, the page that opens and what for. */
export const KEYS: [Pair, Pair, string, string, string?][] = [
  [["Alt+Boşluk", "Alt+Space"], ["Hızlı arama", "Quick search"], "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5", "search"],
  [["Alt+\"", "Alt+`"], ["Pano geçmişi", "Clipboard history"], "M9 4h6v3H9zM9 5.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5a2 2 0 0 0-2-2h-2M9 12h6M9 16h4", "clipboard"],
  [["Alt+Shift+S", "Alt+Shift+S"], ["Ekran görüntüsü", "Screenshot"], "M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", "shot"],
  [["Alt+Shift+V", "Alt+Shift+V"], ["Ekran kaydı", "Screen recording"], "M5 7h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM15 11l6-3v8l-6-3", "shot", "record"],
  [["Alt+Shift+C", "Alt+Shift+C"], ["Renk seçici", "Colour picker"], "M12 3.5s6 6.2 6 10.3a6 6 0 0 1-12 0c0-4.1 6-10.3 6-10.3z", "shot", "color"],
  [["Alt+Shift+T", "Alt+Shift+T"], ["Ekrandan çeviri", "Screen translation"], "M4 6h9M8.5 4v2M11 6c-1 4-4 7-7 8M6 9c1 2 3 4 5.5 5M12 20l4.5-10L21 20M13.5 17h6", "shot", "translate"],
  [["Alt+Shift+A", "Alt+Shift+A"], ["Sor", "Ask"], "M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "ask"],
  [["Alt+Shift+I", "Alt+Shift+I"], ["İndirmeler", "Downloads"], "M12 4v11M7 11l5 5 5-5M5 20h14", "downloads"],
];

/** The keyboard under them, row by row: keys apart by a space, "name:width" for those that are not one wide. */
export const KEYBOARD: Pair[] = [
  ["\" 1 2 3 4 5 6 7 8 9 0 * - ⌫:2", "` 1 2 3 4 5 6 7 8 9 0 - = ⌫:2"],
  ["Tab:1.5 Q W E R T Y U I O P Ğ Ü ,:1.5", "Tab:1.5 Q W E R T Y U I O P [ ] \\:1.5"],
  ["Caps:1.75 A S D F G H J K L Ş İ Enter:2.25", "Caps:1.75 A S D F G H J K L ; ' Enter:2.25"],
  ["Shift:2.25 Z X C V B N M Ö Ç . Shift:2.75", "Shift:2.25 Z X C V B N M , . / Shift:2.75"],
  ["Ctrl:1.25 Win:1.25 Alt:1.25 Boşluk:6.25 AltGr:1.25 Win:1.25 Menü:1.25 Ctrl:1.25", "Ctrl:1.25 Win:1.25 Alt:1.25 Space:6.25 Alt:1.25 Win:1.25 Menu:1.25 Ctrl:1.25"],
];

/** Widgets on the small desktop, 786 by 552: kind, left, top, width, height, and the same for a phone (460 by 700). */
export const DESK: [string, number, number, number, number, string][] = [
  ["weather", 0, 0, 320, 200, "0,0,460,200"],
  ["system", 336, 0, 450, 270, "0,214,460,270"],
  ["clock", 90, 216, 230, 120, "0,498,223,120"],
  ["todo", 90, 352, 230, 200, "237,498,223,200"],
  ["music", 336, 286, 380, 236, ""],
];

/** The topics of the full list, by their name in the app's guide: drawing, picture, and the window to try on the front page. */
export const TOPICS: Record<string, [icon: string, picture?: string, tool?: string]> = {
  start: ["M5 21V4M5 5h12l-2.5 4L17 13H5", "notch-summary", "settings"],
  notch: ["M3 5h18M7 5v4a3 3 0 0 0 3 3h4a3 3 0 0 0 3-3V5", "notch-music"],
  cards: ["M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20h4", "notch-control"],
  dock: ["M5 14h14a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2zM8 17h.01M12 17h.01M16 17h.01", "dock"],
  search: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5", "search", "search"],
  clipboard: ["M9 4h6v3H9zM9 5.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5a2 2 0 0 0-2-2h-2M9 12h6M9 16h4", "clipboard", "clipboard"],
  shot: ["M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", "shot", "shot"],
  share: ["M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"],
  downloads: ["M12 4v11M7 11l5 5 5-5M5 20h14", "downloads", "downloads"],
  translate: ["M4 6h9M8.5 4v2M11 6c-1 4-4 7-7 8M6 9c1 2 3 4 5.5 5M12 20l4.5-10L21 20M13.5 17h6", "notch-translate"],
  ask: ["M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"],
  toolbox: ["M9 7l-5 5 5 5M15 7l5 5-5 5", "toolbox", "devtools"],
  calendar: ["M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM4 10h16M8 3v4M16 3v4", "calendar", "calendar"],
  assistant: ["M4 20V10M10 20V4M16 20v-7M21 20H3", "assistant", "assistant"],
  widgets: ["M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z", "widget-system"],
  song: ["M9 18V6l10-2v12M6.5 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM16.5 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", "widget-music"],
  agents: ["M7 8h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM12 8V4M9 13v1M15 13v1"],
  look: ["M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.6-1.5.4-2.8 2-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10zM7.5 12h.01M10 7.5h.01M15 7.5h.01"],
  system: ["M12 4a9 9 0 0 0-7.8 13.5h15.6A9 9 0 0 0 12 4zM12 14l4-4", "notch-system", "settings"],
  privacy: ["M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"],
};
