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
    "Pano geçmişi, hızlı arama, ekran görüntüsü, çeviri, indirmeler ve widget'lar tek uygulamada. Ücretsiz ve açık kaynak.",
    "With clipboard history, quick search, screenshots, translation, downloads and widgets built in. Free and open source.",
  ],
  download: ["Windows için indir", "Download for Windows"],
  tour: ["Portik'i yarım dakikada gör", "See Portik in half a minute"],
  heroAlt: ["Açık çentikte çalan şarkı", "The open notch with the playing song"],
  dockAlt: ["Dock: güç, hava durumu, masaüstleri, uygulamalar, saat ve bildirimler", "The dock: power, weather, desktops, apps, clock and notifications"],

  screen: ["Deneyebileceğin Portik ekranı", "A Portik screen to try"],
  tools: ["Kurmadan dene", "Try it before you install"],
  toolsText: [
    "Bunlar Portik'in kendi pencereleri. Burada örnek verilerle çalışır ve hepsi tıklanabilir.",
    "These are Portik's own windows. They work here with sample data, so click anything you like.",
  ],
  again: ["Yeniden aç", "Open again"],
  type: ["Şunları yazmayı dene:", "Try typing:"],

  notch: ["Çentik", "The notch"],
  notchText: [
    "Ekranın üstünde saati ve çalan şarkıyı gösterir. İmleç üstüne gelince açılır, fare tekerleğiyle sayfalar değişir. Hangi sayfaların görüneceğini sen seçersin.",
    "The time and the playing song sit at the top of the screen. Hover to open it and turn the wheel to change pages. You choose which pages it has.",
  ],

  dock: ["Dock", "The dock"],
  dockText: [
    "Görev çubuğunun yerine geçer. Her monitörde ayrı durabilir, pencere gelince gizlenebilir.",
    "Takes the place of the taskbar. It can sit on every monitor and hide when a window covers it.",
  ],

  widgets: ["Masaüstünde 16 widget", "16 widgets on the desktop"],
  widgetsText: [
    "Dock'taki araçlardan ekle, sürükle, köşesinden büyüt. Hava, sistem ve müzik widget'ları büyüdükçe daha çok bilgi gösterir.",
    "Add them from the dock's tools, drag them around and resize from the corner. Weather, system and music show more as they grow.",
  ],

  keys: ["Kısayollar", "Shortcuts"],
  keysText: ["Bir kısayola ya da klavyedeki renkli bir tuşa tıklayınca ilgili araç açılır. Tüm kısayollar Ayarlar'dan değiştirilebilir.", "Click a shortcut or a coloured key and its tool opens. You can change all of them in Settings."],

  questions: ["Kurmadan önce", "Before you install"],
  privacy: ["Verilerim nerede duruyor?", "Where is my data kept?"],
  privacyText: [
    "Ayarların, pano geçmişin, notların ve kullanım kayıtların kendi bilgisayarında saklanır. Hava durumu, şarkı sözü, döviz kuru ve şarkı tanıma gibi özellikler internete bağlanır.",
    "Portik has no account. Settings, clipboard history, notes and usage records stay on your computer. Weather, lyrics, exchange rates and song recognition use the internet; the list says what connects where.",
  ],
  privacyLink: ["Tüm bağlantıların listesi", "See what connects where"],

  install: ["Kurulum", "Installing"],
  version: ["Sürüm", "Version"],
  installText: ["Ücretsiz ve açık kaynak. Hesap açman gerekmez.", "Free, open source, and no account needed."],
  needs: ["Sistem gereksinimleri", "System requirements"],
  warnTitle: ["Windows neden “bilinmeyen yayıncı” uyarısı veriyor?", "What if Windows warns about an unknown publisher?"],
  warn: [
    "Portik'in ücretli bir imza sertifikası olmadığı için Windows ilk açılışta uyarı gösterebilir. Devam etmek için önce Ek bilgi'ye, sonra Yine de çalıştır'a tıkla.",
    "Windows may warn you the first time, because Portik has no paid signing certificate. To go on, click More info, then Run anyway.",
  ],
  checkTitle: ["İndirdiğim dosyayı nasıl doğrularım?", "How do I know the file is genuine?"],
  check: [
    "İndirdiğin dosyanın SHA-256 kodunu yayınlanan kodla karşılaştırabilirsin. İki kod aynıysa dosya değişmemiştir.",
    "You can compare the file you downloaded with its SHA-256 code.",
  ],
  checkLink: ["Kodları aç", "Open the codes"],
  updatesTitle: ["Yeni sürümler nasıl geliyor?", "How do updates arrive?"],
  updates: [
    "Ayarlar › Hakkında bölümünden Otomatik Güncelleme'yi açınca yeni sürümler kendiliğinden kurulur.",
    "Turn on Auto Update in Settings › About and new versions install by themselves.",
  ],
  portable: ["Kurulumsuz sürüm (zip)", "Portable version (zip)"],

  design: ["Kendi Portik'ini tasarla", "Design your own Portik"],
  designText: [
    "Rengi, boyutu ve dock'taki düğmeleri seç. Seçtiklerin bu sayfadaki bütün Portik pencerelerine uygulanır.",
    "Pick the colour, the size and the buttons on the dock. Every Portik window on this page follows.",
  ],
  colour: ["Renk", "Colour"],
  surface: ["Stil", "Style"],
  size: ["Boyut", "Size"],
  gap: ["Dock'un altındaki boşluk", "Space below the dock"],
  buttons: ["Dock'taki düğmeler", "Buttons on the dock"],
  reset: ["Başa döndür", "Start over"],
  partsHead: ["Dock'un düzeni", "Dock layout"],
  partsText: ["Parçaları sürükleyerek yerlerini değiştir, istemediklerini × ile kaldır.", "Drag the parts to move them around, and remove the ones you don't want with ×."],
  partKeys: ["Ok tuşlarıyla taşıyabilir, Delete tuşuyla kaldırabilirsin.", "Move it with the arrow keys, remove it with Delete."],
  partMoved: ["{part} taşındı: {zone}, {n}. sıra.", "{part} moved: {zone}, position {n}."],
  partOut: ["{part} dock'tan kaldırıldı.", "{part} was removed from the dock."],
  alerts: ["Kendiliğinden çıkan uyarılar", "Alerts that come up by themselves"],
  designNote: ["Aynı seçenekler Portik'te Ayarlar › Görünüm ve Ayarlar › Dock bölümlerinde bulunur.", "In Portik these are in Settings › Appearance and Settings › Dock."],
  designLook: ["Portik rengindeyken pencereler Windows'un açık ya da koyu görünümüne uyar. Bu sayfada bunu yukarıdaki güneş ve ay düğmesiyle deneyebilirsin.", "With the Portik colour, windows follow the light or dark look of Windows. On this page, try it with the sun and moon button at the top."],

  compare: ["Görev çubuğu ve Portik", "The taskbar and Portik"],
  compareText: ["Aynı işlerin Windows 11'de ve Portik'te nasıl yapıldığını yan yana gör.", "The same everyday things, side by side: how Windows 11 does them and how Portik does."],
  taskbar: ["Windows 11", "Windows 11"],
  compareNote: ["Portik açıkken görev çubuğu gizlenir. Portik'ten çıkınca geri gelir.", "The taskbar is hidden while the dock is on and comes back when you quit Portik."],

  lost: ["Böyle bir sayfa yok", "There is no such page"],
  lostText: ["Adres yanlış yazılmış ya da sayfa taşınmış olabilir.", "The address may be mistyped, or the page has moved."],
  toHome: ["Ana sayfaya git", "Go to the home page"],

  faq: ["Sıkça sorulan sorular", "Frequently asked questions"],
  faqText: ["Aradığın cevap burada yoksa GitHub'da sorabilirsin.", "If your answer is not here, you can ask on GitHub."],
  faqAsk: ["Soru sor", "Ask a question"],
  menuFaq: ["Merak edilenler ve cevapları", "Common questions, answered"],
  phone: ["Telefonun masanda bir panel olsun", "Your phone as a panel on the desk"],
  phoneText: ["Çentikteki QR kodu telefonunla okut. Telefona uygulama kurman gerekmez, ikisinin aynı ağda olması yeter. Buradaki telefon çalışıyor, düğmelerine basıp deneyebilirsin.", "Scan the QR code in the notch. There is no app to install; both only need to be on the same network. The phone here works, so press its buttons."],
  phoneAlt: ["Telefondaki panel: saat, hava, sıradaki etkinlik ve çalan şarkı", "The panel on the phone: time, weather, next event and the playing song"],
  added: ["Eklenenler", "Added"],
  fixed: ["Düzeltilenler", "Fixed"],
  older: ["Önceki sürümler", "Earlier versions"],
  whole: ["Önceki sürümlere bak", "See earlier versions"],
  releasesHead: ["Sürüm notları", "Release notes"],
  releasesLead: ["Her sürümde neyin eklendiği ve düzeldiği. Bir sürüm seç ya da aradığını yaz.", "What each version added and fixed. Pick a version or type what you are looking for."],
  releasesFind: ["Sürüm notlarında ara", "Search the release notes"],
  releasesHint: ["Örneğin müzik, indirme ya da 1.0.2", "Try music, download or 1.0.2"],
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

