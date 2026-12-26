<div align="center">

<img src="docs/logo.png" width="112" alt="Portik" />

# Portik

**Windows için çentik ve dock. Pano geçmişi, hızlı arama, ekran görüntüsü ve kaydı, indirmeler, çeviri, "Sor", araç kutusu, widget'lar ve sistem asistanı tek uygulamada.**

**Türkçe** · [English](README.en.md)

<img src="docs/screenshots/desktop.jpg" width="860" alt="Portik: açık çentik ve dock" />

</div>

> Resimlerdeki şarkı, dosya, uygulama ve sayılar örnek veridir.

## İçindekiler

- [Kısayollar](#kısayollar) · [Çentik](#çentik) · [Dock](#dock) · [Hızlı arama](#hızlı-arama) · [Pano geçmişi](#pano-geçmişi)
- [Ekran görüntüsü ve kaydı](#ekran-görüntüsü) · [İndirmeler](#indirmeler) · [Çeviri ve Sor](#çeviri) · [Araç kutusu](#araç-kutusu)
- [Takvim](#takvim-ve-zaman) · [Sistem asistanı](#sistem-asistanı) · [Widget'lar](#widgetlar) · [Yapay zeka ajanları](#yapay-zeka-ajanları)
- [Görünüm ve ayarlar](#görünüm-ve-ayarlar) · [Kurulum](#kurulum-kaynaktan) · [Gizlilik](#gizlilik) · [Sorun çıkarsa](#sorun-çıkarsa)

## Kısayollar

| Kısayol | Ne yapar |
| --- | --- |
| `Alt` + `Boşluk` | Hızlı arama (başka bir program kullanıyorsa `Shift` + `Alt` + `Boşluk`) |
| `Alt` + `"` (1'in solundaki tuş) | Pano geçmişi |
| `Alt` + `Shift` + `S` veya `PrtSc` | Ekran görüntüsü |
| `Alt` + `Shift` + `V` | Ekran kaydı (tekrar basınca durur) |
| `Alt` + `Shift` + `C` | Renk seçici |
| `Alt` + `Shift` + `T` | Ekrandan çeviri |
| `Alt` + `Shift` + `D` | Seçili yazıyı çevir |
| `Alt` + `Shift` + `Y` | Yazarak çeviri |
| `Alt` + `Shift` + `A` | Sor |
| `Alt` + `Shift` + `I` | İndirmeler |
| Dock simgesinde orta tık | Açık uygulamayı kapatır |
| Dock boşluğunda orta tık | Sesi kapatır / açar |

Kısayollar **Ayarlar › Kısayollar** bölümünden değiştirilir.

> `PrtSc` başka bir programda (Ekran Alıntısı Aracı, Lightshot) kalabilir. O zaman `Alt` + `Shift` + `S` kullanın, ya da Lightshot'ı kapatıp Windows Ayarları › Erişilebilirlik › Klavye'den "Ekran Alıntısı için Print Screen tuşu"nu kapatın.

## Çentik

Ekranın üstünde küçük bir siyah hap: saat ve çalan şarkı. Fareyi üstüne getirince açılır. Alttaki noktalardan ya da fare tekerleğiyle sayfalar arasında gezilir.

<img src="docs/screenshots/notch-closed.png" width="380" alt="Kapalı çentik" />

<table>
<tr>
<td align="center" width="50%"><img src="docs/screenshots/notch-command.png" alt="Kontrol merkezi" /><br /><sub><b>Kontrol merkezi:</b> Wi-Fi/Ethernet, Bluetooth, dock ve çentik modu, odak, pil tasarrufu, ses, parlaklık</sub></td>
<td align="center" width="50%"><img src="docs/screenshots/notch-music.png" alt="Müzik" /><br /><sub><b>Müzik:</b> oynat, geç, ses; yanında şarkı sözleri ve istersen sözlerin satır satır çevirisi</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/notch-system.png" alt="Sistem" /><br /><sub><b>Sistem:</b> CPU, GPU, RAM, ağ</sub></td>
<td align="center"><img src="docs/screenshots/notch-calendar.png" alt="Takvim ve zamanlayıcı" /><br /><sub><b>Takvim, zamanlayıcı, kronometre</b> (isteğe bağlı Pomodoro)</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/notch-apps.png" alt="Uygulamalar" /><br /><sub><b>Uygulamalar</b></sub></td>
<td align="center"><img src="docs/screenshots/notch-ask.png" alt="Sor" /><br /><sub><b>Sor</b></sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/notch-translate.png" alt="Çeviri" /><br /><sub><b>Yazarak çeviri</b></sub></td>
<td>

Diğer sayfalar: **durum** kartları, **dosya rafı** (sürükleyip bırakılan dosyalar bekler) ve **bildirimler**.

Sayfaların sırası ve kontrol merkezindeki düğmeler ayarlardan değiştirilir.

</td>
</tr>
</table>

Çentik ayrıca kendiliğinden kart gösterir: şarkı değişti, indirme bitti, mikrofon kullanımda, Caps Lock, cihaz takıldı ya da çıkarıldı, pil azaldı, zamanlayıcı bitti, haftalık kullanım özeti.

## Dock

Görev çubuğunun yerine geçebilen geniş bir dock: güç düğmesi, hava durumu, sanal masaüstleri, Başlat ve uygulamalar, sistem simgeleri, saat ve bildirimler.

<img src="docs/screenshots/dock.png" width="860" alt="Dock" />

<img src="docs/screenshots/dock-menu.png" width="330" alt="Dock sağ tık menüsü" />

- Uygulama sabitleme, gizleme, simge ve ad değiştirme; istersen Windows görev çubuğunun sabitlenenlerini izler.
- Üstüne gelince pencere önizlemesi; okunmamış bildirim rozeti.
- Başlat düğmesi, arama, takvim, gizli sistem simgeleri, görev görünümü, masaüstünü göster, geri dönüşüm kutusu.
- **Araçlar paneli:** ekran görüntüsü, pano, renk seçici, çeviri, şarkı tanıma, odak modu, **uyanık tut** (bilgisayar uykuya geçmesin), sistem asistanı, araç kutusu, indirilen son dosyalar, widget kütüphanesi.
- Her monitörde ayrı dock ve isteğe göre yalnız o ekranın uygulamaları.
- Sabit, akıllı ya da gizli mod.

## Hızlı arama

`Shift` + `Alt` + `Boşluk`. Tek kutudan:

<img src="docs/screenshots/search.png" width="560" alt="Hızlı arama" />

- uygulama açma (çok kullandıklarınız önce gelir),
- hesap: `12*(3+1)`, `200*18%`,
- birim: `10 km mil`, `100 c f`, `5 gb mb`,
- kur: `100 dolar`, `50 euro usd`,
- pano geçmişinden bulup yapıştırma,
- zamanlayıcı ve hatırlatıcı: `10 dk çay`, `1 saat 30 dk mola`, `17:30 toplantı` (iptal için "zamanlayıcı" yazın),
- hazır metinler: yazıyı kopyalayıp `+adres` ile saklayın, `adres` yazıp Enter ile yapıştırın, `-adres` ile silin,
- QR kod: `qr` ve ardından yazı ya da bağlantı,
- dosya paylaşma: `dosya paylaş`,
- site açma ve web'de arama.

## Pano geçmişi

<img src="docs/screenshots/clipboard.png" width="380" alt="Pano geçmişi" />

- Yazı, bağlantı, renk, resim ve dosya; her tür ayrı görünür.
- Resimlerin içindeki yazıda arama (OCR).
- Sabitleme, klasörler, çoklu seçip yapıştırma.
- Renk dönüştürme (HEX, RGB, HSL), yazı işlemleri, **Çevir** ve **Sor** (`Ctrl` + `K` ya da sağ tık).
- Kayıtlar diskte şifreli (Windows DPAPI). Parola yöneticilerinin "kaydetme" işaretine uyulur; istediğinizde duraklatılır.
- Sabitlenmemiş ve klasörsüz kayıtlar 30 gün sonra silinir.

## Ekran görüntüsü

Alanı seçin, işaretleyin, kopyalayın ya da kaydedin.

- Kalem, çizgi, ok, kutu, vurgulayıcı, yazı, numaralı adım, bulanıklaştırma.
- **Numara:** ekranın tamamını seçip numaralandırmaya başlar. Adımın şekli (daire, kare, baklava, iğne), rengi, boyutu ayarlanır. Araç çubuğu taşınabilir.
- **Yazıyı kopyala** (OCR) ve **QR kodu oku**.
- **Ekrana iğnele:** parça, her şeyin üstünde yüzen küçük bir pencere olur; çift tıkla ya da `Esc` ile kapanır.
- **Bağlantı al:** görüntüyü kendi alan adınıza yükler (1 gün, 7 gün ya da silene kadar). Silmek için bağlantıyı hızlı aramaya yapıştırın.
- `Enter` kopyalar, `Ctrl` + `S` `Resimler\Screenshots` içine kaydeder, `Ctrl` + `Z` geri alır, `Esc` kapatır.

### Ekran kaydı

`Alt` + `Shift` + `V`: alanı seçin, kayıt başlar. Aynı kısayol ya da **Durdur** ile biter. MP4 olarak `Videolar\Portik` içine kaydedilir; 1 ya da 7 günlük bağlantı alınabilir. **Ses kaydedilmez**, en fazla 5 dakika.

### Renk seçici

`Alt` + `Shift` + `C`: ekranda bir noktaya tıklayın, renk kodu panoya gelir.

### Dosya paylaşma

Hızlı aramada "dosya paylaş", ya da panodaki bir dosya kaydında `Ctrl` + `K` → "Bağlantı al". Dosya başına 100 MB, 1 ya da 7 gün. Bağlantı dosyayı indirir, tarayıcıda açmaz.

## İndirmeler

`Alt` + `Shift` + `I`: bağlantı ya da magnet yapıştırın, `.torrent` ekleyin.

<img src="docs/screenshots/downloads.png" width="700" alt="İndirmeler" />

Motor olarak GPL-3.0 lisanslı [Mister Download Manager](https://github.com/anefzaoui/misterdownloadmanager) pencere açmadan çalışır (`mdm` klasörü, Portik'in yanında); yalnız bu bilgisayardan erişilir, iş bitince kapanır.

- **Ekleme:** bağlantı, video, magnet, `.torrent`, sürükle bırak. Yedek adres: `adres | yedek | yedek`.
- **Link yakala:** bir sayfayı ya da metni tarar, seçtiklerinizi indirir; resim galerisi de indirir (gallery-dl ilk seferde onayınızla kurulur).
- **Torrent:** inmeden önce dosya seçimi, eşler ve ülkeleri.
- **Video ve oynatma listesi:** kalite, MP3, altyazı (videoya gömülür), bölümlere ayırma.
- **Kuyruk:** aynı anda inen sayısı, sıra, zamanlayıcı (bilgisayarı uyandırır), bitince uyku ya da kapatma, hız sınırı, tek indirmeye başlama saati.
- **Liste:** duraklat/devam, yeniden adlandır, klasörde göster, ara, bitenleri temizle, inen videonun başını izle. Disk yetmeyecekse ya da aynı adres ikinci kez eklenirse uyarır.
- **Güvenlik:** biten dosyada SHA-256; kendi anahtarınızla VirusTotal sorgusu (yalnız kod gider, dosya yüklenmez).
- **Şifreli site, proxy (HTTP), arşiv açma, türe göre klasörleme, siteye özel kurallar, istatistik.**
- **Tarayıcı eklentisi** ve **telefondan erişim** (ev ağında, eşleştirme koduyla; modemde port açmayın).

Ülke bilgisi: [IP Geolocation by DB-IP](https://db-ip.com), CC BY 4.0.

## Çeviri

| Yol | Nasıl |
| --- | --- |
| Ekrandan | `Alt` + `Shift` + `T`, yazıyı seçin |
| Seçili yazı | Herhangi bir programda seçip `Alt` + `Shift` + `D`; `Enter` kopyalar, `Shift` + `Enter` yerine yapıştırır |
| Yazarak | `Alt` + `Shift` + `Y`: çentikte yazın, anında çevrilir; dil seçilebilir, otomatik TR ⇄ EN |
| Panodan | Kayıtta `Ctrl` + `K` → Çevir |
| Şarkı sözü | Müzik sayfasındaki sözler satır satır çevrilir |

Türkçe/İngilizce çeviri ve şarkı sözü kendi Cloudflare Worker'ınız üzerinden hızlı çalışır (paylaşım kurulumu gerekir); diğer durumlar OpenCode'daki modele sorulur.

<img src="docs/screenshots/translate.png" width="420" alt="Çeviri penceresi" />

## Sor

`Alt` + `Shift` + `A`: çentikte bir şey sorun. Ekranda seçtiğiniz yazıyla ya da panodaki kayıtla birlikte de sorulur; sohbet saklanır.

- Cevabı sizin **[OpenCode](https://opencode.ai)** kurulumunuz verir; Portik içinde anahtar durmaz. Model ayarlardan seçilir, cevap vermezse yedek model denenir.
- Yalnız okur: boş bir klasörde "plan" kipinde çalışır, dosyalarınızı değiştiremez.
- [Argus](https://github.com/Ray-lea/Argus) kuruluysa (ve Argus'ta AI erişimi açıksa) "bilgisayarım neden yavaş" gibi soruları canlı süreç ve geçmiş verisine bakarak yanıtlar.

## Araç kutusu

**Ayarlar › Araçlar › Araç kutusu** ya da dock'un araçlar paneli. Kenarda arama ile 17 araç; hepsi bu bilgisayarda çalışır.

| Grup | Araçlar |
| --- | --- |
| Dönüştür | Zaman damgası, Base64, URL, Renk (HEX/RGB/HSL), Harf biçimi (BÜYÜK, küçük, camelCase, snake_case, kebab-case) |
| İncele | JSON düzenle, JWT aç, Karşılaştır (iki metin ya da JSON), Regex, Cron (açıklama ve sonraki zamanlar) |
| Üret | Hash (MD5, SHA1/256/512), Şifre (panoya yazılınca geçmişe düşmez), UUID, Lorem Ipsum |
| Sistem | Portlar (hangi program hangi portu dinliyor, kapat), Dosya kilidi (dosyayı kim kullanıyor), Pencere düzeni (pencere yerlerini kaydet, geri getir) |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/toolbox.png" alt="Zaman damgası" /></td>
<td width="50%"><img src="docs/screenshots/tool-diff.png" alt="Karşılaştır" /></td>
</tr>
<tr>
<td><img src="docs/screenshots/tool-regex.png" alt="Regex" /></td>
<td><img src="docs/screenshots/tool-color.png" alt="Renk" /></td>
</tr>
<tr>
<td><img src="docs/screenshots/tool-password.png" alt="Şifre" /></td>
<td><img src="docs/screenshots/tool-ports.png" alt="Portlar" /></td>
</tr>
<tr>
<td><img src="docs/screenshots/tool-layout.png" alt="Pencere düzeni" /></td>
<td></td>
</tr>
</table>

## Takvim ve zaman

<img src="docs/screenshots/calendar.png" width="700" alt="Takvim" />

- Gün, hafta, ay ve ajanda görünümü; etkinlik ekleme ve görevler.
- Birden çok CalDAV hesabı (ör. OpenCloud) ve takvim bağlantısı (ICS) eşitleme.
- Zamanlayıcı, kronometre, Pomodoro ve hazır odak süreleri; istersen ikinci saat.

## Sistem asistanı

<table>
<tr>
<td width="50%"><img src="docs/screenshots/assistant.png" alt="Uygulama kullanımı" /></td>
<td width="50%"><img src="docs/screenshots/graphs.png" alt="Grafikler" /></td>
</tr>
</table>

| Sekme | İçerik |
| --- | --- |
| Kullanım | Hangi uygulama ne kadar önde kaldı |
| Özet | Son 7 gün, önceki haftayla karşılaştırmalı |
| Klavye ve fare | Tuş ısı haritası ve tıklama sayıları (yalnız sayı; yazdıklarınız kaydedilmez) |
| Olaylar | Takılma ve kaynak kayıtları |
| Grafik | CPU, GPU, RAM, sıcaklık, hız, indirme, disk, FPS |
| Bellek, Temizlik | Bellek kullananlar ve geçici dosya temizliği |
| Paylaşımlar | Sunucunuzdaki görüntüler: kalan süre, kopyala, aç, sil |

## Widget'lar

Masaüstüne konur, köşeden boyutlandırılır, farklı görünümler seçilir. Dock'taki widget kütüphanesinden eklenir.

<p>
<img src="docs/screenshots/widget-weather.png" width="270" alt="Hava durumu" />
<img src="docs/screenshots/widget-system.png" width="270" alt="Sistem" />
<img src="docs/screenshots/widget-music.png" width="270" alt="Müzik" />
<img src="docs/screenshots/widget-calendar.png" width="270" alt="Takvim" />
<img src="docs/screenshots/widget-todo.png" width="270" alt="Yapılacaklar" />
<img src="docs/screenshots/widget-timer.png" width="270" alt="Zamanlayıcı" />
</p>

- **Zaman ve hava:** Saat, Hava durumu, Takvim
- **Sistem:** Sistem, Oyun özeti (FPS, takılma, sıcaklık), İşlemler, Docker
- **Medya:** Müzik, Şarkı tanı, Ses (seviye ve çıkış cihazı)
- **Üretkenlik:** Not, Yapılacaklar, Zamanlayıcı
- **Yapay zeka ve piyasa:** Yapay zeka ajanı, Claude kullanımı (limitler ve token), Piyasa (kripto, dolar, euro)

**Şarkı tanıma:** bilgisayarda çalan sesi dinler, şarkıyı kapağıyla bulur; Spotify ve YouTube Music'te açar.

## Yapay zeka ajanları

Claude Code ya da başka bir ajan çalışırken çentikte durumunu gösterir (çalışıyor, onay bekliyor, bitti, hata); izin sorularını çentikten yanıtlayabilirsiniz. Kendi betiğiniz de bildirim gönderebilir. Açmak için **Ayarlar › Çentik › AI ajanları**. Ayrıntı: [docs/agents.md](docs/agents.md).

## Görünüm ve ayarlar

<img src="docs/screenshots/settings.png" width="700" alt="Ayarlar" />

- Tüm pencerelerde, çentikte, dock'ta ve widget'larda aynı tasarım dili.
- Koyu / açık tema, hazır renkler, vurgu rengi, saydamlık, köşe yuvarlaklığı, ölçek, cam duvar kağıdı, Windows vurgu rengine eşleme, kış teması.
- Türkçe ve İngilizce arayüz (ve diğer diller).
- Oyun modu, bellek tasarrufu, ses ve parlaklık göstergesi.
- Ayarlarda arama; ayarları dışa / içe aktarma, sıfırlama, tanılama ve günlükler.

Tüm ayar anahtarları: [SETTINGS.md](SETTINGS.md).

## Kurulum (kaynaktan)

[Rust](https://rustup.rs/) ve [Bun](https://bun.sh/) gerekir.

```powershell
bun install
```

```powershell
bun run tauri build --no-bundle
```

Çıkan dosya: `src-tauri\target\release\portik.exe`.

### Güncellemeler

Yeni sürümler [Releases](https://github.com/admayz/portik/releases) sayfasında çıkar; ilk kurulum için `Portik-Setup-<sürüm>.exe` indirilir. Ayarlar > Hakkında'da **Otomatik Güncelleme** açıksa Portik açılırken yeni sürümü indirip kendisi kurar. Bozuk bir sürüm herkese yayılmasın diye yalnız en az 24 saat önce çıkmış sürümler kendiliğinden kurulur; aynı sayfadaki düğmeyle beklemeden güncellenir. Otomatik Güncelleme başta kapalıdır. Kurulmadan çalışan (taşınabilir ya da elle derlenen) kopyada güncelleme yalnız Releases sayfasını açar.

Güncellemeden sonraki ilk açılışta Portik, o sürümde eklenenleri ve düzeltilen hataları gösterir; hepsi Ayarlar > Hakkında > **Yenilikler**'de durur.

Yeni sürüm çıkarmak için: [docs/releasing.md](docs/releasing.md).

### Testler

```powershell
cargo test --release --manifest-path src-tauri/Cargo.toml
```

```powershell
bun scripts/quick-calc.check.ts
```

```powershell
bun scripts/clip-actions.check.ts
```

### Paylaşımı kurma (isteğe bağlı)

"Bağlantı al", dosya paylaşma ve hızlı çeviri kendi Cloudflare hesabınızı kullanır. Alan adının DNS'i Cloudflare'de olmalı ve panelde R2 bir kez etkinleştirilmeli:

```powershell
powershell -ExecutionPolicy Bypass -File .\share\setup.ps1
```

Betik Cloudflare'e giriş ister, depoyu ve [Worker](share/worker.js)'ı kurar, anahtarı üretip `share.json` dosyasına yazar.

## Gizlilik

Verileriniz `%APPDATA%\com.admayz.portik` içinde, kendi bilgisayarınızda durur. İnternete çıkan özellikler:

- **Şarkı tanıma:** sesin parmak izi Shazam'a gider (sesin kendisi değil).
- **Sor:** sorunuz ve eklediğiniz yazı, OpenCode'da seçili model sağlayıcısına gider.
- **Çeviri:** çevirdiğiniz yazı kendi Worker'ınıza ya da seçili modele gider (görüntü gitmez).
- **Bağlantı al:** seçtiğiniz görüntü ya da dosya kendi sunucunuza yüklenir; bağlantıyı bilen görebilir.
- **İndirmeler:** indirdiğiniz sitelere; VirusTotal'a yalnız dosya kodu.
- **Kur, piyasa, hava durumu, şarkı sözü, albüm kapağı, takvim eşitleme, güncelleme denetimi.**

## Sorun çıkarsa

- **Açılmıyor:** antivirüs (ör. Norton) exe'yi karantinaya almış olabilir; geri yükleyip `%LOCALAPPDATA%\Programs\Portik` klasörünü istisnaya ekleyin.
- **Günlük:** `%APPDATA%\com.admayz.portik\logs\portik.log` ya da **Ayarlar › Tanılama**.
- **Sor cevap vermiyor:** OpenCode'un kurulu ve giriş yapılmış olduğunu denetleyin.

## Lisans ve teşekkür

[GPLv3](LICENSE).

- [Bloom](https://github.com/SehajveerSingh2005/bloom): Sehajveer Singh, Portik'in çıkış noktası
- [SongRec](https://github.com/marin-m/SongRec): şarkı tanıma algoritması (GPL-3.0)
- [Mister Download Manager](https://github.com/anefzaoui/misterdownloadmanager): indirme motoru (GPL-3.0)
