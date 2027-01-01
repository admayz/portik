/**
 * The screens added to Portik are written in Turkish. In any other language this swaps what reaches the screen,
 * whether it came from React or from a Rust message. `{}` stands for a part that changes.
 * The pairs below are the English; locales/screens/*.json hold the other languages, by the same Turkish line.
 * ponytail: matches whole text nodes; a new Turkish string needs a line here and in each of those files.
 */
import { onLanguageChange, screenWords, uiLanguage } from "./i18n";

const PAIRS = `
Emoji ve semboller ~ Emoji and symbols
Bul, tıkla, yazılsın ~ Find, click, typed for you
Ara (gülen, kalp, ok, euro…) ~ Search (smile, heart, arrow, euro…)
Arama sonuçları ~ Search results
Son kullanılanlar ~ Recently used
Yüzler ~ Smileys
İnsanlar ~ People
Hayvanlar ve doğa ~ Animals and nature
Yiyecek ve içecek ~ Food and drink
Yolculuk ve yerler ~ Travel and places
Etkinlikler ~ Activities
Nesneler ~ Objects
İşaretler ~ Signs
Bayraklar ~ Flags
Semboller ~ Symbols
Eşleşen yok. ~ Nothing matches.
Seçtiklerin burada görünür. ~ What you pick shows up here.
Enter yazar · Ctrl+Enter kopyalar ~ Enter types · Ctrl+Enter copies
Ten rengi ~ Skin tone
Portik'in yapabildiği her şey, ayrıntısıyla ~ Everything Portik can do, in detail
İndirme, ekran, çeviri ve diğer araçlar ~ Downloads, screen, translation and other tools
Başlangıç, dil, saat ve bellek ~ Startup, language, clock and memory
Tema, renk, saydamlık ve ölçek ~ Theme, colour, opacity and scale
Sayfalar, müzik, takvim ve uyarılar ~ Pages, music, calendar and alerts
Görünüm, davranış ve düğmeler ~ Look, behaviour and buttons
Ses ve parlaklık göstergeleri ~ Volume and brightness indicators
Sürüm, yedek ve sıfırlama ~ Version, backup and reset
Günlükler ve sorun giderme ~ Logs and troubleshooting
Parçalar ~ Parts
Diğer ~ Other
Araç ara ~ Search tools
Dönüştür ~ Convert
İncele ~ Inspect
Üret ~ Generate
Sistem ~ System
JSON, portlar, pencere düzeni ~ JSON, ports, window layouts
Unix zamanı ile tarih arasında ~ Between Unix time and dates
Metni kodla ya da çöz ~ Encode or decode text
Adreslerde güvenli yazım ~ Safe spelling for addresses
HEX, RGB ve HSL ~ HEX, RGB and HSL
Büyük, küçük, camel, snake ~ Upper, lower, camel, snake
Biçimlendir ve sırala ~ Format and sort
Belirtecin içini gör ~ See inside the token
İki metin ya da JSON arasındaki fark ~ Differences between two texts or JSON
Eşleşmeleri yazarken gör ~ See matches as you type
Zamanlama ifadesini oku ~ Read a schedule expression
MD5 ve SHA özetleri ~ MD5 and SHA digests
Rastgele, güçlü parolalar ~ Random, strong passwords
Benzersiz kimlikler ~ Unique identifiers
Yer tutucu metin ~ Placeholder text
Hangi program hangi portu dinliyor ~ Which program listens on which port
Dosyayı kim kullanıyor ~ Who is using a file
Pencere yerlerini kaydet ve geri getir ~ Save window positions and bring them back
Araç kutusu ~ Toolbox
JSON, portlar, pencere düzeni… ~ JSON, ports, window layouts…
Uyanık tut ~ Keep awake
Bilgisayar uykuya geçmesin ~ Don't let the computer sleep
Metin karşılaştır ~ Compare text
Karşılaştır ~ Compare
Renk ~ Color
Harf biçimi ~ Letter case
Portlar ~ Ports
Dosya kilidi ~ File lock
Pencere düzeni ~ Window layouts
Çalışma modları ~ Work modes
Çalışma modu ~ Work mode
Çalışma modu · Enter: başlat ~ Work mode · Enter: start
Programlar, pencereler, ses ve odak tek basışta ~ Programs, windows, sound and focus in one press
Program, düzen, ses ve odak ~ Programs, layout, sound and focus
Bir mod hiçbir programı kapatmaz; yalnız seçtiklerini açar ve ayarlar. ~ A mode never closes a program; it only opens and sets what you chose.
Modlar ~ Modes
Modlar kaydedilemedi ~ Could not save the modes
Mod bulunamadı ~ Mode not found
Yeni mod ~ New mode
Başlat ~ Start
Düzenle ~ Edit
Modun adı ~ Mode name
İş · Oyun ~ Work · Game
Simge ~ Icon
İş ~ Work
Oyun ~ Game
Ders ~ Study
Toplantı ~ Meeting
Ev ~ Home
Programlar ~ Programs
Program eklenmedi ~ No programs added
Program ekle ~ Add a program
Açık programları ekle ~ Add the open programs
Değiştirme ~ Leave as is
Sesi ayarla ~ Set the volume
bağlı değil ~ not connected
Odağı aç ~ Turn on
Odağı kapat ~ Turn off
Kısayol ~ Shortcut
Bu kısayolu başka bir program kullanıyor ~ Another program uses this shortcut
Henüz bir şey seçilmedi ~ Nothing chosen yet
1 program açar ~ opens 1 program
{} program açar ~ opens {} programs
düzen: {} ~ layout: {}
ses %{} ~ volume %{}
çıkış: {} ~ output: {}
odak açık ~ focus on
odak kapalı ~ focus off
İlk metin ~ First text
İkinci metin ~ Second text
Fark yok ~ No differences
En fazla 3000 satır karşılaştırılır ~ At most 3000 lines can be compared
Desen ~ Pattern
Bayraklar ~ Flags
Metin ~ Text
Eşleşmeler ~ Matches
Eşleşme yok ~ No matches
Desen çok uzun sürdü ~ The pattern took too long
Kodlanmış hali ~ Encoded
Çözülmüş hali ~ Decoded
Renk (hex, rgb ya da hsl) ~ Color (hex, rgb or hsl)
Renk okunamadı ~ Could not read the color
BÜYÜK ~ UPPER
küçük ~ lower
Baş Harfler ~ Title Case
Port ya da program ara ~ Search port or program
Yenile ~ Refresh
Yalnızca bu bilgisayar ~ This computer only
Ağa açık ~ Open to the network
Kapat ~ Close
Emin misin? ~ Sure?
Dinleyen program yok ~ Nothing is listening
Bu program kapatılamaz ~ This program can't be closed
Kapatmaya izin yok (yönetici olarak çalışıyor olabilir) ~ Not allowed to close it (it may run as administrator)
Dosya ya da klasör yolu ~ File or folder path
Dosya seç ~ Choose file
Klasör seç ~ Choose folder
Kim kullanıyor? ~ Who is using it?
Kullanan program bulunamadı ~ No program is using it
Dosya ya da klasör bulunamadı ~ File or folder not found
Windows bu dosyayı sorgulayamadı ~ Windows could not query this file
Sürükleyip bu pencereye de bırakabilirsin. Klasörlerde ilk 1000 dosyaya bakılır. ~ You can also drop it on this window. For folders the first 1000 files are checked.
Düzen adı ~ Layout name
Şu anki pencereleri kaydet ~ Save the current windows
Uygula ~ Apply
Sil ~ Delete
Henüz kayıtlı düzen yok ~ No saved layouts yet
Açık programları kayıtlı yerlerine taşır; kapalı olanları açmaz. ~ Moves open programs to their saved places; closed ones are not started.
{} pencere ~ {} windows
{} pencere, {} ekran ~ {} windows, {}-screen setup
Kendiliğinden ~ Automatic
Kendiliğinden: kaydederken takılı olan ekranlar yeniden takılınca ve Portik açılınca pencereler yerine döner. ~ Automatic: the windows go back to their places when the screens it was saved with are connected again and when Portik starts.
{} / {} pencere yerleştirildi ~ {} / {} windows placed
Kayıtlı düzenler okunamadı ~ Could not read the saved layouts
Düzene 1-40 harflik bir ad ver ~ Give the layout a name of 1-40 characters
Düzen bulunamadı ~ Layout not found
Geliştirici araçları ~ Developer tools
JSON, Base64, hash, UUID… ~ JSON, Base64, hash, UUID…
Zaman damgası ~ Timestamp
Şifre ~ Password
Zaman damgası ya da tarih ~ Timestamp or date
Şimdi ~ Now
Tarih okunamadı ~ Could not read the date
Yerel saat ~ Local time
Saniye ~ Seconds
Milisaniye ~ Milliseconds
Cron ifadesi (5 ya da 6 bölüm) ~ Cron expression (5 or 6 fields)
Tarih sayısı ~ Number of dates
Açıklama ~ Description
Sonraki zamanlar ~ Next times
Kodla ~ Encode
Çöz ~ Decode
Girdi ~ Input
Çıktı ~ Output
Geçerli bir Base64 metni değil ~ Not valid Base64
Belirteç ~ Token
Geçerli bir JWT değil ~ Not a valid JWT
Süresi dolmuş ~ Expired
Geçerlilik sonu ~ Valid until
İmza doğrulanmaz, yalnızca içerik çözülür. ~ The signature is not checked, only the contents are decoded.
Başlık ~ Header
Yük ~ Payload
Girinti ~ Indent
2 boşluk ~ 2 spaces
4 boşluk ~ 4 spaces
Sekme ~ Tab
Tek satır ~ One line
Anahtarları sırala ~ Sort keys
Çok büyük sayılar yuvarlandı; çıktıyı kopyalamadan önce kontrol et. ~ Very large numbers were rounded; check the output before copying.
Büyük harf ~ Uppercase
Küçük harf ~ Lowercase
Rakam ~ Digits
Özel karakter ~ Symbols
Uzunluk ~ Length
Adet ~ Count
Hariç tutulacak karakterler ~ Characters to leave out
Yeniden oluştur ~ Generate again
Parolalar ~ Passwords
Kopyalanan parola pano geçmişine yazılmaz. ~ A copied password is not written to clipboard history.
Tireli ~ Dashes
Tür ~ Type
Kelime ~ Words
Cümle ~ Sentences
Paragraf ~ Paragraphs
'Lorem ipsum…' ile başla ~ Start with 'Lorem ipsum…'
Yanıt okunamadı ~ Could not read the response
Kullanıcı klasörü bulunamadı ~ User folder not found
Claude Code girişi bulunamadı (Claude Code ile bir kez giriş yap) ~ Claude Code sign-in not found (sign in once with Claude Code)
Giriş dosyası okunamadı ~ Could not read the sign-in file
Claude Code girişi bulunamadı ~ Claude Code sign-in not found
Oturum süresi dolmuş: Claude Code'u bir kez aç, kendiliğinden yenilenir ~ Session expired: open Claude Code once and it renews itself
Oturum geçersiz: Claude Code'u bir kez aç ~ Session invalid: open Claude Code once
Çok sık istendi, biraz sonra tekrar denenecek ~ Asked too often, will retry shortly
Anthropic yanıtı: {} ~ Anthropic replied: {}
Anthropic'e ulaşılamadı ~ Could not reach Anthropic
Geçici dosyalar ~ Temporary files
Temp klasöründeki 2 günden eski dosyalar. ~ Files in the Temp folder older than 2 days.
Visual Studio yükleyici artıkları ~ Visual Studio installer leftovers
Kurulum ve güncellemenin Temp'te bıraktığı paketler. ~ Packages that setup and updates left in Temp.
Çökme dökümleri ~ Crash dumps
Uygulama çökmelerinin kayıt dosyaları (.dmp). ~ Records of app crashes (.dmp).
Tarayıcı önbellekleri ~ Browser caches
Chrome, Edge ve Brave'in önbelleği. Açıkken bir kısmı silinemez; siteler ilk açılışta biraz yavaş yüklenir. ~ Cache of Chrome, Edge and Brave. Some of it can't be removed while they run; sites load a bit slower the first time.
Paket önbellekleri ~ Package caches
Bun ve npm'in indirdiği paketlerin kopyaları; gerektiğinde yeniden iner. ~ Copies of packages Bun and npm downloaded; fetched again when needed.
Rust derleme artıkları (target/debug) ~ Rust build leftovers (target/debug)
Projelerindeki 'cargo check' ara dosyaları. Release derlemeleri kalır. ~ 'cargo check' files in your projects. Release builds are kept.
Tarayıcı ~ Browser
Ev ağı bağlantısı bulunamadı ~ No home network connection found
Ağ kapısı açılamadı: {} ~ Could not open the network port: {}
İndirme yöneticisi kurulu değil, İndirmeler penceresinden kurabilirsin ~ The download manager is not installed, you can install it from the Downloads window
İndirilenler klasörü bulunamadı ~ Downloads folder not found
İndirme motoru açılmadı ~ Download engine did not start
İndirmeler bitti ~ Downloads finished
Bilgisayar 60 saniye içinde kapanacak ~ The computer shuts down in 60 seconds
Bilgisayar 60 saniye içinde uykuya geçecek ~ The computer sleeps in 60 seconds
Zamanlayıcı ~ Timer
Kuyruk durduruldu ~ Queue stopped
Geçersiz dosya adı ~ Invalid file name
Video bitti ~ Video finished
İndirmeler ~ Downloads
Video indirilemedi ~ Video download failed
Yardımcı araç kurulamadı ~ Could not install the helper tool
Video aracı (yt-dlp) indirilemedi: {} ~ Could not download the video tool (yt-dlp): {}
Klasörler bulunamadı ~ Folders not found
Geçici klasör açılamadı ~ Could not create a temporary folder
Diskte yer yok ~ Disk is full
Video duraklatıldı ~ Video paused
Bilinmeyen hata ~ Unknown error
Dosya İndirilenler klasörüne taşınamadı ~ Could not move the file to Downloads
Video bilgisi alınamadı ~ Could not get video details
Oynatma listesi adresi gerekli ~ A playlist address is needed
Listede video bulunamadı ~ No videos in the list
Bu bir indirme bağlantısı değil ~ This is not a download link
AYNI: bu adres listede zaten var ~ SAME: this address is already in the list
AYNI: bu adda bir dosya zaten inmiş ~ SAME: a file with this name was already downloaded
Torrent dosyası okunamadı ~ Could not read the torrent file
Bu geçerli bir .torrent dosyası değil ~ This is not a valid .torrent file
Proxy adresi host:port biçiminde olmalı (HTTP, şifresiz) ~ Proxy must be host:port (HTTP, no password)
Video ~ Video
Müzik ~ Music
arşiv ~ archive
Arşivler ~ Archives
İndirme başlangıç saatini bekliyor ~ Waiting for its start time
Bağlantı kopyalandı ~ Link copied
İndirmeler penceresinde bekliyor (Alt+Shift+I) ~ Waiting in the Downloads window (Alt+Shift+I)
Arşiv açıldı ~ Archive unpacked
Arşiv açılamadı ~ Could not unpack the archive
Şifreli ya da eksik parçalı olabilir ~ It may be encrypted or missing a part
Dosya bulunamadı ~ File not found
Kod hesaplanamadı ~ Could not compute the hash
İndirme duraklatıldı: {} MB gerekiyor, {} MB boş ~ Download paused: {} MB needed, {} MB free
Torrent parça sırasıyla inmediği için önizlenemiyor ~ Torrents don't arrive in order, so there is no preview
Önizleme yalnızca video dosyalarında ~ Preview works for video files only
Henüz oynatılacak bir şey yok ~ Nothing to play yet
Önizleme yalnızca C: diskindeki indirmelerde ~ Preview works only for downloads on drive C:
Saat SS:DD biçiminde olmalı ~ Time must be HH:MM
VirusTotal API anahtarı 64 karakter olur ~ A VirusTotal API key has 64 characters
VirusTotal'da sonuç yok ~ No result on VirusTotal
DİKKAT: {} ~ WARNING: {}
Geçersiz kod ~ Invalid hash
VirusTotal anahtarı girilmemiş ~ No VirusTotal key entered
VirusTotal bu dosyayı hiç görmemiş ~ VirusTotal has never seen this file
VirusTotal anahtarı kabul etmedi ~ VirusTotal rejected the key
VirusTotal sorgu sınırı doldu, biraz sonra dene ~ VirusTotal limit reached, try again later
VirusTotal yanıtı: {} ~ VirusTotal replied: {}
Bu bir magnet bağlantısı değil ~ This is not a magnet link
Torrent'in dosyaları bulunamadı ~ Could not find the torrent's files
gallery-dl kurulamadı ~ Could not install gallery-dl
Galeri için sayfa adresi gerekli ~ A page address is needed for a gallery
gallery-dl kurulu değil ~ gallery-dl is not installed
video ~ video
ses ~ audio
resim ~ image
Sayfa açılamadı: {} ~ Could not open the page: {}
Sayfa açılamadı ({}) ~ Could not open the page ({})
dış bağlantı ~ external link
bağlantı ~ connection
Bu sayfada indirilebilecek dosya bulunamadı ~ No downloadable files on this page
Metinde bağlantı bulunamadı ~ No links in the text
Bağlantı kapalı ~ Link is closed
Kod alınamadı ~ Could not get a code
güç freni ~ power brake
donanım ısı kısması ~ hardware thermal throttling
ısı kısması ~ thermal throttling
donanım yavaşlatması ~ hardware slowdown
Ekran kartı kısıldı: {} ~ Graphics card throttled: {}
GPU {} · yük %{} · FPS {} ~ GPU {} · load {}% · FPS {}
FPS {} ({} sn sürdü) ~ FPS {} (lasted {} s)
En çok büyüyen: {} ~ Grew the most: {}
RAM şimdi %{} ~ RAM now {}%
RAM bir dakikada {} GB arttı ~ RAM grew by {} GB in a minute
En çok kullananlar: {}. Bellek dolunca Windows diske yazmaya başlar ve her şey yavaşlar. ~ Top users: {}. When memory fills up, Windows writes to disk and everything slows down.
İşlemci 20 saniyedir %{} üstünde ~ CPU above {}% for 20 seconds
En yoğun: {}. ~ Busiest: {}.
İşlemci ısındığı için yavaşlıyor olabilir ~ The CPU may be slowing down from heat
Hız {} GHz (temel {} GHz), sıcaklık {}°C, yük %{}. Fan temizliği ya da daha serin bir yer yardımcı olur. ~ Speed {} GHz (base {} GHz), temperature {}°C, load {}%. Cleaning the fan or a cooler spot helps.
C: sürücüsünde {} GB kaldı ~ {} GB left on drive C:
Temizlik sekmesinden güvenle silinebilecekleri görebilirsin. ~ The Cleanup tab shows what can safely be removed.
· Ekran kartı kısıtı: {} ~ · Graphics card limit: {}
{}. En yoğun: {}. Portik ve WebView: %{} CPU. ~ {}. Busiest: {}. Portik and WebView: {}% CPU.
Monitör ~ Monitor
Ekran {} ~ Display {}
{} · Dizüstü ekranı ~ {} · Laptop screen
QR kod ~ QR code
QR kopyalandı ~ QR copied
Yazı panoya kopyalandı ~ Text copied to the clipboard
Telefon ~ Phone
QR okunamadı ~ Could not read the QR code
Seçilen alanda QR kod bulunamadı ~ No QR code in the selected area
QR yapılamadı ~ Could not make a QR code
Yazı QR koda sığmayacak kadar uzun ~ The text is too long for a QR code
Caps Lock açık ~ Caps Lock on
Caps Lock kapalı ~ Caps Lock off
Paylaşım ~ Share
Sunucu {} döndürdü ~ The server returned {}
Paylaşım kurulu değil ~ Sharing is not set up
Ayarlar › Sor ve çeviri bölümünden kur ~ Set it up in Settings › Ask & translate
Yükleniyor… ~ Uploading…
Bağlantı gelmedi ~ No link came back
Yüklendi, panoya yazılamadı ~ Uploaded, but could not copy to the clipboard
Yüklenemedi ~ Upload failed
Görüntü yok ~ No image
Seçilen alanda yazı bulunamadı ~ No text in the selected area
Cloudflare sunucun kurulu değil. Ayarlar › Sor ve çeviri ~ Your Cloudflare server is not set up. Settings › Ask & translate
Çevrilecek yazı boş ya da 4000 harften uzun ~ Text is empty or longer than 4000 characters
Çeviri gelmedi ~ No translation came back
Paylaşılamadı ~ Could not share
{}: klasör, boş ya da 100 MB'tan büyük ~ {}: a folder, empty, or over 100 MB
Paylaşım kurulu değil. Ayarlar › Sor ve çeviri ~ Sharing is not set up. Settings › Ask & translate
Bu paylaşım sunucuna ait değil ~ This share is not on your server
Paylaşım silindi ~ Share deleted
Shazam'a ulaşılamadı ~ Could not reach Shazam
Shazam yanıt vermedi ({}) ~ Shazam did not answer ({})
Shazam yanıtı okunamadı ~ Could not read Shazam's answer
Ses yakalanamadı ~ Could not capture sound
Bilgisayardan ses gelmiyor ~ The computer is not playing anything
Ekran görüntüsü ~ Screenshot
Renk kopyalandı ~ Colour copied
Yazı okunamadı ~ Could not read the text
Panoya kopyalanamadı ~ Could not copy to the clipboard
Süre doldu ~ Time is up
Çeviri ~ Translation
Seçili yazı yok ~ No text selected
Önce yazıyı seç, sonra Alt+Shift+D ~ Select text first, then press Alt+Shift+D
Portik elle güncellenir ~ Portik is updated by hand
{} yayında ~ {} is live
Canlı yayın başladı ~ A live stream started
Mikrofon kullanılıyor ~ Microphone in use
Kamera kullanılıyor ~ Camera in use
Konum kullanılıyor ~ Location in use
Mikrofon kapalı ~ Microphone off
Mikrofon açık ~ Microphone on
Gizlilik ~ Privacy
Kamera: {} ~ Camera: {}
Mikrofon: {} ~ Microphone: {}
Konum: {} ~ Location: {}
Mikrofon bulunamadı ~ No microphone found
Mikrofonu kapat ~ Mute microphone
Üstte tut ~ Keep on top
Öndeki pencere hep üstte ~ The window in front stays above
Pencere üstte tutuluyor ~ Window kept on top
Artık üstte değil ~ No longer on top
Bu pencere üstte tutulamıyor ~ This window cannot be kept on top
Her programda, tek tuşla ~ In every program, with one key
{} ve {} dosya daha ~ {} and {} more files
İndirme ~ Download
İndirme bitti ~ Download finished
İşlemci yükü yüksek ~ High CPU load
Bellek dolmak üzere ~ Memory almost full
RAM kullanımı %{} ~ RAM usage {}%
GPU çok ısındı ~ GPU is very hot
Ağ ~ Network
İnternet bağlantısı koptu ~ Internet connection lost
Bağlantı geri gelince haber vereceğim ~ I'll tell you when it is back
İnternet geri geldi ~ Internet is back
Aç ~ Open
Klasörde göster ~ Show in folder
DİSK ~ DISK
Portik arka planda CPU, GPU, RAM, disk, ağ, sıcaklık ve saat hızını izler (grafikler son 6 saat; olaylar diske kaydedilir). Dikkat çeken bir şey olunca nedenini buraya yazar. ~ Portik watches CPU, GPU, RAM, disk, network, temperature and clock speed in the background (graphs cover 6 hours; events are saved to disk). When something stands out, the reason appears here.
Henüz dikkat çeken bir şey olmadı. ~ Nothing has stood out yet.
Veri toplanıyor, birkaç dakika sonra grafikler dolar. ~ Collecting data; the graphs fill in after a few minutes.
Ekran kartı çalışırken ölçülür ~ Measured while the graphics card is working
CPU sıcaklığı ~ CPU temperature
CPU hızı ~ CPU speed
Boş disk (C:) ~ Free disk (C:)
Tüm uygulamalar: {} MB boşaldı ~ All apps: {} MB freed
{}: {} MB boşaldı ~ {}: {} MB freed
Bir uygulamanın kullanılmayan belleğini Windows'a geri verir. Uygulama ihtiyaç duyunca yeniden alır, yani RAM'i şimdi açar ama kalıcı bir sınır koymaz. Çalışan uygulamalara zarar vermez. ~ Hands an app's unused memory back to Windows. The app takes it again when needed, so this frees RAM now but sets no lasting limit. Running apps are not harmed.
Küçült ~ Trim
Liste henüz hazır değil (ilk okuma 15 saniye sürer). ~ The list is not ready yet (the first reading takes 15 seconds).
Tüm uygulamaların belleğini küçült ~ Trim memory of all apps
{} açıldı ~ {} freed
Yalnızca güvenle silinebilen, programların yeniden oluşturduğu dosyalar listelenir. Silinenler geri dönüşüm kutusuna gitmez. İndirilenler ve belgelerine dokunulmaz. ~ Only files that are safe to remove and that programs recreate are listed. They don't go to the recycle bin. Downloads and documents are not touched.
Taranıyor… (birkaç saniye sürebilir) ~ Scanning… (may take a few seconds)
Silinebilir toplam: ~ Can be removed:
Sil ~ Delete
Geri dönüşüm kutusunu boşalt (Windows onay sorar) ~ Empty the recycle bin (Windows asks first)
Kullanım ~ Usage
Özet ~ Summary
Klavye ve fare ~ Keyboard and mouse
Bellek ~ Memory
Paylaşımlar ~ Shares
Sistem asistanı ~ System assistant
kaldı ~ left
Yenile ~ Refresh
Oturum (5 saat) ~ Session (5 hours)
Haftalık ~ Weekly
Haftalık · Opus ~ Weekly · Opus
Haftalık · Sonnet ~ Weekly · Sonnet
Çubuktaki ince çizgi, kullanımı pencereye eşit yaymak istersen kalan yüzdenin olması gereken yeri gösterir. Çubuğun sağındaki süre, yenilenmeye kalan süredir. ~ The thin line on the bar shows where the remaining share should be if you spread use evenly. The time beside the bar is what is left until it resets.
7 gün ~ 7 days
30 gün ~ 30 days
90 gün ~ 90 days
Önbellek okuma ~ Cache read
Önbellek yazma ~ Cache write
Çıktı ~ Output
Okunuyor… (ilk seferde kayıtlar taranır, birkaç saniye sürebilir) ~ Reading… (the first time scans the logs, which takes a few seconds)
Günlük işlenen token ~ Tokens processed per day
İşlenen token ~ Tokens processed
Önbellekten girdi ~ Cached input
Önbelleksiz girdi ~ Uncached input
Türe göre token ~ Tokens by type
Döküm ~ Breakdown
Saat ~ Clock
Gün ~ Day
Bu aralıkta kayıt yok ~ No records in this range
Claude kullanımı ~ Claude usage
Yapay zeka kullanımı ~ AI usage
Yapay zeka ~ AI
Ayarlar › Sor ve çeviri'den bir yapay zeka ekle ~ Add an AI in Settings › Ask & translate
Bakiye ~ Balance
Bugün harcanan ~ Spent today
Bu ay harcanan ~ Spent this month
Portik'ten, 24 sa: {} token · {} istek ~ Through Portik, 24 h: {} tokens · {} requests
Portik'ten, 24 sa ~ Through Portik, 24 h
İstek, 24 sa ~ Requests, 24 h
{} istek ~ {} requests
Hepsi ~ All
Sağlayıcının sayfası ~ The service's page
Claude Code dışındaki sağlayıcılarda yalnız Portik'ten sorduğun ve çevirdiğin sayılır. ~ For services other than Claude Code only what you ask and translate in Portik is counted.
Karakter ~ Characters
Ücretsiz modeller, bugün ~ Free models, today
Günlük istek ~ Daily requests
Anahtar sınırı ~ Key limit
Başka bir hizmet ~ Another service
Bu bilgisayarda çalışır, sınırı yok ~ Runs on this computer, no limit
OpenCode kendi anahtarlarını kullanır ~ OpenCode uses its own keys
Kalan kullanımı anahtara bildirmiyor ~ Does not tell the key how much is left
Günlük sınır, Portik'ten bir istek geçince görünür ~ The daily limit shows after a request from Portik
Henüz bilgi yok ~ Nothing yet
Tümü ~ All
Yazı ~ Text
Resim ~ Image
Renk ~ Colour
Bağlantı ~ Link
Dosya ~ File
şimdi ~ now
{} olarak yapıştır ~ Paste as {}
Resimdeki yazıyı yapıştır ~ Paste the text in the image
Klasöre taşı: {} ~ Move to folder: {}
Çevir ~ Translate
Bağlantı al ({} gün) ~ Get a link ({} days)
internete yükler ~ uploads to the internet
QR kod göster ~ Show QR code
Yeni klasör… ~ New folder…
Klasörden çıkar ~ Remove from folder
Klasör adı, sonra Enter ~ Folder name, then Enter
Ara (resimlerdeki yazıda da) ~ Search (text in images too)
Kapat (Esc) ~ Close (Esc)
Kapat ~ Close
Eşleşen kayıt yok. ~ No matches.
Bir şey kopyaladığında burada görünür. ~ Things you copy show up here.
Sabitle (Ctrl+P) ~ Pin (Ctrl+P)
Sabitle ~ Pin
Diğer işlemler (sağ tık, Ctrl+K) ~ More actions (right click, Ctrl+K)
Diğer işlemler ~ More actions
Sil (Ctrl+Delete) ~ Delete (Ctrl+Delete)
Sabitlenmeyenler {} gün saklanır ~ Unpinned items are kept {} days
Kayıt duraklatıldı ~ Recording paused
{} seçili · Enter birlikte yapıştır ~ {} selected · Enter pastes them together
{} kayıt · Enter yapıştır ~ {} items · Enter pastes
Kaydı sürdür ~ Resume recording
Kaydı duraklat ~ Pause recording
Sabitler hariç hepsi silinsin mi? ~ Delete everything except pinned items?
Temizle ~ Clear
Şarkıyı tanı ~ Identify song
Sözleri kapat ~ Close lyrics
Yeni klasöre taşı ~ Move to a new folder
Şarkı tanı ~ Identify song
İndiriliyor ~ Downloading
Sırada ~ Queued
Duraklatıldı ~ Paused
Tamamlandı ~ Done
Hata ~ Error
Kaldırıldı ~ Removed
Bitti · {} ~ Done · {}
İndirilemedi ~ Failed
Sırada {}. · {} ~ No. {} in queue · {}
Duraklatıldı · {} ~ Paused · {}
Sırada · {} ~ Queued · {}
Yalnız ses {} ~ Audio only {}
En uyumlu {} ~ Most compatible {}
Video aranıyor… ~ Looking for video…
İlk videoda gereken araçlar indirilir, bu biraz sürebilir. ~ The first video downloads the tools it needs, which can take a while.
Vazgeç ~ Cancel
Ses (MP3…) ~ Audio (MP3…)
Altyazı ~ Subtitles
(otomatik) ~ (automatic)
Bölümlere ayır (her bölüm ayrı dosya) ~ Split into chapters (one file each)
Bölümlere ayır ~ Split into chapters
Bu sayfada seçenek yok ~ No options on this page
Ses (MP3) ~ Audio (MP3)
Yalnız ses MP3 ~ Audio only MP3
Liste okunuyor… ~ Reading the list…
Hepsini seç ~ Select all
Hiçbirini seçme ~ Select none
videoyu indir ~ download videos
Bağlantılara göre ilerleme ~ Progress by connection
İndirilen ~ Downloaded
Bitti ~ Done
Veri alınıyor… ~ Receiving data…
Yeniden adlandır ~ Rename
Tamam ~ OK
İndirme bitince bu adla kaydedilir ~ Saved under this name when it finishes
Dosya boyutu ~ File size
Hız ~ Speed
Kalan süre ~ Time left
Sunucu ~ Server
yaklaşık {} ms ({}) ~ about {} ms ({})
· yaklaşık {} ms ({}) ~ · about {} ms ({})
yakın ~ near
orta ~ medium
uzak ~ far
Ülke ~ Country
Devam edilebilir ~ Resumable
Kalite ~ Quality
Eşler ~ Peers
{} bağlantı · {} tohumlayıcı ~ {} connections · {} seeders
{} bağlantı ~ {} connections
{} parça ~ {} parts
Her çubuk bir bağlantı; yükseklik hızı gösterir ~ Each bar is a connection; height shows speed
Bu indirmenin hızı ~ Speed of this download
Sınırsız ~ Unlimited
İnerken izle (baş kısmı) ~ Watch while downloading (the start)
Saatinde başlat ~ Start at a time
Kur ~ Set
Saati kaldır ~ Remove time
Hesaplanıyor… ~ Computing…
Doğrula / VirusTotal ~ Verify / VirusTotal
Sitedeki SHA-256 kodunu yapıştır ~ Paste the SHA-256 from the site
Eşleşiyor ~ Matches
Eşleşmiyor ~ Does not match
VirusTotal'da ara ~ Search on VirusTotal
Dosyalar ~ Files
Boyut ~ Size
İlerleme ~ Progress
Bağlı eşler (parçalar bunlardan gelir) ~ Connected peers (parts come from them)
Sahip olduğu ~ Has
← Listeye dön ~ ← Back to the list
dosya · ~ files ·
{} dosya · {} ~ {} files · {}
Seçimi kaldır ~ Clear selection
Aynı anda ~ At the same time
En fazla kaç indirme birlikte sürer (1–16) ~ How many downloads run together (1–16)
Belirli saatlerde indir ~ Download during set hours
Başlangıç ~ Start
Bitiş ~ End
Uyandır ~ Wake
Bilgisayarı uyandır ~ Wake the computer
Hepsi bitince ~ When all finish
Bir şey yapma ~ Do nothing
Hepsini başlat ~ Start all
Hepsini durdur ~ Stop all
Açık ~ On
Kapalı ~ Off
{} bağlantı eklenemedi ~ {} links could not be added
Sayfa adresi yapıştır ya da bağlantıları içeren metin ~ Paste a page address or text containing links
Resim galerisi olarak indir ~ Download as image gallery
gallery-dl'i indir ve kur ~ Download and install gallery-dl
Çalışıyor… ~ Working…
Hepsi ~ All
magnet bağlantısı ~ magnet link
dosyayı indir ~ download files
Kopyalanan bağlantıyı yakala ~ Catch copied links
Dosya, video ya da magnet kopyalayınca pencerede bekler (pano geçmişi açıkken) ~ A copied file, video or magnet link waits in the window (with clipboard history on)
Arşivleri otomatik aç ~ Unpack archives automatically
İnen ZIP, RAR, 7z yanındaki yeni klasöre açılır; arşiv durur ~ ZIP, RAR and 7z unpack into a new folder beside them; the archive stays
HTTP proxy, host:port. Boşsa doğrudan. Torrent'e uygulanmaz ~ HTTP proxy, host:port. Empty means direct. Not used for torrents
Türüne göre klasörle ~ Sort into folders by type
Video, Müzik, Resimler, Arşivler, Belgeler, Programlar ~ Video, Music, Pictures, Archives, Documents, Programs
Siteye özel kurallar ~ Per-site rules
Parça sayısı ve hız sınırı (MB/sn, 0 sınırsız) ~ Parts and speed limit (MB/s, 0 unlimited)
Kural ekle ~ Add rule
parça ~ parts
Kuralı sil ~ Delete rule
Bugün ~ Today
Bugün {} ~ Today {}
{} sonra yenilenir ~ resets in {}
{} g {} sa ~ {} d {} h
ortalama FPS ~ average FPS
{}/{} çalışıyor ~ {}/{} running
durdu ~ stopped
Toplam ~ Total
Debrid hesapları ve gelişmiş ayarlar (MDM penceresi) ~ Debrid accounts and advanced settings (MDM window)
Otomatik VirusTotal ~ Automatic VirusTotal
Kendi API anahtarın. Biten dosyanın yalnızca kodu sorulur (resim, ses, video hariç) ~ Your own API key. Only a finished file's hash is sent (not images, audio or video)
Anahtarı sil ~ Delete key
Masadaki telefona tuşlar, Discord ve Slack ekle ~ Add your own keys, Discord and Slack to the phone on your desk
Tuş takımı ~ Key deck
Telefonda Stream Deck gibi bir sayfa açılır. Tuşları burada hazırla, telefonda bas; bir tuş birkaç işi sırayla da yapabilir. Sıralarını sürükleyerek değiştir. ~ The phone gets a page like a Stream Deck. Set the keys up here and press them on the phone; one key can also do several things in turn. Drag them to change their order.
Yeni takım ~ New deck
{}. takım ~ Deck {}
Takımın adı ~ Name of the deck
Takımı sil ~ Delete deck
Yan yana tuş sayısı ~ Keys side by side
Telefona göre dizilsin ~ Fit to the phone
Yan yana {} tuş ~ {} keys side by side
Tuş ekle ~ Add key
Yeni tuş ~ New key
Tuşun adı ~ Name of the key
Simge olarak emoji ~ Emoji as the icon
Resim seç ~ Choose picture
Kendi simgesine dön ~ Back to its own icon
Tuşun rengi ~ Colour of the key
Renksiz ~ No colour
Bu dosya resim olarak açılamadı ~ This file could not be opened as a picture
Basınca ne yapsın? ~ What should it do when pressed?
Ne yapsın ~ What it does
Öne al ~ Move earlier
Adımı sil ~ Delete step
Adım ekle ~ Add step
Çoğalt ~ Duplicate
Tuşu sil ~ Delete key
Tuşlar kaydedilemedi ~ The keys could not be saved
Klavye ~ Keyboard
Ses ve müzik ~ Sound and music
Sıra ~ Order
Uygulama aç ~ Open an app
Uygulama seç ~ Choose an app
Dosya ya da klasör aç ~ Open a file or folder
Site aç ~ Open a site
Yalnız http ve https adresleri açılır ~ Only http and https addresses are opened
Site adresi ~ Address of the site
Tuşlara bas ~ Press keys
Yazı yaz ~ Type text
Bilgisayara yazılacak metin ~ Text to type on the computer
Oynat ya da duraklat ~ Play or pause
Sonraki şarkı ~ Next song
Önceki şarkı ~ Previous song
Sesi aç ~ Volume up
Sesi kıs ~ Volume down
Sesi bir düzeye getir ~ Set the volume
Sesi kapat ya da aç ~ Mute or unmute
Mikrofonu kapat ya da aç ~ Mute or unmute the microphone
Ekran görüntüsü al ~ Take a screenshot
Masaüstünü göster ~ Show the desktop
Açık pencereleri göster ~ Show open windows
Rahatsız etme ~ Do not disturb
Bilgisayarı kilitle ~ Lock the computer
Bilgisayarı uyut ~ Put the computer to sleep
Bekle ~ Wait
Gece ışığı ~ Night light
Bilgisayar ~ Computer
Bekleme süresi ~ How long to wait
Telefonda bulunduğun ses kanalını ve konuşanları görürsün; mikrofonu ve sesi kapatır, kanala girer, kanaldan çıkarsın. ~ The phone shows the voice channel you are in and who speaks; mute the microphone or the sound, join a channel or leave it.
Telefonda okunmamış mesajları ve senden bahsedilenleri görürsün. Mesaja dokununca bilgisayardaki Slack'te açılır. ~ The phone shows unread direct messages and mentions of you. Tap one to open it in Slack on the computer.
Discord'un geliştirici sayfasını aç, giriş yap, “New Application”a bas ve ad olarak Portik yaz ~ Open Discord's developer page, sign in, press “New Application” and name it Portik
Soldaki OAuth2 sayfasında “Add Redirect”e bas, şu adresi yaz ve kaydet: ~ On the OAuth2 page on the left press “Add Redirect”, enter this address and save:
Aynı sayfadaki Client ID'yi kopyala. “Reset Secret”a bas ve çıkan Client Secret'ı da kopyala ~ Copy the Client ID on the same page. Press “Reset Secret” and copy the Client Secret it shows too
İkisini buraya yapıştır ve “Bağla”ya bas. Discord'un masaüstü uygulaması açık olmalı; orada çıkan pencerede izin ver ~ Paste both here and press “Connect”. Discord's desktop app has to be open; allow it in the window that comes up there
Slack'te uygulama oluşturma sayfasını aç. İzinler hazır gelir: çalışma alanını seç, “Next”, sonra “Create” de ~ Open Slack's page for a new app. The permissions are filled in: choose your workspace, then “Next” and “Create”
“Install App” sayfasında uygulamayı çalışma alanına kur ve izin ver ~ Install the app to your workspace on its “Install App” page and allow it
Çıkan “User OAuth Token”ı kopyala (xoxp- ile başlar) ve buraya yapıştır ~ Copy the “User OAuth Token” it shows (it starts with xoxp-) and paste it here
Discord'da açılan pencerede izin ver. ~ Allow it in the window that opened in Discord.
Anahtar bu bilgisayarda Windows'un kasasında durur, telefona gitmez. ~ The secret stays in the Windows vault on this computer and never goes to the phone.
Bu anahtar Slack'te gördüğün her mesajı okuyabilir, hiçbir şey yazamaz. Bu bilgisayarda Windows'un kasasında durur, telefona gitmez. Bazı iş yerlerinde uygulamayı bir yöneticinin onaylaması gerekir. ~ This token can read every message you see in Slack and can write nothing. It stays in the Windows vault on this computer and never goes to the phone. Some workplaces need an admin to approve the app.
Buradakiler, masa paneli yaptığın telefonda birer sayfa olur. Telefonu bağlamak için çentikteki Denetim Merkezi'nde telefon düğmesine bas ve bağlanınca “Masa paneli yap” de. ~ Each of these becomes a page on the phone that is your desk panel. To connect the phone, press the phone button in the notch's Control Center, then “Make it the desk panel”.
Alanlardan biri boş ya da içinde geçersiz bir karakter var ~ One of the fields is empty or has a character that isn't allowed
Slack anahtarı xoxp- ile başlamalı (User OAuth Token) ~ The Slack token has to start with xoxp- (User OAuth Token)
Slack bu anahtarı kabul etmedi ~ Slack did not accept this token
Slack şu anda çok meşgul, biraz sonra yeniden dene ~ Slack is very busy right now, try again in a while
Slack'e ulaşılamadı: {} ~ Slack can't be reached: {}
Client ID yalnız rakamlardan oluşur ~ A Client ID has only digits
Discord kapandı ya da cevap vermedi. Yeniden dene ~ Discord closed or did not answer. Try again
Discord'un masaüstü uygulaması açık değil. Aç, giriş yap ve yeniden dene ~ Discord's desktop app is not open. Open it, sign in and try again
Discord bu Client ID'yi tanımadı ~ Discord does not know this Client ID
Discord uygulamasında yönlendirme adresi yok. OAuth2 sayfasında Redirects bölümüne http://127.0.0.1 ekle ve kaydet ~ The Discord application has no redirect address. Add http://127.0.0.1 under Redirects on its OAuth2 page and save
Discord'da izin verilmedi. Yeniden dene ve açılan pencerede izin ver ~ It was not allowed in Discord. Try again and allow it in the window that opens
Discord, Client Secret'ı ya da yönlendirme adresini kabul etmedi. İlk yönlendirme adresi http://127.0.0.1 olmalı ~ Discord did not accept the Client Secret or the redirect address. The first redirect has to be http://127.0.0.1
Discord'a ulaşılamadı: {} ~ Discord can't be reached: {}
API anahtarı ~ API key
Kaydet ~ Save
Dakika ~ Minute
Artır ~ Increase
Parça sayısı ~ Parts
Bir dosya aynı anda bu kadar parçadan iner (1–16) ~ A file downloads in this many parts at once (1–16)
Hız sınırı ~ Speed limit
Tüm indirmeler için, 0 sınırsız (en fazla 1000) ~ For all downloads, 0 is unlimited (1000 at most)
Telefondan erişim ~ Phone access
Aynı Wi-Fi'daki telefonun tarayıcısından yönet. Eşleştirme kodu olmadan girilemez. ~ Manage from a phone's browser on the same Wi-Fi. A pairing code is required.
Adresi ve kodu göster ~ Show address and code
adresini aç. Sertifika uyarısı bir kez çıkar, devam et. Windows güvenlik duvarı sorarsa özel ağlara izin ver. ~ (open this address). A certificate warning appears once; continue. If Windows Firewall asks, allow private networks.
Bu kodu gir: ~ Enter this code:
Yeni kod ~ New code
Tarayıcıdan indirmeleri yakala ~ Catch downloads from the browser
Açıkken indirme motoru sürekli çalışır (yaklaşık 30 MB). Yalnız bu bilgisayardan erişilir. ~ While on, the download engine keeps running (about 30 MB). Reachable from this computer only.
Tarayıcıda eklentinin menüsünü aç, ~ Open the extension's menu in the browser,
Gönderilecek yer ~ Send to
altında ~ under it
Başka bir Mister Download Manager ~ Another Mister Download Manager
'ı seç. ~ (choose it).
yaz. Tarayıcı bir kez sertifika uyarısı verir, devam et. ~ (type it). The browser warns about the certificate once; continue.
Hazırlanıyor… ~ Preparing…
Giriş gerektiren indirmeler tarayıcıda kalır (çerezler gönderilmez). ~ Downloads that need a sign-in stay in the browser (cookies are not sent).
Buraya bir bağlantı ya da .torrent dosyası bırak ~ Drop a link or a .torrent file here
Parça sayısı ve hız sınırı ~ Parts and speed limit
Ayarlar ~ Settings
Tarayıcı eklentisi ve telefon ~ Browser extension and phone
Bağlantı, video veya magnet yapıştır… ~ Paste a link, video or magnet…
Aynı dosyanın yedek adresleri için: adres | yedek | yedek ~ For mirrors of one file: address | mirror | mirror
İndir ~ Download
.torrent dosyası ekle ~ Add .torrent file
Kullanıcı adı ve şifre isteyen site ~ Site that asks for a username and password
Kullanıcı adı ve şifre ~ Username and password
Kullanıcı adı ~ Username
Şifre ~ Password
Yine de indir ~ Download anyway
Listede ara ~ Search the list
Biten ve hatalıları listeden kaldırır, dosyalar kalır ~ Removes finished and failed ones from the list; files stay
Bitenleri temizle ~ Clear finished
Magnet'in dosyaları aranıyor… (en çok 3 dakika) ~ Looking for the magnet's files… (3 minutes at most)
Beklemeden hepsini indir ~ Download all without waiting
Henüz indirme yok ~ No downloads yet
Motor açılıyor… ~ Starting the engine…
uykuya geçecek ~ will sleep
kapanacak ~ will shut down
İndirmeler bitti. Bilgisayar ~ Downloads finished. The computer
sn içinde ~ seconds:
İptal ~ Cancel
Yok say ~ Ignore
Açmak için çift tıkla ~ Double-click to open
{} saatinde başlayacak · {} ~ Starts at {} · {}
Yukarı al ~ Move up
Aşağı al ~ Move down
Devam et ~ Resume
Şimdi başlat ~ Start now
Durdur ~ Stop
Listeden kaldır (dosya silinmez) ~ Remove from list (the file stays)
İptal et (yarım dosya silinir) ~ Cancel (the half file is deleted)
Kaldır ~ Remove
Boşluk ~ Space
Menü ~ Menu
Sol tık ~ Left click
Sağ tık ~ Right click
Orta tık ~ Middle click
Geri ~ Back
İleri ~ Forward
Sağ Ctrl ~ Right Ctrl
Sayısal Enter ~ Numpad Enter
Sayısal / ~ Numpad /
Saymayı durdur ~ Stop counting
Saymayı başlat ~ Start counting
Sayım kapalı: tuşlar dinlenmiyor. ~ Counting is off: keys are not observed.
Toplam: ~ Total:
tuş, ~ keys,
tık ~ clicks
En çok bastıkların ~ Most pressed
Ekran kaydı ~ Screen recording
Renk seçici ~ Colour picker
Ekrandan çeviri ~ Translate from screen
Pano geçmişi ~ Clipboard history
Dosya paylaş (1 gün) ~ Share a file (1 day)
Dosya paylaş (7 gün) ~ Share a file (7 days)
Paylaşımlarım ~ My shares
Bu paylaşımı sil ~ Delete this share
Sunucudan kaldırır ~ Removes it from the server
Emin misin? Silmek için tekrar Enter ~ Sure? Press Enter again to delete
Uzun yazı: yalnızca ilk 5000 harf kaydedilir ~ Long text: only the first 5000 characters are saved
Enter: kopyala ~ Enter: copy
Güncel kur · Enter: kopyala ~ Current rate · Enter: copy
{}'de uyar · Enter: kur ~ Alert at {} · Enter: set
Enter: uygula ~ Enter: apply
Sesi %{} yap ~ Set volume to {}%
Parlaklığı %{} yap ~ Set brightness to {}%
{} sesini %{} yap ~ Set {} volume to {}%
Wi-Fi'yi aç ~ Turn on Wi-Fi
Wi-Fi'yi kapat ~ Turn off Wi-Fi
Bluetooth'u aç ~ Turn on Bluetooth
Bluetooth'u kapat ~ Turn off Bluetooth
Gece ışığını aç ~ Turn on night light
Gece ışığını kapat ~ Turn off night light
“{}” adıyla kaydet ~ Save as “{}”
Önce kaydedilecek yazıyı kopyala ~ Copy the text to save first
Sonra +ad yaz ~ Then type +name
“{}” metnini sil ~ Delete the text “{}”
{} hazır metin ~ {} snippet
Hazır metin · Enter: yapıştır ~ Snippet · Enter: paste
Uygulama ~ App
Panodan yapıştır ~ Paste from clipboard
Dosya · {} ~ File · {}
Klasör · {} ~ Folder · {}
Ctrl + Enter: klasörde göster ~ Ctrl + Enter: show in folder
Uygulama, dosya, hesap, “100 dolar”… ~ App, file, sum, “100 dollars”…
Enter: iptal et ~ Enter: cancel
Siteyi aç ~ Open site
Google'da ara ~ Search Google
Silene kadar ~ Until deleted
1 saatten az kaldı ~ Less than 1 hour left
Paylaşım yok. Ekran görüntüsündeki zincir simgesi ya da hızlı aramada "dosya paylaş" ile eklenir. ~ No shares. Add one with the chain icon on a screenshot, or "share a file" in quick search.
Bağlantıyı kopyala ~ Copy link
QR kodunu göster (telefondan açmak için) ~ Show QR code (to open on a phone)
QR kodu göster ~ Show QR code
Tarayıcıda aç ~ Open in browser
Sil? ~ Delete?
İğne: ucu tıkladığın noktayı gösterir ~ Pin: its tip points where you click
Alanı sürükleyerek seç ~ Drag to select an area
Tüm ekran ~ Full screen
Tüm ekranı seçip numaralandır ~ Select the full screen and number
Kaydedilecek alanı seç ~ Select the area to record
Kaydı durdurur ~ Stops recording
Çevirmek istediğin yazıyı seç ~ Select the text to translate
Rengini almak istediğin noktaya tıkla ~ Click the point whose colour you want
Çeviriyi kapat ~ Close translation
Çevriliyor… ~ Translating…
Çeviriyi kopyala ~ Copy translation
Sürükleyip taşı ~ Drag to move
Renk {} ~ Colour {}
Kalınlık ~ Thickness
Yazıyı kopyala ~ Copy text
Bu alanı video kaydet ~ Record this area as video
Bilgisayar sesi ~ Computer sound
Mikrofon ~ Microphone
Bilgisayarda çalan sesi kaydet ~ Record what the computer plays
Mikrofonu da kaydet ~ Record the microphone too
Bilgisayar sesi kapalı ~ Computer sound is off
Bilgisayar sesi alınamıyor ~ Computer sound is not available
Bilgisayar sesi kaydediliyor ~ Recording computer sound
Mikrofon kapalı ~ Microphone is off
Mikrofona ulaşılamıyor ~ The microphone is not available
Mikrofon kaydediliyor ~ Recording the microphone
Video 100 MB'tan büyük, bağlantı alınamaz ~ The video is over 100 MB, so it cannot get a link
Kayıt durdu ve kaydedildi ~ Recording stopped and was saved
1 saatlik sınır doldu ~ The 1 hour limit was reached
Diskte yer azaldı ~ The disk is running out of space
Diskte yer az ~ Not enough space on the disk
Video kaydet ~ Record video
Uzun görüntü ~ Long screenshot
Uzun ekran görüntüsü ~ Long screenshot
Sayfayı kaydırarak tek uzun görüntü al ~ Take one long picture by scrolling the page
Bu alanı kaydırarak uzun görüntü al ~ Scroll this area into one long picture
Kayan bölümü seç, sayfa kendisi kayar ~ Select the part that scrolls, it scrolls by itself
Esc'e basınca ya da fareyi oynatınca durur ~ Press Esc or move the mouse to stop
Sen durdurduğun için burada bitti. ~ It ends here because you stopped it.
En büyük boya ulaştığı için burada bitti. ~ It ends here because it reached the largest size.
Sayfa izlenemeyecek kadar değişti, burada bitti. ~ It ends here because the page changed too much to follow.
Yükler, bağlantıyı kopyalar (1 gün) ~ Uploads it and copies the link (1 day)
Yükler, bağlantıyı kopyalar (7 gün) ~ Uploads it and copies the link (7 days)
Yükleme başladı. Sonucu çentikteki bildirimde görürsün. ~ The upload has started. A notice in the notch shows the result.
Görüntü 20 MB'tan büyük, bağlantı alınamaz ~ The picture is over 20 MB, so it can't get a link
Uzun görüntü alınamadı ~ No long screenshot taken
Daha büyük bir alan seç ~ Select a larger area
Ekran bulunamadı ~ Screen not found
Pencere açılamadı ~ The window could not be opened
Bu alan kaydırılamadı ~ This area did not scroll
Sayfanın kayan bölümünü seç. Sayfa zaten sonundaysa önce yukarı çık. ~ Select the part of the page that scrolls. If it is at its end already, go up first.
Ekran alınamadı ~ The screen could not be captured
Görüntü artık yok ~ The picture is gone
Tek parça uzun resim ~ One long picture
Ekrana iğnele ~ Pin to screen
Bağlantı al (internete yükler) ~ Get a link (uploads to the internet)
Bağlantı al ~ Get link
Tıkla: 1, 2, 3… Renk ve boyut yukarıdan ~ Click: 1, 2, 3… Colour and size above
Görüntü internete yüklenir. Bağlantıyı bilen görebilir. ~ The image is uploaded. Anyone with the link can see it.
1 gün ~ 1 day
Geri al (Ctrl+Z) ~ Undo (Ctrl+Z)
Geri al ~ Undo
Kaydet (Ctrl+S) ~ Save (Ctrl+S)
Kopyala (Enter) ~ Copy (Enter)
Kopyala ~ Copy
Sürükle · çift tıkla kapat ~ Drag · double-click to close
İğnelenen ekran görüntüsü ~ Pinned screenshot
Kayıt yapılamadı ~ Recording failed
Videoyu yükler, bağlantıyı kopyalar (1 gün) ~ Uploads the video and copies the link (1 day)
Videoyu yükler, bağlantıyı kopyalar (7 gün) ~ Uploads the video and copies the link (7 days)
Klasör ~ Folder
aynı ~ same
‹ Önceki ~ ‹ Previous
Son 7 gün ~ Last 7 days
Bu haftada kayıt yok. ~ No records this week.
Toplam süre ~ Total time
Günlük ortalama ~ Daily average
günde ~ a day
Tuş basışı ~ Key presses
Fare tıklaması ~ Mouse clicks
En yoğun gün: ~ Busiest day:
Yerine yapıştır ~ Replace selection
Öndeki uygulamanın süresi sayılır; 5 dakika klavye ve fareye dokunulmazsa (tam ekran hariç) sayaç durur. Yalnızca uygulama adı ve süre, bu bilgisayarda saklanır. ~ Time of the app in front is counted; after 5 minutes without keyboard or mouse (full screen aside) it stops. Only app name and time are kept, on this computer.
Bu aralıkta kayıt yok. ~ No records in this range.
Günlük süre sınırı koyduğun uygulama süresini doldurunca çentikte bir uyarı çıkar. Uygulama kapatılmaz. ~ When an app with a daily time limit uses it up, a card comes in the notch. The app is not closed.
Günlük süre sınırı ~ Daily time limit
Sınır yok ~ No limit
"Açık süresi", penceresi açık uygulamanın çalışmaya başladığından beri geçen zamandır. ~ "Open for" is the time since an app with an open window started running.
Açık süresi: {} ~ Open for {}
Kullanıma göre ~ By use
Açık süresine göre ~ By time open
Az bulutlu ~ Mostly clear
Parçalı bulutlu ~ Partly cloudy
Çisenti ~ Drizzle
Buzlu çisenti ~ Freezing drizzle
Yağmurlu ~ Rain
Donan yağmur ~ Freezing rain
Sağanak ~ Showers
Karlı ~ Snow
Kar sağanağı ~ Snow showers
Fırtınalı ~ Thunderstorm
Hava durumu ~ Weather
En yüksek ~ High
° · en düşük ~ ° · low
Şimdi ~ Now
Boşta ~ Idle
Windows izni gerekli ~ Needs Windows permission
Okunamadı ~ Unreadable
Oyun yok ~ No game
Hesabını 'Performans Günlüğü Kullanıcıları' grubuna ekleyip oturumu yeniden aç ~ Add your account to 'Performance Log Users' and sign in again
boş alan ~ free space
Ça ~ We
Çalan bir şey yok ~ Nothing playing
Not ~ Note
Not al… ~ Take a note…
{} dakika tamamlandı ~ {} minutes completed
Yapılacaklar ~ To-do
Henüz görev yok ~ No tasks yet
Görev ekle… ~ Add a task…
Ayrıntılar ~ Details
Bu bilgisayarda: 5 sa {} · 24 sa {} token ~ On this computer: 5 h {} · 24 h {} tokens
Bilgi amaçlıdır, gecikmeli olabilir ~ For information, may lag
İşlemler ~ Processes
CPU · bellek ~ CPU · memory
Docker çalışmıyor ya da kurulu değil ~ Docker is not running or not installed
Konteyner yok ~ No containers
Ses ~ Sound
Sesi aç veya kapat ~ Mute or unmute
Ses düzeyi ~ Volume
Oyun özeti ~ Game summary
Kayıt yok ~ No records
2 dakikadan uzun oynayınca burada görünür. ~ Appears after playing for more than 2 minutes.
Olay kayıtlarını aç ~ Open event logs
takılma ~ stutters
· en düşük {} ~ · lowest {}
CPU en yüksek ~ CPU peak
GPU en yüksek ~ GPU peak
Ekran kartı kısıldı: ~ Graphics card throttled:
Boyutlandır ~ Resize
Hafta ~ Week
Ay ~ Month
Tüm gün ~ All day
Tam takvimi aç ~ Open full calendar
Önceki ay ~ Previous month
Sonraki ay ~ Next month
Yaklaşan etkinlik yok ~ No upcoming events
Etkinlik yok ~ No events
Tahmin yükleniyor… ~ Loading forecast…
Önümüzdeki saatlerde yağmur bekleniyor (%{}) ~ Rain expected in the coming hours ({}%)
Masaüstü {} ~ Desktop {}
Yeni masaüstü ~ New desktop
Çıkarmak için sağ tıkla ~ Right-click to eject
Yeni bildirim yok ~ No new notifications
Zaman ve hava ~ Time and weather
Büyük saat ve tarih ~ Large clock and date
Anlık ve 5 günlük ~ Now and 5 days
Takvim ~ Calendar
Aylık takvim ~ Month calendar
CPU, GPU, RAM, ağ, FPS ~ CPU, GPU, RAM, network, FPS
FPS, takılma, sıcaklık ~ FPS, stutters, temperature
En çok kaynak kullananlar ~ Top resource users
Şarkı, kontroller, sözler ~ Song, controls, lyrics
Çalan şarkıyı bulur ~ Finds the playing song
Seviye ve çıkış cihazı ~ Level and output device
Üretkenlik ~ Productivity
Yapışkan not ~ Sticky note
Görev listesi ~ Task list
Geri sayım ~ Countdown
Yapay zeka ve piyasa ~ AI and markets
Yapay zeka ajanı ~ AI agent
Ne yaptığı, süresi ~ What it is doing, for how long
Limitler ve token ~ Limits and tokens
Şeffaf ~ Clear
Buğulu ~ Frosted
Sıvı cam ~ Liquid glass
Düz ~ Flat
Görünüm ~ Appearance
Bu sayfada ({}) ~ On this page ({})
Widget'ı fareyle sürükle, sağ alt köşesinden tutup boyutunu değiştir. ~ Drag a widget with the mouse; resize it from the bottom right corner.
Araçlar ~ Tools
Geri dönüşüm kutusu ~ Recycle bin
Masaüstüne ekle ~ Add to desktop
Kayıt, neden, temizlik ~ Records, causes, cleanup
Alt+Shift+S · seç, çiz, kopyala ~ Alt+Shift+S · select, draw, copy
Alt+Shift+T · seç, çevir ~ Alt+Shift+T · select, translate
İndirilenler ~ Downloads
Son dosyalar ~ Recent files
Çöp kutusu ~ Recycle bin
Dolu · sağ tık boşaltır ~ Has items · right-click empties
{} öğe silinecek · tekrar sağ tıkla ~ {} items will be deleted · right-click again
Boş ~ Empty
Bilgisayarı kapat ~ Shut down
Yeniden başlat ~ Restart
Emin misin? Tekrar tıkla ~ Sure? Click again
Klasör boş ~ Folder is empty
Klasörü aç ~ Open folder
Bağlı değil ~ Not connected
Bağlı ~ Connected
Ses çıkışı ~ Sound output
· şarj oluyor ~ · charging
Ses ayarları ~ Sound settings
Pano ~ Clipboard
Sözler ~ Lyrics
Henüz bildirim yok ~ No notifications yet
Sabitlenmiş uygulama yok ~ No pinned apps
Kopyaladığın metinler burada görünecek ~ Text you copy appears here
Tıkla ve tekrar kopyala ~ Click to copy again
Kopyalandı ~ Copied
şu an ~ just now
yarın ~ tomorrow
bugün ~ today
Hızlı not… ~ Quick note…
Tüm sözler ~ All lyrics
Sözleri göster ~ Show lyrics
Sözler aranıyor… ~ Searching for lyrics…
Bu şarkı için söz bulunamadı ~ No lyrics for this song
Önceki ~ Previous
Spotify'da ara ~ Search on Spotify
YouTube Music'te ara ~ Search on YouTube Music
Listeden kaldır ~ Remove from list
BÜYÜK HARF ~ UPPERCASE
küçük harf ~ lowercase
Boşlukları temizle ~ Trim spaces
Tek satır yap ~ Make one line
JSON düzenle ~ Format JSON
Yaklaşık 10 saniye sürer ~ Takes about 10 seconds
Şarkı tanınamadı ~ Could not identify the song
Sözlerin ya da nakaratın çaldığı bir yerde tekrar dene ~ Try again where the vocals or chorus play
Düşünüyor ~ Thinking
Komut çalıştırıyor ~ Running a command
Düzenliyor ~ Editing
Yazıyor ~ Writing
Arıyor ~ Searching
Web'de arıyor ~ Searching the web
Planlıyor ~ Planning
Dosya, video, torrent ~ Files, video, torrents
Kopyaladıkların ~ What you copied
Seç, çiz, paylaş ~ Select, draw, share
Seçili alanı MP4 yap ~ Record an area as MP4
Ekrandan renk kodu al ~ Pick a colour code
Yazıyı seç, çevir ~ Select text, translate
Kullanım, bellek, paylaşımlar ~ Usage, memory, shares
Hızlı arama ~ Quick search
Seçili yazıyı çevir ~ Translate selected text
Haftalık özet ~ Weekly summary
Geçen hafta {} ~ Last week {}
En çok: {} ({}). Ayrıntı: Sistem asistanı → Özet ~ Most used: {} ({}). Details: System assistant → Summary
Kısayolları değiştir ~ Change shortcuts
Sistem ~ System
Tüm uygulamalar ~ All apps
Siliniyor… ~ Deleting…
Emin misin? ~ Are you sure?
Olaylar ~ Events
Grafik ~ Graphs
Temizlik ~ Cleanup
Açılış programları ~ Startup programs
Program kaldırma ~ Uninstall programs
Bilgisayar açılırken başlayan programlar. Kapattığın program silinmez, yalnız kendiliğinden açılmaz; istediğinde yeniden açarsın. Değişiklik bir sonraki açılışta geçerli olur. ~ Programs that start with the computer. Turning one off doesn't remove it, it only stops opening by itself, and you can turn it on again. The change counts from the next start.
Bilgisayarla birlikte açılan program yok. ~ No program starts with the computer.
Açılışta başlayan: ~ Start with the computer:
Programı artık yok, kapatabilirsin ~ Its program is gone, you can turn it off
Kuruluşunun bir kuralı belirliyor ~ Set by a rule of your organisation
Bunu kuruluşunun bir kuralı belirliyor. ~ A rule of your organisation decides this.
Yönetici ~ Administrator
Bu bilgisayardaki herkes için kurulu. Değiştirirken Windows izin sorabilir. ~ Installed for everyone on this computer. Windows may ask for permission to change it.
Bu program artık listede yok. ~ This program is no longer in the list.
Windows bu değişikliği kaydetmedi. ~ Windows did not save this change.
Windows'un izin sorusu kabul edilmedi. ~ Windows' permission question was not accepted.
Başlatılamadı: {} ~ Could not start: {}
Kaldır, programın kendi kaldırma penceresini açar; son onayı orada verirsin. Microsoft Store uygulamaları ikinci tıklamada hemen kaldırılır. ~ Remove opens the program's own uninstaller, where you confirm. Microsoft Store apps are removed at once on the second click.
Program ara ~ Search programs
Ad ~ Name
Tarih ~ Date
Program bulunamadı. ~ No program found.
Kaldırılıyor… ~ Removing…
{} kaldırıldı ~ {} removed
{} programının kaldırma penceresi açıldı. ~ The uninstaller of {} is open.
Kaldırılamadı: {} ~ Could not remove: {}
Bu program artık kurulu değil. ~ This program is no longer installed.
Bu programın kaldırıcısı yok. ~ This program has no uninstaller.
Bu programın kaldırıcısı bulunamadı; dosyaları elle silinmiş olabilir. ~ This program's uninstaller was not found; its files may have been deleted by hand.
Son 24 sa ~ Last 24 h
Girdi ~ Input
Toplamlar ~ Totals
Pay ~ Share
Limitler ~ Limits
Sabit ~ Pinned
telefondan okut ~ scan with a phone
Durum ~ Status
Onayla ~ Confirm
Evet ~ Yes
Adres ~ Address
Uyku ~ Sleep
Tara ~ Scan
Kuruluyor… ~ Installing…
yok ~ none
ornek.com ~ example.com
Azalt ~ Decrease
Telefonda ~ On the phone
Adres olarak ~ As address
Sayfadan link yakala ~ Grab links from a page
Kopyalanan: ~ Copied:
Duraklat ~ Pause
Tekerlek ~ Wheel
Seç / taşı ~ Select / move
Kalem ~ Pen
Çizgi ~ Line
Kutu ~ Box
Vurgula ~ Highlight
Numaralı adım: tıkladıkça 1, 2, 3 koyar ~ Numbered steps: each click puts 1, 2, 3
Bulanıklaştır ~ Blur
Daire ~ Circle
Kare ~ Square
Baklava ~ Diamond
Numara ~ Number
QR kodu oku ~ Read QR code
Sor'da bu resmi sor ~ Ask about this picture
Resmi kaldır ~ Remove picture
Panodakini ekle ~ Add what is on the clipboard
Panodaki yazıyı ya da resmi ekle (Ctrl+V) ~ Add the text or picture on the clipboard (Ctrl+V)
Bir konuşmada en çok 4 resim gönderilebilir ~ A conversation can hold 4 pictures at most
Resim okunamadı ya da çok büyük ~ The picture can't be read or is too large
Bu model resimleri görmüyor olabilir; resim gören bir model seç. Ayarlar › Sor ve çeviri · {} ~ This model may not see pictures; choose one that does. Settings › Ask & translate · {}
Kaydediliyor ~ Recording
Sonraki › ~ Next ›
Sisli ~ Foggy
Tamamla ~ Complete
Ajan ~ Agent
5 saatlik ~ 5 hours
Piyasa ~ Markets
Gram altın ~ Gold (gram)
Ons altın ~ Gold (ounce)
Gram gümüş ~ Silver (gram)
Ons gümüş ~ Silver (ounce)
Liste boş ~ The list is empty
Fiyat uyarısı kur ~ Set a price alert
Listeyi düzenle ~ Edit the list
Liste dolu ~ The list is full
Coin ara ~ Search a coin
Aranıyor… ~ Searching…
Aranamadı, biraz sonra dene ~ Search failed, try again shortly
Veriler: xaus.com, ExchangeRate-API, CoinGecko ~ Data: xaus.com, ExchangeRate-API, CoinGecko
Şimdi: {} ~ Now: {}
Üstüne çıkınca ~ When above
Altına inince ~ When below
Uyarıyı sil ~ Delete the alert
Fiyat (₺) ~ Price (₺)
Fiyat ($) ~ Price ($)
Geçerli bir fiyat yaz ~ Type a valid price
Uyarı bir kez çalar ~ An alert rings once
Sessiz ~ Muted
Ajanda ~ Agenda
Bildirimler ~ Notifications
{} simge ~ {} icons
Windows listesi ~ Windows list
Konteynerler ~ Containers
Medya ~ Media
Altın, döviz, coin, uyarı ~ Gold, currencies, coins, alerts
Mat cam ~ Matte glass
Widget'lar ~ Widgets
Odak modu ~ Focus mode
Bildirimleri sustur ~ Silence notifications
Kendiliğinden açık ~ On by itself
Kilitle ~ Lock
Uygulamalar ~ Apps
Denetim Merkezi ~ Control Center
Raf ~ Shelf
Oynat ~ Play
Sonraki ~ Next
Dinliyorum… ~ Listening…
Dinle ~ Listen
{} dk ~ {} min
{} sn ~ {} s
{}/sn ~ {}/s
{} sa {} dk ~ {} h {} min
{} sa ~ {} h
{} g ~ {} d
Yazarak çeviri ~ Typed translation
Yaz, anında çevrilsin ~ Type and it translates
Sor ~ Ask
Seçtiğin yapay zekaya sor ~ Ask the AI you chose
Çevrilecek yazıyı yaz ~ Type the text to translate
Sor ve çeviri ~ Ask and translate
Ara ~ Search
Sonuç yok ~ No results
Kaynak dil ~ Source language
Hedef dil ~ Target language
Bir şey sor ~ Ask anything
Enter sorar · Shift+Enter yeni satır · Esc kapat ~ Enter asks · Shift+Enter new line · Esc closes
Enter çeviriyi kopyalar · Shift+Enter yeni satır · Esc kapat ~ Enter copies the translation · Shift+Enter new line · Esc closes
Düşünüyor… ~ Thinking…
Sor ve Enter'a bas ~ Ask and press Enter
Gönder ~ Send
Son cevabı kopyala ~ Copy the last answer
Çevrildi · panoya kopyalandı ~ Translated · copied to clipboard
Ekran çevirisi ~ Screen translation
Ayarlar › Sor ve çeviri ~ Settings › Ask & translate
Ayarları aç ~ Open settings
Yapay zekanı seç, anahtarını gir, paylaşımı kur ~ Choose your AI, enter its key, set up sharing
Yapay zeka seçilmedi. Ayarlar › Sor ve çeviri ~ No AI is chosen. Settings › Ask & translate
Bu sağlayıcının anahtarı girilmedi. Ayarlar › Sor ve çeviri ~ This service has no key yet. Settings › Ask & translate
Anahtar kabul edilmedi. Ayarlar › Sor ve çeviri ~ The key was not accepted. Settings › Ask & translate
Anahtar kabul edilmedi. ~ The key was not accepted.
Model seçilmedi. Ayarlar › Sor ve çeviri ~ No model is chosen. Settings › Ask & translate
OpenCode bu bilgisayarda bulunamadı. Ayarlar › Sor ve çeviri ~ OpenCode was not found on this computer. Settings › Ask & translate
OpenCode kurulu değil ~ OpenCode is not installed
OpenCode açılmadı ~ OpenCode did not start
OpenCode 3 dakikada cevap vermedi ~ OpenCode did not answer in 3 minutes
Cevap gelmedi: OpenCode'a bir model bağlı mı? (opencode auth login) ~ No answer: is a model connected to OpenCode? (opencode auth login)
Soru boş ya da 8000 harften uzun ~ The question is empty or longer than 8000 characters
Çevrilecek yazı boş ya da 800 harften uzun ~ Text is empty or longer than 800 characters
Anahtar yok ~ No key
Bilinmeyen sağlayıcı ~ Unknown service
Anahtar boş ya da içinde geçersiz bir karakter var ~ The key is empty or has a character that can't be in one
Adres geçersiz (örnek: http://localhost:11434/v1) ~ That address is not valid (example: http://localhost:11434/v1)
Adres https ile başlamalı (http yalnız bu bilgisayar ve ev ağı için) ~ The address must start with https (http is only for this computer and the home network)
Yapay zeka zamanında cevap vermedi ~ The AI did not answer in time
Yapay zekaya ulaşılamadı: {} ~ Could not reach the AI: {}
Hesapta bakiye yok ({}) ~ The account has no credit ({})
Hesapta bakiye yok ({}): {} ~ The account has no credit ({}): {}
Bu anahtarın izni yok ({}) ~ This key is not allowed to do that ({})
Bu anahtarın izni yok ({}): {} ~ This key is not allowed to do that ({}): {}
Model ya da adres bulunamadı ({}) ~ The model or address was not found ({})
Model ya da adres bulunamadı ({}): {} ~ The model or address was not found ({}): {}
Bu model kapatılmış, başka bir model seç ({}) ~ This model was retired, choose another one ({})
Bu model kapatılmış, başka bir model seç ({}): {} ~ This model was retired, choose another one ({}): {}
Anahtar denenemedi: modellerin hiçbiri cevap vermedi. Biraz sonra yeniden dene ~ The key could not be tried: none of the models answered. Try again in a while
Kullanım sınırı ya da bakiye doldu ({}) ~ The usage limit or credit is used up ({})
Kullanım sınırı ya da bakiye doldu ({}): {} ~ The usage limit or credit is used up ({}): {}
Sağlayıcıda geçici bir sorun var ({}) ~ The service has a temporary problem ({})
Sağlayıcıda geçici bir sorun var ({}): {} ~ The service has a temporary problem ({}): {}
Sağlayıcı isteği kabul etmedi ({}) ~ The service refused the request ({})
Sağlayıcı isteği kabul etmedi ({}): {} ~ The service refused the request ({}): {}
Model bu isteği yanıtlamayı reddetti ~ The model declined to answer this
Modelden boş cevap geldi; başka bir model dene ~ The model sent an empty answer; try another model
Google hesabı yeter; ücretsiz kullanım sınırı vardır. ~ A Google account is enough; there is a free allowance.
Tek anahtarla bütün şirketlerin modelleri. Hesaba bakiye yüklenir, bazı modeller ücretsizdir. ~ Models from every company with one key. You add credit to the account; some models are free.
ChatGPT Plus ya da Pro aboneliği burada geçmez: API ayrı bir hesaptır ve bakiye ister. ~ A ChatGPT Plus or Pro subscription does not work here: the API is a separate account and needs credit.
Claude Pro ya da Max aboneliği burada geçmez: API ayrı bir hesaptır ve bakiye ister. ~ A Claude Pro or Max subscription does not work here: the API is a separate account and needs credit.
Bilgisayarındaki OpenCode programı cevaplar; anahtarları kendisi tutar. ~ The OpenCode program on your computer answers and keeps its own keys.
Başka bir hizmet ~ Another service
Adresini yazarsın ~ You type its address
OpenAI biçimini konuşan her hizmet ya da ev ağındaki bir model olur. ~ Any service that speaks OpenAI's format, or a model on your home network.
Ücretsiz başlanabilenler ~ Free to start
Bakiye yüklenenler ~ You add credit
Bu bilgisayarda çalışanlar ~ Runs on this computer
Listede olmayanlar ~ Not in the list
Çeviri hizmeti ~ Translation service
Google hesabı yeter ~ A Google account is enough
Çok hızlı ~ Very fast
Kart istemez ~ No card needed
Deneme amaçlı ~ For trying out
Tek anahtarla hepsi ~ All with one key
Ücretsiz modeli de var ~ Has a free model too
Anahtarsız, ücretsiz ~ No key, free
Kendi anahtarlarıyla ~ With its own keys
Yalnız çeviri ~ Translation only
Türkçe ve İngilizce ~ Turkish and English
Açık modelleri çok hızlı çalıştırır. Ücretsiz planda günlük istek sayısı sınırlıdır. ~ Runs open models very fast. The free plan limits the number of requests a day.
Ücretsiz plan kart istemez, telefon doğrulaması ister. Bu planda yazdıkların modellerin eğitiminde kullanılabilir. ~ The free plan needs no card but asks to verify a phone number. On it, what you write may be used to train models.
NVIDIA hesabıyla birçok şirketin açık modeli. Ücretsiz erişim deneme amaçlıdır, sınırı modele göre değişir. ~ Open models from many companies with an NVIDIA account. The free access is for trying out, and its limits depend on the model.
Hesaba bakiye yüklenir. ~ You add credit to the account.
Hesaba bakiye yüklenir. Anahtar platform.kimi.ai'den alınmalı; platform.kimi.com'un anahtarı burada geçmez. ~ You add credit to the account. The key must come from platform.kimi.ai; one from platform.kimi.com does not work here.
Hesaba bakiye yüklenir; GLM-4.7-Flash modeli ücretsizdir. GLM Coding Plan aboneliği burada geçmez. ~ You add credit to the account; the GLM-4.7-Flash model is free. A GLM Coding Plan subscription does not work here.
Model bu bilgisayarda çalışır: anahtar istemez, ücretsizdir ve yazdıkların dışarı çıkmaz. Güçlü bir bilgisayar ister. ~ The model runs on this computer: no key, free, and what you write does not leave it. It needs a powerful computer.
Yalnız çeviri yapar. Ücretsiz API planına artık yeni kayıt alınmıyor; eski ücretsiz anahtarın varsa çalışır. Yeni hesapta Developer planının 1.000.000 harflik denemesi var. ~ It only translates. The free API plan takes no new sign-ups; an older free key still works. For a new account, the Developer plan has a trial of 1,000,000 characters.
Ollama'yı aç ve bir model indir ~ Open Ollama and download a model
Bir model indir, sonra Developer sayfasında “Start server”ı aç ~ Download a model, then turn on “Start server” on the Developer page
Programı indir ve kur. Kuruluysa bu adımı geç. ~ Download and install the program. Skip this if you have it.
“Bağla”ya bas ~ Press “Connect”
Bağlı ~ Connected
Bağlantıyı kaldır ~ Disconnect
Ollama bu bilgisayarda açık değil ~ Ollama is not running on this computer
LM Studio'nun sunucusu bu bilgisayarda açık değil ~ LM Studio's server is not running on this computer
Program açık ama içinde model yok. Önce programda bir model indir ~ The program is running but has no model. Download one in it first
DeepL bu dili bilmiyor ~ DeepL does not know this language
DeepL'den eksik cevap geldi ~ DeepL sent an incomplete answer
Sor ile aynı ~ Same as Ask
Cloudflare sunucum ~ My Cloudflare server
OpenCode bu bilgisayarda bulunamadı. Kurmak istemiyorsan listeden başka birini seç; onlar için program gerekmez. ~ OpenCode was not found on this computer. If you don't want to install it, pick another one from the list; those need no program.
OpenCode'u indir ~ Get OpenCode
Anahtar kayıtlı ~ Key saved
Anahtar sayfasını aç ve giriş yap ~ Open the key page and sign in
Sayfayı aç ~ Open the page
Yeni bir anahtar oluştur ve kopyala ~ Make a new key and copy it
Buraya yapıştır ~ Paste it here
Adres, örneğin http://localhost:11434/v1 ~ Address, for example http://localhost:11434/v1
API anahtarı (istemiyorsa boş bırak) ~ API key (leave empty if it needs none)
Deneniyor… ~ Trying…
Bağla ~ Connect
Model seç ~ Choose a model
Kim cevaplasın ~ Who answers
Bir yapay zeka seç ~ Choose an AI
Kim çevirsin ~ Who translates
Sor'u aç ~ Open Ask
Çeviriyi aç ~ Open translation
Sor bölümünde seçtiğin yapay zeka ve model çevirir. ~ The AI and model you chose under Ask translate.
Türkçe ve İngilizceyi kendi sunucun çevirir; diğer dilleri Sor'daki yapay zeka. ~ Your own server translates Turkish and English; the AI under Ask does the other languages.
Sunucun daha kurulu değil: aşağıdan kur ya da başka birini seç. ~ Your server is not set up yet: set it up below or choose another.
Anahtarlar bu bilgisayarda, Windows'un kimlik kasasında durur ve yalnız kendi hizmetine gönderilir. Kullanım ücretini o hizmet senden alır. ~ Keys stay on this computer, in Windows' credential store, and are sent only to their own service. That service charges you for the use.
Paylaşım sunucun (Cloudflare) ~ Your sharing server (Cloudflare)
Ekran görüntüsü ve dosyalara bağlantı almak içindir. Dosyalar senin Cloudflare hesabında durur; Sor ve çeviri bunsuz da çalışır. ~ For getting links to screenshots and files. The files stay in your Cloudflare account; Ask and translation work without it.
Kurulu ~ Set up
Yeniden kur ~ Set up again
Kurulumu başlat ~ Start the setup
Hazır. Ekran görüntüsünde ve panoda “Bağlantı al” artık çalışır. ~ Ready. “Get link” now works on screenshots and in the clipboard.
Kuruldu. Yeni adresin açılması birkaç dakika sürebilir. ~ Done. The new address can take a few minutes to open.
Ücretsiz bir Cloudflare hesabı aç. Hesabın varsa bu adımı geç. ~ Open a free Cloudflare account. Skip this if you have one.
Hesap aç ~ Open an account
R2 depolamayı etkinleştir. Kart ister; ayda 10 GB'a kadar depolama ücretsizdir. ~ Turn on R2 storage. It asks for a card; up to 10 GB of storage a month is free.
R2'yi aç ~ Turn on R2
Anahtar oluştur. İzinler hazır gelir: “Continue to summary”, sonra “Create Token” de ve çıkan anahtarı kopyala. ~ Make a token. The permissions are filled in: press “Continue to summary”, then “Create Token”, and copy the token it shows.
Anahtar oluştur ~ Make a token
Buraya yapıştır; gerisini Portik kurar. ~ Paste it here; Portik sets up the rest.
Cloudflare anahtarı ~ Cloudflare token
Bir iki dakika sürebilir, pencereyi kapatma. ~ This can take a minute or two; keep the window open.
Hangi hesaba kurulsun? ~ Which account should it go in?
Anahtar yalnız kurulumda kullanılır, kaydedilmez; sonra Cloudflare'den silebilirsin. Aynı sunucuyu başka bir bilgisayarda kurduysan orada da yeniden kurman gerekir. ~ The token is used only for the setup and is not saved; you can delete it in Cloudflare afterwards. If you set up the same server on another computer, it has to be set up again there.
R2 bu hesapta açık değil: 2. adımdaki düğmeyle aç, sonra tekrar dene ~ R2 is not turned on in this account: turn it on with the button in step 2, then try again
Cloudflare'e ulaşılamadı: {} ~ Could not reach Cloudflare: {}
Cloudflare anahtarı kabul etmedi: tam kopyalandığını denetle ~ Cloudflare did not accept the token: check that all of it was copied
Anahtarın izinleri eksik: 3. adımdaki düğmeyle yenisini oluştur ~ The token lacks permissions: make a new one with the button in step 3
Anahtar üretilemedi ~ Could not make a key
Yazıya dökme ~ Transcript
Kaydı yazıya dök ~ Transcribe a recording
Sesten yazı ve özet ~ Speech to text and summary
Yazıya dök ~ Transcribe
Kaydın sesini yazıya dök ~ Turn the recording's speech into text
Hangi kaydı yazıya dökelim? ~ Which recording shall we transcribe?
Video ya da ses dosyası. Buraya bırak ya da seç. ~ A video or sound file. Drop it here or choose it.
Sen Başlat'a basmadan hiçbir yere bir şey gönderilmez. ~ Nothing is sent anywhere before you press Start.
Başka dosya ~ Another file
Hizmet ~ Service
Başlat'a basınca kaydın sesi {} hizmetine gönderilir. Görüntü gönderilmez. ~ When you press Start, the recording's sound is sent to {}. The picture is not sent.
Devam et'e basınca kalan ses {} hizmetine gönderilir. Görüntü gönderilmez. ~ When you press Resume, the rest of the sound is sent to {}. The picture is not sent.
Ücretsiz planda gönderdiklerin hizmetin geliştirilmesinde kullanılabilir. ~ On a free plan, what you send may be used to improve the service.
Yazıya dökmek için kendi yapay zeka anahtarın gerekir: Gemini, Groq, Mistral, OpenAI ya da OpenRouter. ~ Transcribing needs your own AI key: Gemini, Groq, Mistral, OpenAI or OpenRouter.
Yazıya dökülüyor… %{} ~ Transcribing… {}%
Özetleniyor… ~ Summarising…
Özeti {} yazar: yazı oraya gönderilir. ~ {} writes the summary: the text is sent there.
Özet için Ayarlar › Sor ve çeviri'den bir yapay zeka seç. ~ For a summary, choose an AI in Settings › Ask & translate.
Kaydet (.txt) ~ Save (.txt)
Özetle ~ Summarise
Yeniden dene ~ Try again
Başlat ~ Start
En çok 3 saatlik dosya yazıya dökülür ~ Files of at most 3 hours can be transcribed
Bu dosya okunamadı ~ This file could not be read
Kayıtta konuşma duyulmadı ~ No speech was heard in the recording
Hizmet beklenmedik bir cevap verdi ~ The service gave an unexpected answer
Özetlenecek yazı boş ya da çok uzun ~ The text to summarise is empty or too long
Dönüştürücü ~ Converter
Resim, PDF, video, ses, belge ~ Pictures, PDF, video, sound, documents
Ne dönüştürelim? ~ What shall we convert?
Resim, PDF, video, ses ya da belge. Dosyaları buraya bırak ya da seç. ~ A picture, PDF, video, sound or document. Drop files here or choose them.
Her şey bu bilgisayarda yapılır, asıl dosya değişmez. ~ Everything is done on this computer, and the original stays as it is.
Dosya ekle ~ Add files
Resimler ~ Pictures
Videolar ~ Videos
Sesler ~ Sound
Belgeler ~ Documents
Tablolar ~ Spreadsheets
Sunumlar ~ Presentations
Yazılar ~ Text
Diğer dosyalar ~ Other files
Tam boyut ~ Full size
Orta boy ~ Medium
Küçük boy ~ Small
Biçim ~ Format
Hepsini tek PDF yap ~ Put them all in one PDF
En çok ilk 60 saniye alınır ~ At most the first 60 seconds are used
Yalnız ilk sayfa yazılır ~ Only the first sheet is written
Her sayfa ayrı resim olur; birden çok sayfa kendi klasörüne girer ~ Every page becomes a picture; several pages go into a folder of their own
Yazılar aktarılır, sayfa düzeni biraz değişebilir ~ The text is carried over, the page layout may change a little
Listeden çıkar ~ Remove from the list
Dosya artık yerinde değil ~ The file is no longer there
Durduruldu ~ Stopped
Bu dosya türü dönüştürülemiyor ~ This kind of file can't be converted
Bu dosya o biçime dönüştürülemiyor ~ This file can't become that format
Video ve sesler için indirme yöneticisi kurulu olmalı ~ Video and sound need the download manager
İndirme yöneticisini kur ~ Install the download manager
Dosya, video ve torrent indirmek için bir kez kurulur. ~ Installed once, to download files, videos and torrents.
Yaklaşık 40 MB iner, diskte 80 MB yer tutar. ~ About 40 MB to download, 80 MB on disk.
Mister Download Manager, açık kaynak. Kendi GitHub sayfasından iner ve doğrulanır. ~ Mister Download Manager, open source. It comes from its own GitHub page and is verified.
İndir ve kur ~ Download and install
İndiriliyor… %{} ~ Downloading… {}%
İndirme yöneticisi indirilemedi: {} ~ Could not download the download manager: {}
İnen dosya beklenen dosya değil, kurulmadı ~ The downloaded file is not the expected one, so it was not installed
İndirme yöneticisi açılamadı, antivirüs engellemiş olabilir ~ The download manager could not be unpacked, an antivirus may have blocked it
İndirme yöneticisi yerine konamadı, yeniden dene ~ The download manager could not be put in place, try again
Video ve ses aracı açılamadı ~ The video and sound tool could not be unpacked
Bunun için Word ya da LibreOffice kurulu olmalı ~ This needs Word or LibreOffice installed
Bunun için Excel ya da LibreOffice kurulu olmalı ~ This needs Excel or LibreOffice installed
Bunun için PowerPoint ya da LibreOffice kurulu olmalı ~ This needs PowerPoint or LibreOffice installed
Bunun için Microsoft Edge kurulu olmalı ~ This needs Microsoft Edge installed
Bu dönüştürme için gereken program bulunamadı ~ The program this conversion needs was not found
Çok uzun sürdü, durduruldu ~ It took too long and was stopped
Sonuç boş çıktı ~ The result came out empty
Dosya okunamadı ~ The file could not be read
Dosya yolu okunamadı ~ The file's path could not be read
Bu dosyada ses yok ~ This file has no sound
Bu dosyada görüntü yok ~ This file has no picture
Windows bu dosyayı açamıyor ~ Windows can't open this file
PDF açılamadı; bozuk ya da parolalı olabilir ~ The PDF could not be opened; it may be damaged or have a password
LibreOffice bu dosyayı açamadı ~ LibreOffice could not open this file
Microsoft Edge PDF'i yazamadı ~ Microsoft Edge could not write the PDF
{}: Windows bu resmi açamıyor. Microsoft Store'dan HEIF, HEVC ya da AV1 uzantısı gerekebilir ~ {}: Windows can't open this picture. It may need the HEIF, HEVC or AV1 extension from the Microsoft Store
Sözleri Türkçeye çevir ~ Translate the lyrics into Turkish
Sözleri çevir ~ Translate lyrics
Sözleri aç ~ Open lyrics
“{}” klasörüne taşı ~ Move to “{}”
Yalnız ses ~ Audio only
En uyumlu ~ Most compatible
{}. akış ~ Stream {}
{} saatinde başlayacak · ~ Starts at {} ·
{} dosya · {} indir ~ Download {} files · {}
dosya ~ files
indir ~ download
/sn ~ /s
%{} · 30 saniyedir %90'ın üzerinde ~ {}% · above 90% for 30 seconds
Yalnızca kaç kez basıldığı sayılır; sıra ve yazılan metin kaydedilmez. ~ Only how often each key is pressed is counted; the order and what you type are not saved.
{} tuş ~ {} keys
{} · {} kaldı ~ {} · {} left
{} gün kaldı ~ {} days left
{} saat kaldı ~ {} hours left
Tıkla, yeni tuşlara bas ~ Click and press the new keys
Alınamadı ~ Could not capture
Başlamadı ~ Did not start
Okunuyor… ~ Reading…
Algıla ~ Detect
Türkçe ~ Turkish
İngilizce ~ English
Almanca ~ German
Fransızca ~ French
İspanyolca ~ Spanish
İtalyanca ~ Italian
Rusça ~ Russian
Arapça ~ Arabic
Japonca ~ Japanese
Korece ~ Korean
Çince ~ Chinese
Portekizce ~ Portuguese
Felemenkçe ~ Dutch
Lehçe ~ Polish
İsveççe ~ Swedish
Yunanca ~ Greek
Ukraynaca ~ Ukrainian
Farsça ~ Persian
Hintçe ~ Hindi
Endonezce ~ Indonesian
Azerice ~ Azerbaijani
Kürtçe ~ Kurdish
Sor (Alt+Shift+A) ~ Ask (Alt+Shift+A)
Dilleri değiştir ~ Swap languages
Sohbeti temizle ~ Clear the conversation
Çeviri (Alt+Shift+Y) ~ Translation (Alt+Shift+Y)
Bu sayfada ( ~ On this page (
Kamera ~ Camera
Mikrofon ~ Microphone
Konum ~ Location
Her saniye ~ Every second
Her dakika ~ Every minute
saniye: {} ~ second: {}
dakika: {} ~ minute: {}
saat: {} ~ hour: {}
gün: {} ~ day: {}
ay: {} ~ month: {}
haftanın günü: {} ~ weekday: {}
hepsi ~ all
{} adımda bir ~ every {}
5 ya da 6 bölüm olmalı ~ It needs 5 or 6 parts
Geçersiz değer: {} ~ Invalid value: {}
Geçersiz aralık: {} ~ Invalid range: {}
JWT üç bölümden oluşur ~ A JWT has three parts
Kullanılacak karakter kalmadı ~ No characters are left to use
Her programda seç, çevir ~ Select and translate in any program
Uygulama, hesap, birim ara ~ Search apps, sums, units
Temiz: {} motorun hiçbiri bir şey bulmadı ~ Clean: none of the {} engines found anything
rastgele sayı üretilemedi ~ Could not make a random number
Dosya seçilmedi ~ No file was chosen
Dosya İndirilenler klasörüne taşınamadı; Portik'in video klasöründe duruyor ~ The file could not be moved to Downloads; it is still in Portik's video folder
Bu bir video adresi değil ~ This is not a video address
Parola yalnızca aynı sitedeki adreslerle kullanılabilir ~ The password can only be used with addresses on the same site
bilinmeyen işlem ~ unknown action
Bağlantı kurulamadı ~ Could not connect
Yazı kopyalandı ~ Text copied
Cumhuriyet Bayramı ~ Republic Day
Yılbaşı ~ New Year's Day
Ulusal Egemenlik ve Çocuk Bayramı ~ National Sovereignty and Children's Day
Emek ve Dayanışma Günü ~ Labour and Solidarity Day
Atatürk'ü Anma, Gençlik ve Spor Bayramı ~ Commemoration of Atatürk, Youth and Sports Day
Demokrasi ve Millî Birlik Günü ~ Democracy and National Unity Day
Zafer Bayramı ~ Victory Day
Arife (öğleden sonra): Cumhuriyet Bayramı ~ Eve (afternoon): Republic Day
Ramazan Bayramı ~ Eid al-Fitr
Kurban Bayramı ~ Eid al-Adha
Arife (öğleden sonra): {} ~ Eve (afternoon): {}
Ramazan Bayramı {}. gün ~ Eid al-Fitr, day {}
Kurban Bayramı {}. gün ~ Eid al-Adha, day {}
İnternet hızı ~ Internet speed
İnternet hız testi ~ Internet speed test
Testi başlat ~ Start the test
Yükleme ~ Upload
Gecikme ~ Latency
Sunucu: ~ Server:
Kabul ediyorum ~ I agree
M-Lab gizlilik ilkesi ~ M-Lab privacy policy
Portik gizlilik notu ~ Portik privacy note
Ölçüm, açık bir internet ölçüm servisi olan M-Lab'in en yakın sunucusuyla yapılır. M-Lab her testin IP adresini, tarihini ve sonucunu herkese açık veri olarak kalıcı yayımlar. Bunu kabul etmiyorsan testi başlatma. ~ The test uses the nearest server of M-Lab, an open internet measurement service. M-Lab publishes the IP address, time and result of every test as open data, for good. If you don't accept that, don't start the test.
Hızlı bir bağlantıda bir test birkaç yüz MB, gigabit hızında 1 GB'tan fazla veri kullanabilir. ~ On a fast connection one test can use a few hundred MB of data, over 1 GB at gigabit speed.
Ölçüm M-Lab ile yapılır; sonuçlar IP adresinle birlikte herkese açık yayımlanır. Test hızlı bağlantıda birkaç yüz MB, gigabit hızında 1 GB'tan fazla veri kullanabilir. ~ Measured with M-Lab; results are published openly with your IP address. On a fast connection a test can use a few hundred MB of data, over 1 GB at gigabit speed.
Ölçüm yarıda kaldı ~ The test was cut short
Ölçüm sunucusuna bağlanılamadı ~ Could not connect to the test server
Ölçüm sunucusu bulunamadı ~ No test server found
Ölçüm sunucuları bu bağlantı için dolu; biraz sonra yeniden dene ~ The test servers are busy for this connection; try again later
İnternet bağlantısı yok ya da ölçüm sunucusuna ulaşılamıyor ~ No internet connection, or the test server can't be reached
Disk haritası ~ Disk map
Kopya dosyalar ~ Duplicate files
Harita ~ Map
Kopyalar ~ Copies
Windows'un ya da programların klasörü; buradan silinmez ~ A folder of Windows or of programs; it can't be removed here
{} öğe, {} ~ {} item(s), {}
Taşınıyor… ~ Moving…
Geri dönüşüm kutusuna taşı ~ Move to Recycle Bin
{} öğe geri dönüşüm kutusuna taşındı ({}). Yer, kutu boşaltılınca açılır. ~ {} item(s) moved to the Recycle Bin ({}). The space is freed when the bin is emptied.
{} öğe daha ~ {} more
Taranıyor… ~ Scanning…
{} dosya ~ {} files
Bir sürücü ya da klasör seç; neyin ne kadar yer kapladığını görürsün. Silmek istediklerin geri dönüşüm kutusuna taşınır, yer kutu boşaltılınca açılır. Windows'un ve programların klasörleri buradan silinmez. ~ Pick a drive or a folder to see what takes up how much. What you remove is moved to the Recycle Bin, and the space is freed when the bin is emptied. Windows and program folders can't be removed here.
Yerel disk ~ Local disk
{} boş / {} ~ {} free of {}
Klasör seç… ~ Choose folder…
Klasör yolu ~ Folder path
Yeniden tara ~ Scan again
Başka disk ~ Another disk
{} klasör okunamadı; boyutları toplamda yok. ~ {} folder(s) could not be read; not counted in the total.
Bu klasör boş. ~ This folder is empty.
Dosyalar listeleniyor… ~ Listing files…
Dosyalar karşılaştırılıyor… ~ Comparing files…
İçeriği birebir aynı olan dosyaları bulur. Seçtiklerin geri dönüşüm kutusuna taşınır, yer kutu boşaltılınca açılır; her gruptan en az bir kopya kalır. Windows ve program klasörlerine bakılmaz. Oyun ve proje klasörlerindeki kopyalar gerekli olabilir, işaretlemeden önce bak. ~ Finds files with exactly the same content. What you pick is moved to the Recycle Bin and the space is freed when the bin is emptied; at least one copy of each group stays. Windows and program folders are not searched. Copies in game and project folders may be needed, so look before you tick them.
Nerede ~ Where
Kullanıcı klasörüm ~ My user folder
En küçük boyut ~ Smallest size
Kopyaları bul ~ Find duplicates
Kopya dosya bulunamadı. ~ No duplicate files found.
Boşaltılabilecek toplam: ~ Can be freed in total:
En eskisi kalsın, diğerlerini işaretle ~ Keep the oldest, tick the others
Seçimi temizle ~ Clear selection
{} kopya · her biri {} ~ {} copies · {} each
En az bir kopya kalmalı ~ At least one copy has to stay
{} grup daha var; en çok yer kaplayanlar gösteriliyor. ~ {} more group(s) not shown; these take up the most.
Geri dönüşüm kutusunda yer kalmadı, önce kutuyu boşalt ~ The Recycle Bin is full, empty it first
Windows aynı dosyayı birkaç klasörde gösterdiğinden toplam, diskteki dolu yerden fazla çıkabilir. ~ Windows shows the same file in several folders, so the total can be more than what is used on the disk.
Geri dönüşüm kutusuna sığmıyor ya da bu diskte kutu yok ~ Too big for the Recycle Bin, or this disk has none
Dosya kullanımda ya da izin yok ~ The file is in use, or access is denied
Artık yerinde değil ~ No longer there
Korunan klasör ~ Protected folder
Ağ klasörleri taranamaz ~ Network folders can't be scanned
Klasör bulunamadı ~ Folder not found
Klasör okunamadı ~ The folder could not be read
Her gruptan en az bir kopya kalmalı ~ At least one copy of each group has to stay
Disk sağlığı ~ Disk health
Sağlık ~ Health
İyi ~ Good
Dikkat ~ Watch
Riskli ~ At risk
Bilinmiyor ~ Unknown
Disk kendisi arıza uyarısı veriyor. Önemli dosyalarını hemen yedekle. ~ The disk itself warns that it is failing. Back up your important files now.
Disk güvenilirliğinin düştüğünü bildiriyor. Önemli dosyalarını yedekle. ~ The disk reports that it has become less reliable. Back up your important files.
Disk salt okunur duruma geçmiş, artık üstüne yazılamıyor. ~ The disk has turned read only; nothing can be written to it.
Diskin elektrik kesintisine karşı yedeği arızalı. ~ The disk's protection against power loss has failed.
Arızalanan bölümlerin yerine geçecek yedek alan tükeniyor. ~ The spare room that replaces failed cells is running out.
Disk, yazma ömrünün sonuna yaklaşıyor. ~ The disk is near the end of its rated writes.
Disk fazla ısınmış. ~ The disk is too hot.
Disk, okuma ya da yazma hatası kaydetmiş. ~ The disk has recorded read or write errors.
Arıza uyarısı yok. Bu disk daha fazla ayrıntı vermiyor. ~ No failure warning. This disk tells nothing more.
Bu diskin sağlık bilgisi okunamıyor. USB kutuları ve bazı diskler bunu yönetici izni olmadan vermez. ~ This disk's health can't be read. USB cases and some disks do not give it without administrator rights.
Kalan ömür ~ Life left
Sıcaklık ~ Temperature
Çalışma (saat) ~ Hours powered on
Toplam yazılan ~ Written in total
Açılış sayısı ~ Power cycles
Beklenmedik kapanma ~ Unexpected shutdowns
Ortam hatası ~ Media errors
Yedek alan ~ Spare room
Hiçbir şeyi değiştirmez; yalnız disklerin kendi bildirdiklerini gösterir. ~ Changes nothing; shows only what the disks report about themselves.
Disk bulunamadı. ~ No disk found.
Okunuyor… ~ Reading…
Bulunamadı: {} ~ Not found: {}
Ses aygıtı bağlı değil: {} (ses değiştirilmedi) ~ Sound device not connected: {} (sound left as it is)
Ses ayarlanamadı ~ Could not set the sound
Pencere düzeni bulunamadı: {} ~ Window layout not found: {}
programlar zaten açık ~ programs are already open
{} program açılıyor ~ opening {} program(s)
pencereler yerleşiyor ~ placing windows
ses çıkışı: {} ~ sound output: {}
Ayarlanacak bir şey yok ~ Nothing to set
Mod ~ Mode
Video ve ses ~ Video and sound
Film ~ Movie
Gecikme {} ms ~ Latency {} ms
Disk ~ Disk
`;