/** Portik's windows to try: page, drawing of its button, name, shortcut, text, and the file it came with (see `has` in build.ts). */
export const TOOLS: [string, string, Pair, Pair | null, Pair, string?][] = [
  ["search", "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5", ["Hızlı arama", "Quick search"], ["Alt+Boşluk", "Alt+Space"],
    ["Uygulama ve dosya açar, hesap yapar, birim ve para çevirir, hatırlatıcı kurar.", "Opens apps and files, does sums, converts units and money, and sets reminders."]],
  ["clipboard", "M9 4h6v3H9zM9 5.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5a2 2 0 0 0-2-2h-2M9 12h6M9 16h4", ["Pano geçmişi", "Clipboard history"], ["Alt+\"", "Alt+`"],
    ["Kopyaladığın yazı, resim, renk, bağlantı ve dosyalar 30 gün durur. Resimlerin içindeki yazı da aranır, kayıtlar diskte şifrelidir.", "Text, images, colours, links and files you copy stay for 30 days. The text inside images is searched too, and everything is encrypted on disk."]],
  ["shot", "M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", ["Ekran görüntüsü", "Screenshot"], ["Alt+Shift+S", "Alt+Shift+S"],
    ["Bir alan seç, ok ve numara koy, gizli kalacak yeri bulanıklaştır. Resimdeki yazıyı kopyalar, QR kodu okur, ekranı 5 dakikaya kadar sessiz video olarak kaydeder.", "Select an area, add arrows and numbers, blur what should stay private. It copies the text in a picture, reads QR codes and records the screen as silent video for up to 5 minutes."]],
  ["downloads", "M12 4v11M7 11l5 5 5-5M5 20h14", ["İndirmeler", "Downloads"], ["Alt+Shift+I", "Alt+Shift+I"],
    ["Dosya, video, oynatma listesi ve torrent. Kuyruk, hız sınırı ve saatli indirme var. İndirme motoru ilk açışta tek düğmeyle iner.", "Files, videos, playlists and torrents, with a queue, speed limits and a start time. One button fetches the download engine the first time."]],
  ["calendar", "M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM4 10h16M8 3v4M16 3v4", ["Takvim", "Calendar"], null,
    ["Google, iCloud ve Outlook takvimlerini okur. Kendi etkinlik ve görevlerini eklersin.", "Reads your Google, iCloud and Outlook calendars. Add events and tasks of your own."]],
  ["converter", "M4 9h13l-3-3M20 15H7l3 3", ["Dönüştürücü", "Converter"], null,
    ["Resim, PDF, video, ses ve belgeleri istediğin biçime çevirir. Dosyaların bilgisayarından çıkmaz. Word, Excel ve PowerPoint dosyaları için Microsoft Office ya da LibreOffice gerekir.", "Turns pictures, PDF, video, sound and documents into the format you want. Your files never leave the computer. Word, Excel and PowerPoint files need Microsoft Office or LibreOffice."], "converter.html"],
  ["devtools", "M9 7l-5 5 5 5M15 7l5 5-5 5", ["Araç kutusu", "Toolbox"], null,
    ["JSON, regex, hash, şifre, metin karşılaştırma ve portlar dahil 17 araç.", "17 tools, including JSON, regex, hashes, passwords, text compare and ports."]],
  ["assistant", "M4 20V10M10 20V4M16 20v-7M21 20H3", ["Sistem asistanı", "System assistant"], null,
    ["Hangi uygulamayı ne kadar kullandığını, belleği ve temizlenecek dosyaları gösterir.", "Shows how long you used each app, what fills the memory and what can be cleaned up."]],
  ["settings", "M4 7h9M19 7h1M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM4 17h1M11 17h9M8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", ["Ayarlar", "Settings"], null,
    ["Renk, yerleşim, kısayollar ve hangi parçaların açık olacağı. Burada yaptığın değişiklik yukarıdaki çentikte ve dock'ta da görünür.", "Colours, layout, shortcuts and which parts are on. What you change here also reaches the notch and dock above."]],
];

