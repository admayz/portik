<div align="center">

<img src="docs/logo.png" width="112" alt="Portik" />

# Portik

**Windows için çentik ve dock. Pano geçmişi, hızlı arama, çizimli ekran görüntüsü, widget'lar ve sistem asistanı.**

**Türkçe** · [English](README.en.md)

<img src="docs/screenshots/desktop.jpg" width="860" alt="Portik: açık çentik ve dock" />

</div>

Portik, [kua8/Nectar](https://github.com/kua8/Nectar) projesinin (1.14.0) üzerine kurulu kişisel bir sürümdür. Aşağıdaki "Bu sürümde eklenenler" bölümü Portik'e özeldir.

## Ekranlar

<table>
<tr>
<td align="center" width="50%"><img src="docs/screenshots/settings.png" alt="Araçlar ve ayarlar" /><br /><sub>Araçlar ve ayarlar</sub></td>
<td align="center" width="50%"><img src="docs/screenshots/downloads.png" alt="İndirmeler" /><br /><sub>İndirmeler</sub></td>
</tr>
<tr>
<td align="center" width="50%"><img src="docs/screenshots/clipboard.png" alt="Pano geçmişi" /><br /><sub>Pano geçmişi</sub></td>
<td align="center" width="50%"><img src="docs/screenshots/search.png" alt="Hızlı arama" /><br /><sub>Hızlı arama</sub></td>
</tr>
<tr>
<td align="center" width="50%"><img src="docs/screenshots/assistant.png" alt="Sistem asistanı" /><br /><sub>Sistem asistanı</sub></td>
<td align="center" width="50%"><img src="docs/screenshots/graphs.png" alt="Sistem grafikleri" /><br /><sub>Sistem grafikleri</sub></td>
</tr>
<tr>
<td align="center" width="50%"><img src="docs/screenshots/calendar.png" alt="Takvim" /><br /><sub>Takvim</sub></td>
<td align="center" width="50%"><img src="docs/screenshots/translate.png" alt="Çeviri" /><br /><sub>Çeviri</sub></td>
</tr>
</table>

### Widget'lar

<p>
<img src="docs/screenshots/widget-weather.png" width="270" alt="Widget'lar weather" />
<img src="docs/screenshots/widget-system.png" width="270" alt="Widget'lar system" />
<img src="docs/screenshots/widget-music.png" width="270" alt="Widget'lar music" />
<img src="docs/screenshots/widget-calendar.png" width="270" alt="Widget'lar calendar" />
<img src="docs/screenshots/widget-todo.png" width="270" alt="Widget'lar todo" />
</p>

## Kısayollar

| Kısayol | Ne yapar |
| --- | --- |
| `Shift` + `Alt` + `Boşluk` | Hızlı arama (`Alt` + `Boşluk` boştaysa o da olur) |
| `Alt` + `"` (1'in solundaki tuş) | Pano geçmişi |
| `Alt` + `Shift` + `S` veya `PrtSc` | Ekran görüntüsü |
| `Alt` + `Shift` + `C` | Renk seçici |
| `Alt` + `Shift` + `T` | Ekrandan çeviri |
| `Alt` + `Shift` + `D` | Seçili yazıyı çevir |
| `Alt` + `Shift` + `V` | Ekran kaydı (tekrar basınca durur) |
| `Alt` + `Shift` + `I` | İndirmeler |
| Dock simgesinde orta tık | Açık uygulamayı kapatır |
| Dock boşluğunda orta tık | Sesi kapatır/açar |

> `PrtSc` başka bir programda (Ekran Alıntısı Aracı, Lightshot) kalabilir. O zaman `Alt` + `Shift` + `S` kullanın, ya da Lightshot'ı kapatıp Windows Ayarları › Erişilebilirlik › Klavye bölümünden "Ekran Alıntısı için Print Screen tuşu"nu kapatın.

## Bu sürümde eklenenler

### 🔍 Hızlı arama
Tek kutudan:
- uygulama açma (çok kullandıklarınız önce gelir),
- hesap: `12*(3+1)`, `200*18%`,
- birim: `10 km mil`, `100 c f`, `5 gb mb`,
- kur: `100 dolar`, `50 euro usd`,
- pano geçmişinden bulup yapıştırma,
- zamanlayıcı ve hatırlatıcı: `10 dk çay`, `1 saat 30 dk mola`, `17:30 toplantı`. Geri sayım çentikte görünür; iptal için "zamanlayıcı" yazın,
- hazır metinler: yazıyı kopyalayıp `+adres` ile saklayın, `adres` yazıp Enter ile yapıştırın, `-adres` ile silin,
- QR kod: `qr` ve ardından yazı ya da bağlantı,
- çentikte kartlar: indirme bitti (aç / klasörde göster), mikrofon kullanımı, Caps Lock açık/kapalı,
- site açma ve web'de arama.

### 📋 Pano geçmişi
- Yazı, bağlantı, renk, resim ve dosya; her tür ayrı görünür.
- Resimlerin içindeki yazıda arama (OCR).
- Sabitleme, klasörler, çoklu seçip yapıştırma.
- Renk dönüştürme (HEX, RGB, HSL) ve yazı işlemleri (`Ctrl` + `K` ya da sağ tık).
- Kayıtlar diskte şifreli (Windows DPAPI). Parola yöneticilerinin "kaydetme" işaretine uyulur, istediğinizde duraklatılır.
- Sabitlenmemiş ve klasörsüz kayıtlar 30 gün sonra silinir.

### ✂️ Ekran görüntüsü
Alanı seçin, işaretleyin, kopyalayın ya da kaydedin.
- Kalem, çizgi, ok, kutu, vurgulayıcı, yazı, numaralı adım, bulanıklaştırma.
- Alttaki **Numara** düğmesi ekranın tamamını seçip numaralandırmaya başlar. Araç çubuğu sürüklenip taşınabilir.
- Numaralı adımın şekli (daire, kare, baklava, iğne), rengi ve boyutu ayarlanır.
- **Yazıyı kopyala:** seçilen alandaki yazıyı okur (OCR).
- **QR kodu oku:** seçilen alandaki kodu panoya kopyalar. Bağlantıların QR kodu panodan (`Ctrl` + `K`) ve Paylaşımlar listesinden gösterilir; çift tıkla kapanır.
- **Ekrana iğnele:** parça, her şeyin üstünde yüzen küçük bir pencere olur. Sürükleyin, çift tıkla ya da `Esc` ile kapatın.
- **Bağlantı al:** görüntüyü kendi alan adına yükler (1 gün, 7 gün ya da silene kadar), bağlantı panoya gelir. Silmek için bağlantıyı hızlı aramaya yapıştırın. Kurulum aşağıda.
- `Enter` kopyalar, `Ctrl` + `S` `Resimler\Screenshots` içine kaydeder, `Ctrl` + `Z` geri alır, `Esc` kapatır.
- Kopyalanan görüntü pano geçmişine de düşer.

### 🎬 Ekran kaydı
`Alt` + `Shift` + `V`: alanı seçin, kayıt başlar (ya da ekran görüntüsü araç çubuğundaki kamera düğmesi). Aynı kısayol veya **Durdur** ile biter. Video `Videolar\Nectar` içine MP4 olarak kaydedilir; çıkan küçük pencereden 1 ya da 7 günlük bağlantı alınır. **Ses kaydedilmez**, en fazla 5 dakika.

### ⬇️ İndirmeler
`Alt` + `Shift` + `I` (ya da aramada "indirmeler"): bağlantı ya da magnet yapıştırın, `.torrent` dosyası ekleyin. Liste ilerlemeyi ve hızı gösterir; duraklat, devam et, klasörde göster, listeden kaldır. İndirme sürerken çentiğin altında ince bir çizgi görünür, bitince kart çıkar. Dosyalar İndirilenler klasörüne gelir.

Motor olarak GPL-3.0 lisanslı [Mister Download Manager](https://github.com/anefzaoui/misterdownloadmanager) pencere açmadan çalışır (`mdm` klasörü, Portik'in yanında). Yalnız bu bilgisayardan erişilir; iş bitince kendiliğinden kapanır.

**Pencerede neler var**

- **Ekleme:** bağlantı, video, magnet ya da `.torrent`. Aynı dosyanın yedek adresleri için `adres | yedek | yedek` yaz.
- **Link yakala:** bir sayfayı ya da metni tarar, seçtiğin dosyaları indirir. Aynı ekrandan resim galerisi de indirilir (gallery-dl ilk seferde senin onayınla kurulur).
- **Torrent:** `.torrent` ve magnet için inmeden önce dosya seçimi. Klasörde aynı adlı dosyalar varsa numaralı yeni klasöre iner. İnmeye başlamış torrent'in seçimi değiştirilemez.
- **Video:** kalite, MP3, altyazı (videonun içine gömülür), bölümlere ayırma.
- **Oynatma listesi:** liste adresini yapıştır, videoları ve kaliteyi seç; kendi klasörüne iner. Videolar da kuyruğa, zamanlayıcıya, hız sınırına (ortalama olarak) ve parça sayısına uyar. Portik kapanırsa yarım video listeye döner ve baştan iner.
- **Kopyalanan bağlantı, arşiv, doğrulama:** (ayarlardan) kopyalanan dosya/video/magnet bağlantısı pencerede bekler, inen arşivler yanındaki klasöre açılır. Biten dosyada SHA-256 karşılaştırılır ve VirusTotal'da aranır (yalnızca kod gider, dosya yüklenmez).
- **Şifreli site ve proxy:** ekleme kutusundaki kilit ile kullanıcı adı/şifre (tarayıcının kendi giriş kutusunu açan siteler için; motor bunu indirmeyle birlikte saklar). Proxy yalnızca HTTP.
- **Liste:** bağlantı ya da `.torrent` sürükleyip bırak, ara, bitenleri temizle, çift tıkla aç. Disk yetmeyecekse indirme durur ve uyarır; aynı adres ikinci kez eklenirse sorar.
- **İnerken:** video dosyasının inmiş baş kısmını izle, tek bir indirmeye başlama saati ver.
- **Otomatik VirusTotal:** kendi API anahtarını girersen biten dosyaların SHA-256 kodu sorulur; dosya gönderilmez.
- **Kuyruk:** aynı anda inen sayısı, sıra değiştirme, zamanlayıcı (uyandırma dahil), bitince uyku ya da kapatma. Zamanlayıcı tarayıcı eklentisinden gelenleri de bekletir.
- **Telefondan erişim:** fiş düğmesinin altındaki anahtar motoru ev ağına açar; telefon eşleştirme koduyla bağlanır. Ev dışından erişim için Tailscale gibi bir VPN kullan, modemde port açma.
- **Ayarlar:** parça sayısı, hız sınırı, türüne göre klasörleme, siteye özel kurallar, istatistik. Debrid hesapları motorun kendi penceresinde (Options → Accounts) eklenir.

Sunucunun ve torrent eşlerinin ülkesi, veri klasöründeki `mdm\countries.bin` tablosundan bulunur (yoksa ülke gösterilmez): [IP Geolocation by DB-IP](https://db-ip.com), CC BY 4.0.

### 🎨 Renk seçici
`Alt` + `Shift` + `C`: ekranda bir noktaya tıklayın, renk kodu panoya gelir.

### 🌐 Ekrandan çeviri
`Alt` + `Shift` + `T`: yazıyı seçin, Türkçesi (Türkçeyse İngilizcesi) yanında belirir; `Enter` kopyalar. Kendi Worker'ınızdaki Workers AI ile çalışır (günlük ücretsiz kota); paylaşım kurulumu gerekir.

Herhangi bir programda yazıyı seçip `Alt` + `Shift` + `D` ile de çevirebilirsiniz (pano geçmişinde "Çevir" eylemi de var). `Enter` kopyalar, `Shift` + `Enter` seçimin yerine yapıştırır.

### 📁 Dosya paylaşma
Hızlı aramada "dosya paylaş" yazın, ya da pano geçmişindeki bir dosya kaydında `Ctrl` + `K` → "Bağlantı al". Dosya başına en fazla 100 MB, 1 ya da 7 gün. Bağlantı dosyayı her zaman indirir, tarayıcıda açmaz. Paylaşım kurulumu gerekir.

### 📊 Sistem asistanı
| Sekme | İçerik |
| --- | --- |
| Kullanım | Hangi uygulama ne kadar açık ve önde kaldı |
| Özet | Son 7 gün, bir önceki haftayla karşılaştırmalı. Haftada bir çentikte bildirim |
| Klavye ve fare | Tuş ısı haritası ve tıklama sayıları (yalnız sayı; yazdıklarınız kaydedilmez) |
| Olaylar, Grafik | Takılma ve kaynak kayıtları |
| Bellek, Temizlik | Bellek kullananlar ve geçici dosya temizliği |
| Paylaşımlar | Sunucunuzdaki görüntüler: kalan süre, kopyala, aç, sil |

### 🎵 Şarkı tanıma
Bilgisayarda çalan sesi dinler, şarkıyı kapağıyla bulur; Spotify ve YouTube Music'te açar. Araçlar menüsü, çentik ya da widget'tan.

### 🧩 Widget'lar ve diğerleri
Saat, hava, takvim, sistem, oyun özeti, işlemler, Docker, müzik, ses çıkışı, not, yapılacaklar, zamanlayıcı, yapay zeka ajanı, Claude kullanımı, piyasa. Köşeden boyutlandırılır, beş farklı görünüm seçilir. Ayrıca ses çıkışı değiştirme, parlaklık, bildirimler ve oyun modu.

## Paylaşımı kurma (isteğe bağlı)

Alan adının DNS'i Cloudflare'de olmalı ve panelde R2 bir kez etkinleştirilmeli. Sonra:

```powershell
powershell -ExecutionPolicy Bypass -File .\share\setup.ps1
```

Betik Cloudflare'e giriş ister, depoyu ve [Worker](share/worker.js)'ı kurar, anahtarı üretip `share.json` dosyasına yazar.

## Gizlilik

Verileriniz `%APPDATA%\com.kua8.nectar` içinde, kendi bilgisayarınızda durur. İnternete çıkan özellikler:
- **Şarkı tanıma:** sesin parmak izini Shazam sunucusuna gönderir (sesin kendisini değil).
- **Bağlantı al:** yalnız düğmeye bastığınızda seçtiğiniz görüntüyü kendi sunucunuza yükler; bağlantıyı bilen herkes görebilir.
- **Çevir:** yalnız düğmeye bastığınızda, görüntüden okunan yazı kendi Worker'ınıza gider (görüntü gitmez).
- **Kur ve piyasa:** döviz kuru ve fiyat servisleri.
- **Hava durumu**, albüm kapakları ve güncelleme denetimi.

## Kurulum (kaynaktan)

[Rust](https://rustup.rs/) ve [Bun](https://bun.sh/) gerekir.

```powershell
bun install
```

```powershell
bun run tauri build --no-bundle
```

Çıkan dosya: `src-tauri\target\release\nectar.exe`.

> Ayarlardaki **Auto Update** kapalı kalmalı: açılırsa bu çatalın üzerine resmi sürümü kurar.

Testler:

```powershell
cargo test --release --manifest-path src-tauri/Cargo.toml
```

```powershell
bun scripts/quick-calc.check.ts
```

```powershell
bun scripts/clip-actions.check.ts
```

## Ayarlar

`settings.json` içinden kısayollar değiştirilebilir: `nectar-search-hotkey`, `nectar-clipboard-hotkey`. Diğer ayarlar için [SETTINGS.md](SETTINGS.md).

## Lisans ve teşekkür

[GPLv3](LICENSE).
- [Nectar](https://github.com/kua8/Nectar): kua8 ve katkıda bulunanlar
- [Bloom](https://github.com/SehajveerSingh2005/bloom): Sehajveer Singh, Nectar'ın çıkış noktası
- [SongRec](https://github.com/marin-m/SongRec): şarkı tanıma algoritması (GPL-3.0)