const exact = new Map<string, string>();
const patterns: [RegExp, string][] = [];
for (const line of PAIRS.split("\n")) {
  const at = line.indexOf(" ~ ");
  if (at < 0) continue;
  const from = line.slice(0, at);
  exact.set(from, line.slice(at + 3));
  if (from.includes("{}")) {
    const source = from.split("{}").map((part) => part.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&")).join("(.+?)");
    patterns.push([new RegExp(`^${source}$`, "s"), from]);
  }
}
// The most specific pattern wins.
patterns.sort((a, b) => b[0].source.length - a[0].source.length);

type Words = Record<string, string> | undefined;

function convert(text: string, words: Words, depth: number): string {
  const trimmed = text.trim();
  if (!trimmed) return text;
  const pick = (key: string) => words?.[key] ?? exact.get(key)!;
  let out = trimmed.includes("{}") || !exact.has(trimmed) ? undefined : pick(trimmed);
  if (out === undefined && depth < 2) {
    for (const [regex, key] of patterns) {
      const m = regex.exec(trimmed);
      if (!m) continue;
      out = pick(key).split("{}").reduce((all, part, i) => all + (i ? convert(m[i], words, depth + 1) : "") + part, "");
      break;
    }
    // Lines put together from several messages: "dakika: 5 · saat: hepsi".
    if (out === undefined && trimmed.includes(" · ")) out = trimmed.split(" · ").map((part) => convert(part, words, depth + 1)).join(" · ");
  }
  // Speeds and percentages (%62) sit inside longer lines.
  return (out === undefined ? text : text.replace(trimmed, () => out)).replace(/([KMG]?B)\/sn\b/g, "$1/s").replace(/(?<![\w%/=&?])%(\d+(?:[.,]\d+)?)(?!\w)/g, "$1%");
}

export const english = (text: string) => convert(text, undefined, 0);

/** A Turkish line in the language on screen, for what doesn't pass through the page. */
export function shown(text: string): string {
  const lang = uiLanguage();
  return lang === "tr" ? text : convert(text, screenWords(lang), 0);
}

const ATTRIBUTES = ["title", "placeholder", "aria-label", "alt"];

const now = () => `${uiLanguage()}:${screenWords(uiLanguage()) ? 1 : 0}`;
let current = now();
/** What each swapped text or attribute was before and after, so another language can start from the Turkish. */
const swapped = new WeakMap<Node, Map<string, [string, string]>>();

/** Most windows are laid out left to right: the isolate makes an Arabic sentence still read from the right. */
export const fromRight = (text: string) => (uiLanguage() === "ar" && /\p{Script=Arabic}/u.test(text) ? `\u2067${text}\u2069` : text);

function swap(node: Node, slot: string, value: string): string {
  let slots = swapped.get(node);
  const seen = slots?.get(slot);
  const original = seen && seen[1] === value ? seen[0] : value;
  let next = shown(original);
  if (next !== original) next = fromRight(next);
  if (next !== original) {
    if (!slots) swapped.set(node, (slots = new Map()));
    slots.set(slot, [original, next]);
  } else slots?.delete(slot);
  return next;
}

function translate(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    // What the user typed or copied is theirs.
    if (node.parentElement?.closest("textarea, [contenteditable], [data-user-text]")) return;
    const next = swap(node, "", node.nodeValue ?? "");
    if (next !== node.nodeValue) node.nodeValue = next;
    return;
  }
  if (!(node instanceof Element)) return;
  for (const name of ATTRIBUTES) {
    const value = node.getAttribute(name);
    if (value === null) continue;
    const next = swap(node, name, value);
    if (next !== value) node.setAttribute(name, next);
  }
  node.childNodes.forEach(translate);
}

/** Windows are kept alive, so what is already on screen has to follow a change of language. */
function followLanguage() {
  if (current === now()) return;
  current = now();
  translate(document.documentElement);
}

onLanguageChange(followLanguage);

new MutationObserver((changes) => {
  followLanguage();
  if (uiLanguage() === "tr") return;
  for (const change of changes) {
    if (change.type === "childList") change.addedNodes.forEach(translate);
    else translate(change.target);
  }
}).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
translate(document.documentElement);