/** The notch pages to click through: picture, the icon Portik has on that page, name, one line, drawing. */
export const PAGES: [string, string, Pair, Pair, string][] = [
  ["notch-control", "sliders-horizontal", ["Denetim", "Control"], ["Wi-Fi, Bluetooth, ses, parlaklık, gece ışığı ve telefon bağlantısı.", "Wi-Fi, Bluetooth, volume, brightness, night light and your phone."], "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5"],
  ["notch-summary", "house", ["Özet", "Summary"], ["Hava, pil, sıradaki etkinlik ve hızlı not.", "Weather, battery, your next event and a quick note."], "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"],
  ["notch-music", "music", ["Müzik", "Music"], ["Şarkıyla birlikte akan sözler ve Türkçe çevirisi.", "Lyrics that follow the song, with a Turkish translation if you like."], "M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"],
  ["notch-calendar", "calendar-days", ["Takvim", "Calendar"], ["Etkinlikler, zamanlayıcı ve kronometre.", "Events, a timer and a stopwatch."], "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 11h16M8 3v4M16 3v4"],
  ["notch-system", "cpu", ["Sistem", "System"], ["İşlemci, ekran kartı, bellek ve ağ.", "Processor, graphics card, memory and network."], "M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM10 10h4v4h-4zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"],
  ["notch-shelf", "inbox", ["Raf", "Shelf"], ["Dosyayı çentiğe bırak, sonra istediğin programa sürükle. Resimleri burada PDF ya da JPG yapabilirsin.", "Drop a file on the notch, then drag it into any program. Pictures can become PDF or JPG on the way."], "M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2.5h4l1-2.5h5"],
  ["notch-notifications", "bell", ["Bildirimler", "Notifications"], ["Son 20 bildirim tek listede.", "Your last 20 notifications in one list."], "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4"],
  ["notch-apps", "layout-grid", ["Uygulamalar", "Apps"], ["Dock'a sabitlediklerin burada da var.", "The apps you pinned to the dock are here too."], "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z"],
  ["notch-clipboard", "clipboard-list", ["Pano", "Clipboard"], ["Son kopyaladıkların. Tıklayınca yeniden kopyalanır, istersen çevrilir.", "What you copied last. Click to copy it again, or have it translated."], "M9 4h6v3H9zM9 5.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5a2 2 0 0 0-2-2h-2M9 12h6M9 16h4"],
  ["notch-ask", "message-circle", ["Sor", "Ask"], ["Bir şey sor ya da resim ekle, cevabı çentikte oku. Yapay zekayı sen seçersin.", "Ask something, add a picture if you like, and read the answer in the notch. You choose the AI."], "M12 4a8 8 0 0 0-6.9 12L4 20l4-1.1A8 8 0 1 0 12 4z"],
  ["notch-translate", "languages", ["Çeviri", "Translate"], ["Yazarken çevirir. Seçtiğin yapay zeka ya da DeepL ile çalışır.", "Translates as you type, with the AI you chose or DeepL."], "M4 6h9M8.5 4v2M11 6c-1 4-4 7-7 8M6 9c1 2 3 4 5.5 5M12 20l4.5-10L21 20M13.5 17h6"],
];

/** The alerts of the notch to try (demo.js has what each one says): name, button, and the file it came with. */
export const ALERTS: [kind: string, name: Pair, since: string][] = [
  ["meeting", ["Toplantı başlıyor", "Meeting about to start"], "src-tauri/src/reminders.rs"],
  ["code", ["Doğrulama kodu", "Verification code"], "src/loginCode.ts"],
  ["download", ["İndirme bitti", "Download finished"], "src-tauri/src/watchers.rs"],
  ["timer", ["Süre doldu", "Timer finished"], "src-tauri/src/timers.rs"],
  ["privacy", ["Mikrofon ve kamera açıldı", "Microphone and camera in use"], "src/components/PrivacyMarks.tsx"],
  ["offline", ["İnternet koptu", "Internet lost"], "src-tauri/src/watchers.rs"],
  ["agent", ["Yapay zeka izin istiyor", "AI agent asks permission"], "src-tauri/src/agent_api.rs"],
];

/** The drawing of each part of the dock (DockPart in src/dockLayout.ts). */
export const PARTS: Record<string, string> = {
  power: "M12 3v8M7 6a8 8 0 1 0 10 0",
  weather: "M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11.5 3.3 3.3 0 0 0 7 18z",
  desktops: "M8 8h12v12H8zM4 16V4h12",
  start: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5",
  calendar: "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 11h16M8 3v4M16 3v4",
  "tray-icon": "M7 14l5-5 5 5",
  taskview: "M8 6h8v12H8zM4 8v8M20 8v8",
  drives: "M4 13l2.5-8h11L20 13v6H4zM4 13h16M16 16h1",
  recycle: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  apps: "M4 5h16v14H4zM4 9h16",
  folders: "M4 7a2 2 0 0 1 2-2h4l2 3h6a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z",
  tools: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6M14 17h6",
  tray: "M7 14l5-5 5 5",
  status: "M4 10v4h3l5 4V6l-5 4zM16 9a4 4 0 0 1 0 6",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  notifications: "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4",
};
/** Parts with a switch of their own (DockTab.tsx): the setting, and how Portik ships it (defaultLook.ts, Dock.tsx). */
export const SWITCHES: Record<string, [setting: string, usual: boolean]> = {
  search: ["portik-dock-search-enabled", true], calendar: ["portik-dock-calendar-enabled", false], "tray-icon": ["portik-dock-tray-enabled", false],
  taskview: ["portik-dock-taskview-enabled", true], recycle: ["portik-dock-recycle-enabled", false],
};

/** What the dock does: drawing, name, one line. */
export const DOCK: [drawing: string, name: Pair, text: Pair, since?: string][] = [
  ["M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9 20h6", ["Pencere önizlemesi", "Window previews"], ["Simgenin üstünde bekle, pencereleri gör, oradan kapat.", "Rest on an icon to see its windows and close them there."]],
  ["M4 7a2 2 0 0 1 2-2h4l2 3h6a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z", ["Klasörler", "Folders"], ["Uygulamaları tek simgede topla.", "Keep several apps under one icon."]],
  ["M4 10v4h3l5 4V6l-5 4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11", ["Uygulama başına ses", "Volume per app"], ["Simgenin üstünde Alt ile tekerleği çevir.", "Hold Alt and turn the wheel over an icon."]],
  ["M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11.5 3.3 3.3 0 0 0 7 18z", ["Hava ve masaüstleri", "Weather and desktops"], ["Tahmini aç, sanal masaüstleri arasında geç.", "Open the forecast and switch virtual desktops."]],
  ["M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4zM12 4v7M4 11h16", ["Sağ tık menüsü", "Right-click menu"], ["Uygulamanın son dosyalarını ve kendi komutlarını aç.", "Open the app's recent files and its own commands."]],
  ["M4 15h16a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1zM7 11V5M7 5L4.5 7.5M7 5l2.5 2.5M17 5v6M17 11l-2.5-2.5M17 11l2.5-2.5", ["İstediğin düzen", "Your own layout"], ["Parçaların yerini değiştir ya da kaldır, dock'u ekranın altına boydan boya yay.", "Move the parts or take them out, or stretch the dock across the whole bottom."], "src/dockLayout.ts"],
  ["M5 4h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 20h16M4 20h9", ["İlerleme çubuğu", "Progress bar"], ["Kopyalayan ya da indiren uygulamanın altında ne kadar kaldığı görünür.", "An app that is copying or downloading shows how far it is."], "src-tauri/src/taskbar_progress.rs"],
];

/** What to type in quick search and what it answers. */
export const ASK: [Pair, Pair][] = [
  [["10 dk çay", "10 min tea"], ["10 dakika sonra haber verir", "reminds you in 10 minutes"]],
  [["150 euro", "150 eur"], ["güncel kurla liraya çevirir", "converts it to lira at today's rate"]],
  [["12*(3+1)", "12*(3+1)"], ["48", "48"]],
  [["10 km mil", "10 km mi"], ["6,214 mil", "6.214 mi"]],
  [["qr portik", "qr portik"], ["QR kod gösterir", "shows a QR code"]],
  [["ses 30", "volume 30"], ["sesi %30 yapar", "sets the volume to 30%"]],
];

/** Portik's own ready-made themes (THEME_PRESETS in src/theme.ts): name, hue, saturation, brightness, accent. */
export const THEMES: [name: Pair, color: string, saturation: number, brightness: number, accent: string][] = [
  [["Grafit", "Graphite"], "#8e8e93", 0.04, 0.09, "#0a84ff"],
  [["Gece Yarısı", "Midnight"], "#5e8bff", 0.4, 0.1, "#7aa2ff"],
  [["Okyanus", "Ocean"], "#2ec4d6", 0.45, 0.09, "#35d0e0"],
  [["Orman", "Forest"], "#34c77b", 0.28, 0.09, "#4ade80"],
  [["Erik", "Plum"], "#c77dff", 0.3, 0.11, "#c58bff"],
  [["Gül", "Rose"], "#ff5e8a", 0.3, 0.11, "#ff6b95"],
  [["Kor", "Ember"], "#ff7a45", 0.32, 0.1, "#ff8a5c"],
  [["Latte", "Latte"], "#c0742d", 0.18, 0.95, "#b8641c"],
  [["Sis", "Mist"], "#0a84ff", 0.2, 0.95, "#0a6ee0"],
];
/** The other choices of that section: the setting, and its values with their names. */
export const STYLES: [value: string, name: Pair][] = [["material", ["Material You", "Material You"]], ["solid", ["Düz", "Solid"]]];
export const GAPS: [value: string, name: Pair][] = [["8", ["Az", "Small"]], ["16", ["Orta", "Medium"]], ["28", ["Çok", "Large"]]];
export const BUTTONS: [setting: string, on: boolean, name: Pair][] = [
  ["portik-dock-search-enabled", true, ["Arama", "Search"]],
  ["portik-dock-taskview-enabled", true, ["Görev görünümü", "Task view"]],
];

/** The same thing on the Windows 11 taskbar and in Portik. Only what is true of both. */
export const COMPARE: [drawing: string, what: Pair, windows: Pair, portik: Pair][] = [
  ["M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z", ["Çalan şarkı", "The playing song"],
    ["Şarkı ve düğmeleri Hızlı Ayarlar'ı açınca görünür.", "The song and its buttons show once you open Quick Settings."],
    ["Şarkı ekranın üstündeki çentikte durur. Çentiği açınca sözleri de akar.", "The song sits in the notch at the top. Open it and the lyrics follow along."]],
  ["M4 7a2 2 0 0 1 2-2h4l2 3h6a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z", ["Uygulamalar", "Apps"],
    ["Uygulamaları sabitler, sıralar ve pencerelerini önizlersin.", "Pin apps, reorder them and preview their windows."],
    ["Bunların hepsini yaparsın, ayrıca uygulamaları klasörlerde toplarsın.", "All of that, and apps can be grouped in folders."]],
  ["M4 10v4h3l5 4V6l-5 4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11", ["Tek uygulamanın sesi", "Volume of one app"],
    ["Hızlı Ayarlar'dan ses karıştırıcısını açarsın.", "Open the volume mixer from Quick Settings."],
    ["Uygulamanın simgesinde Alt tuşuyla fare tekerleğini çevirirsin.", "Hold Alt and turn the wheel over the app's icon."]],
  ["M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z", ["Sanal masaüstleri", "Virtual desktops"],
    ["Görev görünümünü açar, masaüstünü oradan seçersin.", "Open Task View and pick the desktop there."],
    ["Dock'ta masaüstünün numarasına tıklarsın.", "Click the desktop's number on the dock."]],
  ["M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11.5 3.3 3.3 0 0 0 7 18z", ["Hava durumu", "Weather"],
    ["Derece çubukta durur, tahmin Widget'lar panelinde açılır.", "The temperature is on the bar, the forecast in the Widgets panel."],
    ["Derece dock'ta durur, tahmin hemen üstünde açılır. Yağmur yaklaşınca haber verir.", "The temperature is on the dock and the forecast opens right above it. It tells you when rain is near."]],
  ["M8 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2M9 3h6v4H9z", ["Pano geçmişi", "Clipboard history"],
    ["Son 25 kaydı tutar. Sabitlemediklerin yeniden başlatınca silinir.", "Keeps the last 25 items. A restart clears those you did not pin."],
    ["1000 kayda kadar 30 gün tutar. Resimlerin içindeki yazıyı da arar.", "Keeps up to 1000 items for 30 days, and searches the text inside images too."]],
];

/** What Portik needs. Everything was tried on Windows 11; nothing it uses rules out Windows 10. */
export const NEEDS: [drawing: string, name: Pair, need: Pair, more: Pair][] = [
  ["M4 5h16v11H4zM9 20h6M12 16v4", ["İşletim sistemi", "Operating system"], ["Windows 11", "Windows 11"], ["Windows 10 desteği henüz test edilmedi.", "Windows 10 has not been tested yet."]],
  ["M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4", ["İşlemci", "Processor"], ["64 bit", "64-bit"], ["Intel veya AMD (x64)", "Intel or AMD (x64)"]],
  ["M3 8h18v8H3zM7 16v3M12 16v3M17 16v3M7 11v2M12 11v2M17 11v2", ["Bellek", "Memory"], ["4 GB", "4 GB"], ["Önerilen en az miktar. 4 GB bellekli bir bilgisayarda henüz test edilmedi.", "The least we recommend. Not tested on a computer with 4 GB yet."]],
  ["M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9", ["Ek bileşen", "Component"], ["WebView2", "WebView2"], ["Windows 11 ile birlikte gelir.", "Included with Windows 11."]],
  ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18z", ["İnternet", "Internet"], ["İsteğe bağlı", "Optional"], ["Hava durumu ve şarkı sözleri gibi özellikler için gerekir.", "Needed for features such as weather and lyrics."]],
];

/** What the phone does as a panel on the desk: drawing, name, text, and the file it came with (see `has` in build.ts). */
export const PHONE: [drawing: string, name: Pair, text: Pair, since?: string][] = [
  ["M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", ["Bir bakışta", "At a glance"], ["Saat, hava, sıradaki etkinlik, çalan şarkı ve bilgisayarının yükü görünür.", "The time, the weather, your next event, the playing song and how busy the computer is."]],
  ["M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z", ["Kumanda", "Remote control"], ["Müziği, sesi, parlaklığı ve sunumu yönetir, dock'taki uygulamaları açar.", "Runs the music, the volume, the brightness and your slides, and opens the apps on your dock."]],
  ["M5 4h4v4H5zM15 4h4v4h-4zM5 16h4v4H5zM15 16h4v4h-4zM5 10h4v4H5zM15 10h4v4h-4z", ["Tuş takımı", "Key deck"], ["Kendi tuşlarını kur: uygulama ya da site açar, tuşlara basar, birkaç işi sırayla yapar.", "Set up your own keys: they open an app or a site, press keys and do several things in turn."], "src-tauri/src/phone_deck.rs"],
  ["M4 9h13l-3-3M20 15H7l3 3", ["Dosya aktarma", "Files both ways"], ["Fotoğraf, dosya ve yazıları iki yöne gönderirsin. İnternete bir şey yüklenmez.", "Send photos, files and text in either direction. Nothing goes through the internet."]],
  ["M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", ["Discord ve Slack", "Discord and Slack"], ["Ses kanalındakiler ve okunmamış mesajlar birer sayfa olur.", "Your voice channel and unread messages each get a page."], "src-tauri/src/phone_chat.rs"],
];

/** The questions people ask. The facts are in src/settings/guide.ts. `since` and `until` name the file that changed the answer (see `has` in build.ts). */
export const FAQ: [question: Pair, answer: Pair, since?: string, until?: string][] = [
  [["Windows görev çubuğuma ne oluyor?", "What happens to my Windows taskbar?"],
    ["Dock açıkken görev çubuğu gizlenir. Portik'ten çıkınca ya da dock'u Ayarlar'dan kapatınca görev çubuğu geri gelir.", "The dock takes its place and the taskbar is hidden meanwhile. It comes back when you quit Portik or turn the dock off in Settings."]],
  [["Yalnız çentiği ya da yalnız dock'u kullanabilir miyim?", "Can I use only the notch, or only the dock?"],
    ["Evet. Çentik ve dock Ayarlar'dan ayrı ayrı kapatılabilir. Bir pencere üstlerine gelince ya da imleç kenardan ayrılınca gizlenmeleri de seçilebilir.", "Yes. Each has its own switch in Settings. If you don't want them always in view, they can hide when a window covers them or when the pointer leaves the edge."]],
  [["Oyun oynarken ya da film izlerken araya girer mi?", "Does it get in the way of games and films?"],
    ["Ayarlar › Genel'den Oyun modu'nu aç. Tam ekran bir uygulama öndeyken çentik ve dock gizlenir. Bu ayar başta kapalıdır.", "Turn on Game mode in Settings › General. The notch and dock then hide while a full-screen app is in front. It is off at first."]],
  [["Birden çok monitörle çalışır mı?", "Does it work with several monitors?"],
    ["Evet. Her monitörde ayrı bir dock açabilir ve dock'ta sadece o ekrandaki uygulamaları gösterebilirsin. Çentiğin görüneceği monitörleri de seçebilirsin.", "Yes. Every monitor can have its own dock, listing only that screen's apps if you like. You also choose which monitors show the notch."]],
  [["İnternet olmadan çalışır mı?", "Does it work without the internet?"],
    ["Evet. Dock, pano geçmişi, ekran görüntüsü, zamanlayıcı ve araç kutusunun çoğu internetsiz çalışır. Hava durumu, şarkı sözü, döviz kuru, çeviri ve Sor için bağlantı gerekir.", "Yes. The dock, clipboard history, screenshots, timers and most of the toolbox work offline. Weather, lyrics, exchange rates, translation and Ask need a connection."]],
  [["Bu site benim hakkımda bilgi topluyor mu?", "Does this website collect anything about me?"],
    ["Hayır, sitede çerez ve ziyaret ölçümü yok. Örnek hava durumu bulunduğun şehri göstersin diye tarayıcın internet adresini GeoJS'e sorar, havayı da Open-Meteo'dan alır. Portik bu bilgiyi kaydetmez.", "No, there are no cookies and no visitor statistics. To show the weather of your own city, your browser asks GeoJS where its internet address is and gets the forecast from Open-Meteo. Portik does not keep it."]],
  [["Sor ve çeviri için ek bir şey kurmam gerekir mi?", "Do Ask and translation need anything extra?"],
    ["Bir yapay zeka seçmen gerekir. Ayarlar › Sor ve çeviri bölümü Gemini, ChatGPT ya da Claude gibi bir hizmetin anahtarını nereden alacağını adım adım gösterir. Gemini'ye ücretsiz başlayabilir ya da bilgisayarında çalışan Ollama'yı kullanabilirsin. Çeviri DeepL ile de yapılabilir.", "You choose an AI. Settings › Ask & translate shows step by step where to get a key for a service such as Gemini, ChatGPT or Claude. Gemini is free to start with, and Ollama runs on your own computer. DeepL can do the translating too."]],
  [["Telefonuma uygulama kurmam gerekir mi?", "Do I need an app on my phone?"],
    ["Hayır. Çentikteki QR kodu okutunca panel telefonunun tarayıcısında açılır. Bağlantının sertifikasını kendi bilgisayarın ürettiği için telefon ilk seferde bir kez uyarı gösterir. Gelişmiş'e, iPhone'da Ayrıntıları Göster'e dokunup devam edebilirsin.", "No. Scan the QR code in the notch and the panel opens in the phone's browser. Your own computer makes the certificate for the connection, so the phone warns you once, the first time. Tap Advanced, or Show Details on an iPhone, and go on."], "src-tauri/src/phone_desk.rs"],
  [["Güncelleyince renklerim değişir mi?", "Will an update change my colours?"],
    ["Kendi rengini seçtiysen değişmez. Seçmediysen Portik'in yeni renkleri gelir. İstediğin zaman Ayarlar › Görünüm › Tema Modu bölümünden değiştirebilirsin.", "Not if you picked your own. If you never did, you get Portik's new colours. You can change them at any time in Settings › Appearance › Theme Mode."], "src/look.css"],
  [["Hangi dilleri destekliyor?", "Which languages does it support?"],
    ["Türkçe, İngilizce, Almanca, İspanyolca, Fransızca, Lehçe, Çince ve Arapça. Pano ve indirmeler gibi bazı pencereler yalnız Türkçe ya da İngilizce görünür.", "English, Turkish, German, Spanish, French, Polish, Chinese and Arabic. Some windows, such as the clipboard and downloads, are in English or Turkish only."]],
  [["Ayarlarımı başka bir bilgisayara taşıyabilir miyim?", "Can I move my settings to another computer?"],
    ["Evet. Ayarlar › Hakkında bölümünden ayarlarını ve hazır metinlerini bir dosyaya aktar. Diğer bilgisayarda aynı bölümden bu dosyayı geri yükle.", "Yes. Export your settings and snippets to a file in Settings › About, then import it from the same place on the other computer."], undefined, "src-tauri/src/transfer_file.rs"],
  [["Portik'i başka bir bilgisayara taşıyabilir miyim?", "Can I move Portik to another computer?"],
    ["Evet. Ayarlar › Hakkında › Başka Bilgisayara Taşı bölümünde ayarların, dock'un, simgelerin, widget'ların, notların ve takvimin tek dosyaya kaydedilir. İstersen anahtarların ve hesapların da parolayla kilitlenerek eklenir. Diğer bilgisayarda aynı bölümden bu dosyayı aç.", "Yes. Settings › About › Move to Another Computer puts your settings, dock, icons, widgets, notes and calendar in one file. Keys and accounts can go in too, locked with a password. Open the file from the same place on the other computer."], "src-tauri/src/transfer_file.rs"],
  [["Portik'i nasıl kaldırırım?", "How do I uninstall Portik?"],
    ["Portik'i Ayarlar › Hakkında bölümünden ya da Windows'un uygulama listesinden kaldırabilirsin. Görev çubuğun eski haline döner.", "From Settings › About, or from the list of apps in Windows. Your taskbar goes back to how it was."]],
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

/** The topics of the full list, by their name in the app's guide: drawing, picture, and where on the front page it can be tried. */
export const TOPICS: Record<string, [icon: string, picture?: string, at?: string]> = {
  start: ["M5 21V4M5 5h12l-2.5 4L17 13H5", "notch-summary", "?try=settings#tools"],
  notch: ["M3 5h18M7 5v4a3 3 0 0 0 3 3h4a3 3 0 0 0 3-3V5", "notch-music", "#notch"],
  cards: ["M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20h4", "notch-control", "#alerts"],
  dock: ["M5 14h14a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2zM8 17h.01M12 17h.01M16 17h.01", "dock", "#design"],
  search: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5", "search", "?try=search#tools"],
  clipboard: ["M9 4h6v3H9zM9 5.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5a2 2 0 0 0-2-2h-2M9 12h6M9 16h4", "clipboard", "?try=clipboard#tools"],
  shot: ["M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", "shot", "?try=shot#tools"],
  share: ["M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"],
  downloads: ["M12 4v11M7 11l5 5 5-5M5 20h14", "downloads", "?try=downloads#tools"],
  translate: ["M4 6h9M8.5 4v2M11 6c-1 4-4 7-7 8M6 9c1 2 3 4 5.5 5M12 20l4.5-10L21 20M13.5 17h6", "notch-translate", "?page=notch-translate#notch"],
  ask: ["M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", undefined, "?page=notch-ask#notch"],
  converter: ["M4 9h13l-3-3M20 15H7l3 3", undefined, "?try=converter#tools"],
  toolbox: ["M9 7l-5 5 5 5M15 7l5 5-5 5", "toolbox", "?try=devtools#tools"],
  calendar: ["M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM4 10h16M8 3v4M16 3v4", "calendar", "?try=calendar#tools"],
  assistant: ["M4 20V10M10 20V4M16 20v-7M21 20H3", "assistant", "?try=assistant#tools"],
  widgets: ["M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z", "widget-system", "#widgets"],
  song: ["M9 18V6l10-2v12M6.5 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM16.5 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", "widget-music", "?widget=shazam#widgets"],
  agents: ["M7 8h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM12 8V4M9 13v1M15 13v1", undefined, "?alert=agent#notch"],
  look: ["M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.6-1.5.4-2.8 2-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10zM7.5 12h.01M10 7.5h.01M15 7.5h.01", undefined, "#design"],
  system: ["M12 4a9 9 0 0 0-7.8 13.5h15.6A9 9 0 0 0 12 4zM12 14l4-4", "notch-system", "?try=settings#tools"],
  privacy: ["M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"],
};
