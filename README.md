<div align="center">

<img src="docs/logo.png" width="112" alt="Portik" />

# Portik

**Windows için ücretsiz ve açık kaynak çentik ve dock. Pano geçmişi, hızlı arama, ekran görüntüsü ve kaydı, indirmeler, çeviri, yapay zekaya sorma, dosya dönüştürücü, araç kutusu, widget'lar, sistem asistanı ve telefon paneli tek uygulamada.**

**Türkçe** · [English](README.en.md) · [Web sitesi: kurmadan deneyin](https://admayz.github.io/portik/) · [İndir](https://github.com/admayz/portik/releases/latest)

<img src="site/img/og-tr.jpg" width="860" alt="Portik: açık çentik, dock ve widget'lar" />

</div>

> Resimlerdeki şarkı, dosya, uygulama ve sayılar örnek veridir.
>
> Özelliklerin anlatımı uygulamanın içinde de var, arama kutusuyla: **Ayarlar › Rehber**.

## İçindekiler

- [Kısayollar](#kısayollar) · [Çentik](#çentik) · [Çentik uyarıları](#çentik-uyarıları) · [Telefon](#telefon) · [Dock](#dock) · [Hızlı arama](#hızlı-arama) · [Pano geçmişi](#pano-geçmişi)
- [Ekran görüntüsü ve kaydı](#ekran-görüntüsü) · [Dosya paylaşma](#dosya-paylaşma) · [İndirmeler](#indirmeler) · [Çeviri](#çeviri) · [Sor](#sor) · [Dönüştürücü](#dönüştürücü) · [Araç kutusu](#araç-kutusu)
- [Takvim](#takvim-ve-zaman) · [Sistem asistanı](#sistem-asistanı) · [Widget'lar](#widgetlar) · [Şarkı tanıma](#şarkı-tanıma) · [Yapay zeka ajanları](#yapay-zeka-ajanları)
- [Görünüm ve ayarlar](#görünüm-ve-ayarlar) · [Kurulum](#kurulum) · [Gizlilik](#gizlilik) · [Sorun çıkarsa](#sorun-çıkarsa)

## Kısayollar

| Kısayol | Ne yapar |
| --- | --- |
| `Alt` + `Boşluk` | Hızlı arama (başka bir program kullanıyorsa `Shift` + `Alt` + `Boşluk`) |
| `Alt` + `"` (1'in solundaki tuş) | Pano geçmişi |
| `Alt` + `Shift` + `E` | Emoji ve sembol seçici |
| `Alt` + `Shift` + `S` veya `PrtSc` | Ekran görüntüsü |
| `Alt` + `Shift` + `V` | Ekran kaydı (tekrar basınca durur) |
| `Alt` + `Shift` + `C` | Renk seçici |
| `Alt` + `Shift` + `T` | Ekrandan çeviri |
| `Alt` + `Shift` + `D` | Seçili yazıyı çevir |
| `Alt` + `Shift` + `Y` | Yazarak çeviri |
| `Alt` + `Shift` + `A` | Sor |
| `Alt` + `Shift` + `I` | İndirmeler |
| `Alt` + `Shift` + `M` | Bütün mikrofonları kapatır, açar |
| `Win` + `1` … `9` | Dock'ta o sıradaki uygulama |
| Dock simgesinde orta tık | Açık uygulamanın pencerelerini kapatır, kapalıysa açar |
| Dock boşluğunda tekerlek / orta tık | Bilgisayarın sesi / sesi kapatır, açar |
| Çalışan uygulamanın simgesinde `Alt` + tekerlek | Yalnız o uygulamanın sesi |

Kısayollar **Ayarlar › Kısayollar** bölümünden değiştirilir. Çentiği gizleyen ve sayfaları sırayla açan iki kısayol da **Ayarlar › Çentik** içinden atanabilir.

> `PrtSc` başka bir programda (Ekran Alıntısı Aracı, Lightshot) kalabilir. O zaman `Alt` + `Shift` + `S` kullanın, ya da Lightshot'ı kapatıp Windows Ayarları › Erişilebilirlik › Klavye'den "Ekran Alıntısı için Print Screen tuşu"nu kapatın.

## Çentik

Ekranın üstünde küçük bir siyah hap: saat ve çalan şarkı. Fareyi üstüne getirince açılır. Alttaki noktalardan (üzerine gelince simge olurlar) ya da fare tekerleğiyle sayfalar arasında gezilir.

<img src="docs/screenshots/notch-closed-tr.webp" width="230" alt="Kapalı çentik" />

<table>
<tr>
<td align="center" width="50%"><img src="site/img/notch-control-tr.webp" alt="Denetim Merkezi" /><br /><sub><b>Denetim Merkezi:</b> bağlantılar, modlar, ses, parlaklık</sub></td>
<td align="center" width="50%"><img src="site/img/notch-calendar-tr.webp" alt="Takvim" /><br /><sub><b>Takvim:</b> etkinlikler, zamanlayıcı, kronometre</sub></td>
</tr>
<tr>
<td align="center"><img src="site/img/notch-summary-tr.webp" alt="Özet" /><br /><sub><b>Özet:</b> hava, pil, sıradaki etkinlik, hızlı not</sub></td>
<td align="center"><img src="docs/screenshots/notch-apps-tr.webp" alt="Uygulamalar" /><br /><sub><b>Uygulamalar:</b> dock'a sabitlenenler</sub></td>
</tr>
<tr>
<td align="center"><img src="site/img/notch-music-tr.webp" alt="Müzik" /><br /><sub><b>Müzik:</b> denetimler, sözler ve satır satır çevirisi</sub></td>
<td align="center"><img src="site/img/notch-system-tr.webp" alt="Sistem" /><br /><sub><b>Sistem:</b> CPU, GPU, RAM, ağ</sub></td>
</tr>
</table>

On bir sayfa vardır: Denetim Merkezi, Müzik, Özet, Sistem, Takvim, Raf, Bildirimler, Uygulamalar, Pano, [Sor](#sor) ve [Çeviri](#çeviri).

- **Denetim Merkezi:** Wi-Fi/Ethernet, Bluetooth ve ses kutucukları, bağlı ağın ve cihazın adıyla; parlaklık ve ses çubukları; Rahatsız Etmeyin, gece ışığı, pil tasarrufu, telefon, tepsi, bildirimler, ayarlar ve yeniden başlatma düğmeleri. Dock ve çentik modu kutucukları Ayarlar'dan eklenir. Dock'taki ağ ve ses simgeleri de aynı paneli açar, orada her ekranın parlaklığı ayrıdır. Wi-Fi'de `›` ya da sağ tık ağları listeler (bağlan, parola gir, unut), Bluetooth'ta cihazları: pilleri görünür, tıklayınca kulaklık ya da hoparlör bağlanır, **Bağlantıyı kes** ayırır. Fare ve klavye gibi cihazlar kendiliğinden bağlanır; her cihaz pilini bildirmez. **Ses** kutucuğu çıkış cihazını ve uygulama başına sesi açar.
- **Sağ tık menüsü:** çentiğe sağ tıklayınca ayarlar, takvim, çentik modu, yeniden başlatma ve çıkış.
- **Özet:** saat, hava durumu, pil, 48 saat içindeki sıradaki etkinlik ve hemen yazılabilen bir **hızlı not**.
- **Sistem:** CPU, ekran kartı, RAM ve ağ, küçük grafikleriyle. NVIDIA kartlarda sıcaklık ve ekran belleği de görünür.
- **Müzik:** oynat, geç, sar; birden çok kaynaktan birini seç; oynatıcının penceresini aç. Kapağa tıklayınca büyük ve küçük düzen arasında geçer. Müzik başlayınca sayfa kendiliğinden öne gelir, durunca eskisine döner. Kart Portik'in renginde kalır; kapağın rengini isterseniz Ayarlar › Çentik'ten **Ortam Işığı**'nı açın. Şarkı sözleri çalan satırla akar; altında Türkçe çevirisi gösterilebilir.
- **Takvim, zamanlayıcı, kronometre:** ay görünümü ve etkinlikler, hazır ya da elle yazılan süreler, Pomodoro, turlu kronometre. Süre işlerken çentiğin altında ilerleme çizgisi vardır.
- **Raf:** en çok 10 dosya ya da yazı. Çentiğe sürükleyip bırakın, sonra istediğiniz programa sürükleyin. Çift tık dosyayı açar, yazıya tık kopyalar. Yeni ekran görüntüleri kendiliğinden eklenir. Yeniden başlatınca kalması ayardan açılır. **Dönüştür** raftaki resimleri PDF (hepsi tek dosyada), JPG, PNG, WebP ya da ICO yapar, istenirse küçültür; sonuç resmin yanına kaydedilip rafa eklenir, asıl resim değişmez. Başka tür dosyalar varsa hepsi [Dönüştürücü](#dönüştürücü)'de açılır.
- **Bildirimler, Uygulamalar ve Pano:** son 20 bildirim, dock'a sabitlenen uygulamalar ve son kopyaladıklarınız. Pano sayfasında bir kayda tıklamak onu yeniden kopyalar; yanındaki düğmeler çevirir ya da Sor'a ekler.
- **Kapalı çentikte:** saat, çalan şarkı ve seçtiğiniz göstergeler (hava, hava kalitesi, pil, Bluetooth pili, CPU, RAM, disk, ağ, ping, klavye dili); istenirse tarih ve ikinci bir saat dilimi. Hızlı aramada kurulan zamanlayıcı ikinci satırda geri sayar.
- **Ayarlanabilenler:** sayfaların sırası ve hangilerinin görüneceği (Sor ve Çeviri dahil), Denetim Merkezi'nin düzeni, üstüne gelince mi tıklayınca mı açılacağı, sola ya da sağa kaydırma, kenar gecikmesi, tekerleğin yönü, hangi monitörlerde duracağı.
- **Mod:** *Sabit* hep görünür, *Akıllı* üstüne pencere gelince gizlenir, *Göz Atma* yalnız imleç ekran kenarına gelince çıkar. Dock'ta da aynıdır.

### Çentik uyarıları

Çentik kendiliğinden kart ya da gösterge çıkarır:

| Uyarı | Ne zaman |
| --- | --- |
| Ses ve parlaklık | Değişince; Windows'un kendi göstergesi gizlenir |
| Yüksek kullanım | CPU 30 saniye %90 ve üstü, RAM %92 ve üstü, NVIDIA kart 85 °C ve üstü; aynı uyarı 10 dakikada en çok bir kez |
| İnternet | Kesilince ve geri gelince |
| Kamera, mikrofon, konum | Bir program kullanmaya başlayınca adı; kullanım sürdükçe renkli bir nokta |
| Mikrofonu kapatma | `Alt+Shift+M` bütün mikrofonları kapatır ve açar; kapalıyken üstü çizili mikrofon |
| Pencereyi üstte tutma | `Alt+Shift+P` öndeki pencereyi ötekilerin üstünde tutar, yeniden basınca bırakır |
| Etkinlik ve görev | Etkinlikten 10 dakika önce (ayarlanır), tarihli görevin saatinde; [ayrıntısı](#takvim-ve-zaman) |
| İndirme | Bitince; karttan aç ya da klasörde göster |
| Ekran görüntüsü | Yenisi rafa eklenince |
| Zamanlayıcı, Caps Lock, düşük pil, Windows bildirimleri | Olunca |
| Haftalık özet | Haftada bir |
| Şarkı değişti, kulaklık ya da hoparlör takıldı | **Varsayılan kapalı:** Ayarlar › Çentik › Parça bildirimi ve Cihaz uyarıları |
| Kick ve Twitch yayını başladı | Yalnız `settings.json` içinde kanal yazarsanız: [`portik-streams`](SETTINGS.md) |

**Doğrulama kodu:** bir bildirimde giriş ya da onay kodu varsa kartta ve Bildirimler sayfasında **kopyala** düğmesi çıkar. Kod pano geçmişine yazılmaz; saklanmaz ve hiçbir yere gönderilmez.

**Odak modu** (dock'un araçlar paneli ya da çentikteki Rahatsız Etmeyin) açıkken kart çıkmaz; bildirimler yalnız listede birikir. İstersen takvimindeki toplantılarda ya da seçtiğin saatlerde kendiliğinden açılır (Ayarlar › Çentik › Odak modu).

**Mola hatırlatıcı** (Ayarlar › Çentik; baştan kapalı): seçtiğiniz süre (20 ile 90 dakika arası) boyunca ara vermezseniz sessiz bir kart çıkar. 5 dakika klavyeye ve fareye dokunmamak mola sayılır.

## Telefon

Telefonunuz masada duran bir panel, kumanda ve dosya aktarma aracı olur. Telefonda uygulama gerekmez; sayfa tarayıcıda açılır, ikisinin aynı ağda olması yeter.

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/phone-dark-tr.webp" /><img src="site/img/phone-tr.webp" width="620" alt="Telefondaki masa paneli: saat, hava, sıradaki etkinlik ve çalan şarkı" /></picture>

- **Telefona aktar:** Denetim Merkezi'ndeki telefon düğmesi bir QR kod açar. Telefonun kamerasıyla okutun, iki ekrandaki sayı aynıysa bilgisayardan izin verin; iki yöne de dosya ve yazı gider. Gelen dosyalar İndirilenler'e, yazılar panoya gider. İnternete bir şey yüklenmez, aktarım şifrelidir. Sertifikayı bilgisayarınız ürettiği için telefon ilk açılışta bir kez uyarır.
- **Telefon kumandası:** aynı sayfada yana kaydırınca saat ve müzik, bilgisayarın yükü (CPU, GPU, RAM), dock'a sabitlenen uygulamalar ve sunum düğmeleri çıkar; şarkı, ses ve parlaklık oradan yönetilir. Slayt düğmeleri öndeki pencereye Page Up, Page Down ve Esc gönderir.
- **Masa paneli:** telefon bağlıyken **Masa paneli yap** deyince o telefon hatırlanır ve bilgisayar her açıldığında kendiliğinden bağlanır. Saat, hava, sıradaki etkinlik ve müzik hep görünür (müzikte geçen ve toplam süre yazar, çubuktan şarkının istediğiniz yerine gidilir); yanında başka bir telefon da bağlanabilir, o telefon takvimi görmez. Bilgisayarın ağdaki adresi değişirse kodu yeniden okutmak gerekir.

**Panelin sayfaları**

| Sayfa | İçinde |
| --- | --- |
| Tuş takımı | Sizin tuşlarınız: uygulama, dosya ya da site açar, tuşlara basar, sesi ve müziği yönetir; bir tuş birkaç işi sırayla yapabilir |
| Bilgisayar | Son yarım saat, ağ hızı, ping, diskler, en çok kaynak kullananlar |
| Ses | Her uygulamanın sesi, ses çıkışı, mikrofon |
| Kontroller | Gece ışığı, rahatsız etme, masaüstleri, pencere düzenleri, güç |
| Gün | Ajanda, yapılacaklar, zamanlayıcı, kronometre, hava |
| Yapay zeka | Oturumların izin sorularını yanıtlama, Claude limitleri |
| Bildirimler | Bilgisayara gelen bildirimler |
| Dokunmatik yüzey | Fare ve klavye; bilgisayarda **Fare ve klavye** açılınca çalışır |
| Discord | Ses kanalı, konuşanlar, mikrofon, kanala girip çıkma |
| Slack | Okunmamış mesajlar |

Hangi sayfaların hangi sırayla görüneceği telefondan seçilir; gece için karartılmış bir saat vardır. Tuş takımı **Ayarlar › Telefon paneli**'nde hazırlanınca, Discord ve Slack oradan bir kez bağlanınca eklenir.

## Dock

Görev çubuğunun yerine geçebilen geniş bir dock: güç düğmesi, hava durumu, sanal masaüstleri, Başlat ve uygulamalar, sistem simgeleri, saat ve bildirimler.

<img src="site/img/dock-tr.webp" width="860" alt="Dock" />

<table>
<tr>
<td align="center" valign="top"><img src="docs/screenshots/dock-tools-tr.webp" width="230" alt="Araçlar paneli" /><br /><sub><b>Araçlar paneli</b></sub></td>
<td align="center" valign="top"><img src="docs/screenshots/dock-menu-tr.webp" width="180" alt="Sağ tık menüsü" /><br /><sub><b>Sağ tık menüsü</b></sub></td>
<td align="center" valign="top"><img src="docs/screenshots/dock-hidden-tr.webp" width="250" alt="Gizli simgeler" /><br /><sub><b>Gizli simgeler</b></sub></td>
</tr>
</table>

**Uygulamalar**

- **Tık:** açar ya da öne getirir; birden çok pencere varsa her tıkta sıradakine geçer. **Orta tık:** açık uygulamanın pencerelerini kapatır (kaydetme sorusu yine çıkar).
- **Önizleme:** üstünde bekleyince pencerelerin görüntüsü ve kendi başlığı (açık proje, belge ya da sayfa); oradan kapatma ve müzik denetimi. Çalan uygulamanın simgesinin çevresindeki halka şarkıyla dolar.
- **Sağ tık:** uygulamanın kendi listesi (son dosya ve projeler, görevler); sabitle, kaldır, yeniden adlandır, simgeyi değiştir, dock'tan gizle. Sıralamak için sürükleyin. İstenirse Windows görev çubuğunun sabitlenenleri izlenir.
- **Klasörler:** uygulamaya sağ tıklayıp yeni ya da var olan bir klasöre taşıyın. Klasör tıkla açılır, adı değişir; sağ tık uygulamayı çıkarır.
- **Rozet:** yeni mesajı olan uygulamada nokta ya da okunmamış sayısı.
- **İlerleme çubuğu:** kopyalayan ya da indiren uygulamanın simgesinin altında ne kadar kaldığı görünür (duraklayınca sarı, hata olunca kırmızı). Yalnız Portik görev çubuğunu gizlerken çalışır.
- **Dosya sürükleme:** simgenin üstünde tutunca uygulama öne gelir; sürüklerken beliren çöp kutusuna bırakınca Geri Dönüşüm Kutusu'na gider.

**Durum ve paneller**

- **Hava:** saatlik ve günlük tahmin, yağmur uyarısı, hava kalitesi (Avrupa indeksi: 20'ye kadar iyi, 100'ün üstü aşırı kötü). **Sanal masaüstleri:** düğmeyle geçiş, `+` ile yenisi.
- **Güç düğmesi:** kilitle, uyku, kapat, yeniden başlat; son ikisi ikinci tıkı bekler.
- **Durum paneli:** ağ (VPN bağlıyken yanında bir kalkan görünür), her monitör için parlaklık, uygulama başına ses, çıkış cihazı seçimi, pil.
- **Bildirimler:** son 30 bildirim ve görülmeyenlerin sayısı. Portik kapanınca silinir.
- **Araçlar paneli:** odak modu, **uyanık tut** (bilgisayar uykuya geçmez), widget'lar, şarkı tanı, sistem asistanı, pano geçmişi, ekran görüntüsü, renk seçici, ekrandan çeviri, araç kutusu, dönüştürücü, indirilenler, çöp kutusu (iki kez sağ tık boşaltır).

**Ayarlardan eklenen düğmeler ve görünüm**

- Arama (Windows Arama, PowerToys, Raycast ya da başka bir başlatıcı), takvim, gizli simgeler (tepsideki programlar Portik'in kendi listesinde açılır, sol ve sağ tık simgede çalışır), görev görünümü, Geri Dönüşüm Kutusu, sürücüler, masaüstünü göster çubuğu. Başlat'a sağ tık `Win` + `X` menüsünü açar, simgesi değiştirilebilir.
- **Düzen:** dock'un her parçası (güç düğmesi, hava, masaüstleri, Başlat, uygulamalar, saat…) sola, ortaya ya da sağa sürüklenir, istenmeyen kaldırılır. Uygulama simgeleri tek tıkla sola alınır. Genişlik üç türlüdür: normal, geniş ya da ekranın altını baştan başa kaplayan tek parça çubuk.
- Yalnız simge, dock'un alt kenara uzaklığı, pencere büyütülünce tam genişlik, üç çalışma göstergesi, gizlenme ve önizleme gecikmesi, dock için yer ayırma.
- Sabit, Akıllı ya da Göz Atma modu; her monitörde ayrı dock ve istenirse yalnız o ekranın açık uygulamaları ve kendi sabitlenenleri; Chrome, Edge ve Brave profillerine ayrı simge.

## Hızlı arama

`Alt` + `Boşluk` (başka bir programdaysa `Shift` + `Alt` + `Boşluk`). Ok tuşlarıyla seçin, `Enter` ile çalıştırın. Tek kutudan:

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/search-dark-tr.webp" /><img src="site/img/search-tr.webp" width="560" alt="Hızlı arama" /></picture>

- **Uygulama:** adın bir parçası ya da baş harfleri yeter, çok kullandıklarınız önce gelir. Portik'in araçları ve araç kutusundan Metin karşılaştır, Portlar, Dosya kilidi, Pencere düzeni de adıyla açılır; çalışma modlarınız adıyla bulunup Enter ile başlar.
- **Dosya ve klasör:** adından en az 3 harf yazın. `Enter` açar, `Ctrl` + `Enter` klasöründe gösterir. Windows'un kendi arama dizinine sorulur, Portik diski taramaz: yalnız Windows'un dizine aldığı yerler bulunur (varsayılan olarak kullanıcı klasörünüz; başka sürücüler için **Ayarlar › Gizlilik ve güvenlik › Windows'ta arama**).
- **Hesap:** `12*(3+1)`, `200*18%`, `2^10`. `Enter` sonucu kopyalar.
- **Birim:** `10 km mil`, `100 c f`, `5 gb mb`. Uzunluk (mm, cm, m, km, mil, ft, in), ağırlık (g, kg, ton, lb, oz), hacim (ml, l, gal), veri (kb, mb, gb, tb), hız (km/h, mph), sıcaklık (c, f, k).
- **Kur:** `100 dolar`, `50 euro usd`, `1000 tl`. Dolar, euro, lira, sterlin, yen, frank, ruble. Hedef yazılmazsa liraya, lira ise dolara çevrilir. Kurlar 6 saat saklanır.
- **Zamanlayıcı ve hatırlatıcı:** `10 dk çay`, `1 saat 30 dk mola`, `17:30 toplantı`. En çok 7 gün; geçmiş saat yarına kurulur; Portik kapanıp açılsa da sürer. Görmek ve iptal etmek için `zamanlayıcı` yazın.
- **Hızlı komutlar:** `ses 30`, `parlaklık 60`, çalan bir uygulama için `spotify 20`; `wifi kapat`, `bluetooth aç`, `gece ışığı aç`.
- **Hazır metinler:** yazıyı kopyalayıp `+adres` ile saklayın, `adres` yazıp `Enter` ile yapıştırın, `-adres` ile silin. Metin başına 5000 harf; ayar yedeğine de girer.
- **Pano geçmişi:** en az 3 harf yazınca geçmişte de arar, seçileni yapıştırır.
- **QR kod:** `qr` ve ardından yazı ya da bağlantı.
- **Paylaşma:** `dosya paylaş` bir dosyaya bağlantı alır, `paylaşımlarım` listeyi açar. Kendi paylaşım bağlantınızı yapıştırınca silmeyi önerir.
- **Web:** adres yazınca siteyi açar, başka her şeyi Google'da arar.

## Pano geçmişi

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/clipboard-dark-tr.webp" /><img src="site/img/clipboard-tr.webp" width="380" alt="Pano geçmişi" /></picture>

- **Yapıştırma:** `Enter`; biçimsiz yapıştırmak için `Shift` + `Enter`; ilk dokuz kayıt için `Ctrl` + `1` … `9`.
- **Çoklu seçim:** `Ctrl` + `Boşluk` ya da `Ctrl` + tık; seçtiğiniz sırayla yapıştırılır.
- **Arama ve süzme:** resimlerin içindeki yazı da aranır (OCR). Yazı, bağlantı, renk, resim, dosya, sabitlenen ve klasöre göre süzülür.
- **Sabitleme ve klasörler:** `Ctrl` + `P` sabitler. Sabitlenen ve klasördeki kayıtlar süreyle silinmez.
- **Kayıt menüsü** (`Ctrl` + `K` ya da sağ tık): rengi HEX, RGB, HSL yap; büyük/küçük harf; boşlukları temizle; tek satır yap; JSON düzenle; resmin yazısını yapıştır; çevir; QR kod; dosya ya da resme bağlantı al.
- **Silme:** `Delete` kaydı siler, **Temizle** sabitlenen ve klasördekilere dokunmaz. Kayıtlar 30 gün durur; en çok 1000 kayıt ve 200 resim (1 GB) tutulur.
- **Gizlilik:** kayıtlar diskte şifreli (Windows DPAPI). Parola yöneticilerinin "kaydetme" işaretine uyulur; istediğinizde duraklatılır.

## Emoji ve sembol seçici

`Alt` + `Shift` + `E` ile imlecin yanında açılır. Tıkladığınız ya da `Enter` ile seçtiğiniz emoji, en son kullandığınız programa yazılır; panonuz olduğu gibi kalır. `Ctrl` + `Enter` yalnız kopyalar. Arama Türkçe ve İngilizce adlarla çalışır; klavyede olmayan semboller (₺, →, ≠, « », α) ayrı sekmededir, son kullandıklarınız ilk sekmede durur ve alttaki el düğmesi ten rengini değiştirir.

## Ekran görüntüsü

<img src="site/img/shot-tr.webp" width="700" alt="Ekran görüntüsünü işaretleme" />

Alanı sürükleyin, kenarlarından boyutlandırın, işaretleyin, kopyalayın ya da kaydedin. Seçmeden `Enter` bütün ekranı alır.

- Kalem, çizgi, ok, kutu, vurgulayıcı, yazı, numaralı adım, bulanıklaştırma; 6 renk, 3 kalınlık.
- **Numara:** ekranın tamamını seçip numaralandırmaya başlar. Adımın şekli (daire, kare, baklava, iğne), rengi, boyutu ayarlanır. Araç çubuğu taşınabilir.
- **Uzun görüntü:** sayfanın kayan bölümünü seçin; Portik bulunduğunuz yerden aşağı kaydırır, parçaları tek resimde birleştirir. `Esc` ya da fareyi oynatmak durdurur. En fazla 30 milyon piksel (yaklaşık 15 ekran) ve 30.000 satır.
- **Yazıyı kopyala** (OCR) ve **QR kodu oku**. **Sor'da bu resmi sor:** seçilen alan çentikteki Sor'a eklenir.
- **Ekrana iğnele:** parça, her şeyin üstünde yüzen küçük bir pencere olur; `Ctrl` + `C` kopyalar, çift tıkla ya da `Esc` ile kapanır.
- **Bağlantı al:** görüntüyü kendi Cloudflare sunucunuza yükler, alan adı gerekmez (1 gün, 7 gün ya da silene kadar). Silmek için bağlantıyı hızlı aramaya yapıştırın.
- `Enter` ya da çift tık kopyalar, `Ctrl` + `S` `Resimler\Screenshots` içine kaydeder, `Ctrl` + `Z` geri alır, `Esc` kapatır.

### Ekran kaydı

`Alt` + `Shift` + `V`: alanı seçin, kayıt başlar. Aynı kısayol ya da **Durdur** ile biter; seçmeden `Enter` bütün ekranı kaydeder. **Bilgisayarın sesi** de kaydedilir, istersen **mikrofon** da: ikisi ayrı ayrı, kayıt sürerken bile açılıp kapanır. Saniyede 30 kare, en fazla 1 saat, MP4 olarak `Videolar\Portik` içine; işi varsa ekran kartı yapar. Diskte yer azalırsa kayıt kendisi durur. 100 MB'a kadar olan videolar için 1 ya da 7 günlük bağlantı alınabilir.

**Yazıya dök:** biten kaydı (ya da herhangi bir video ve ses dosyasını) kendi yapay zeka anahtarınla yazıya çevirir: Gemini, Groq, Mistral, OpenAI ya da OpenRouter. **Başlat**'a basınca yalnız ses gönderilir, görüntü gönderilmez. Yazıyı düzeltebilir, `.txt` olarak kaydedebilir ve Sor'daki yapay zekaya özetletebilirsin.

### Renk seçici

`Alt` + `Shift` + `C`: ekranda bir noktaya tıklayın, renk kodu panoya gelir.

### Dosya paylaşma

Hızlı aramada "dosya paylaş", ya da panodaki bir dosya kaydında `Ctrl` + `K` → "Bağlantı al". Dosya başına 100 MB, 1 ya da 7 gün. Bağlantı dosyayı indirir, tarayıcıda açmaz.

Paylaşılanlar **Sistem asistanı › Paylaşımlar**'dadır: kalan süre, kopyala, QR kod, aç, sil. Kendi Cloudflare hesabınızla çalışır: [Paylaşımı kurma](#paylaşımı-kurma-isteğe-bağlı).

## İndirmeler

`Alt` + `Shift` + `I`: bağlantı ya da magnet yapıştırın, `.torrent` ekleyin.

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/downloads-dark-tr.webp" /><img src="site/img/downloads-tr.webp" width="700" alt="İndirmeler" /></picture>

Motor olarak GPL-3.0 lisanslı [Mister Download Manager](https://github.com/anefzaoui/misterdownloadmanager) pencere açmadan çalışır (Portik'le gelmez; İndirmeler'i ilk açışında **İndir ve kur** düğmesiyle iner, Dönüştürücü de video ve ses için onu kullanır); yalnız bu bilgisayardan erişilir, iş bitince kapanır. Tarayıcı eklentisi açıkken arka planda kalır. Video aracı (yt-dlp) ilk videoda kendiliğinden iner.

- **Ekleme:** bağlantı, video, magnet, `.torrent`, sürükle bırak. Yedek adres: `adres | yedek | yedek`. İstenirse kopyalanan bağlantılar kendiliğinden yakalanır (pano geçmişi açıkken).
- **Link yakala:** bir sayfayı ya da metni tarar, türe göre süzüp seçtiklerinizi indirir; resim galerisi de indirir (gallery-dl ilk seferde onayınızla kurulur).
- **Video:** kalite, MP4 ya da MKV, yalnız ses (MP3), gömülü altyazı, bölümlere ayırma; inerken başını izleme. **Oynatma listesi:** 1080, 720, 480 ya da MP3.
- **Torrent:** inmeden önce dosya seçimi, eşler ve ülkeleri.
- **Kuyruk:** aynı anda inen sayısı ve parça sayısı (1-16), sıra, genel ve tek tek hız sınırı, tek indirmeye başlama saati. Zamanlayıcı bilgisayarı uyandırabilir; hepsi bitince uyku ya da kapatma, vazgeçilebilen bir geri sayımla.
- **Liste:** duraklat/sürdür, yeniden adlandır, klasörde göster, ara, bitenleri temizle. Yarım indirme kaldırılınca yarım dosyaları da silinir, biten dosya kalır. Disk yetmeyecekse ya da adres ikinci kez eklenirse uyarır.
- **Güvenlik:** biten dosyada SHA-256 ve verdiğiniz kodla karşılaştırma; kendi anahtarınızla VirusTotal sorgusu (yalnız kod gider, dosya yüklenmez).
- **Ayarlar:** türe göre klasörleme, arşiv açma (ZIP, RAR, 7z), siteye özel kurallar, kullanıcı adı isteyen siteler, HTTP proxy (torrent'te geçerli değil), istatistik.
- **Tarayıcı eklentisi:** penceredeki adımlarla eşleştirilir, tarayıcıdaki indirmeler Portik'e gelir.
- **Telefondan erişim:** aynı ev ağında, ekrandaki adres ve kodla. Modemde port açmayın.

Ülke bilgisi: [IP Geolocation by DB-IP](https://db-ip.com), CC BY 4.0.

## Çeviri

| Yol | Nasıl |
| --- | --- |
| Ekrandan | `Alt` + `Shift` + `T`, yazıyı seçin; resim ve videodaki yazı da olur |
| Seçili yazı | Herhangi bir programda seçip `Alt` + `Shift` + `D`; `Enter` kopyalar, `Shift` + `Enter` yerine yapıştırır |
| Yazarak | `Alt` + `Shift` + `Y`: çentikte yazın, anında çevrilir (en çok 800 harf); 22 dil ya da otomatik TR ⇄ EN; `Enter` kopyalar |
| Panodan | Kayıtta `Ctrl` + `K` → Çevir |
| Şarkı sözü | Müzik sayfasındaki sözler satır satır çevrilir |

Kimin çevireceğini **Ayarlar › Sor ve çeviri**'de seçersiniz: [Sor](#sor)'daki yapay zeka, DeepL, başka bir sağlayıcı ya da kendi Cloudflare sunucunuz. Sunucu yalnız Türkçe ve İngilizce çevirir; diğer dilleri, cevap vermezse yazarak çeviriyi ve şarkı sözlerini de Sor'daki yapay zeka çevirir.

<img src="site/img/notch-translate-tr.webp" width="480" alt="Yazarak çeviri" />

## Sor

<img src="docs/screenshots/notch-ask-tr.webp" width="400" alt="Sor" />

`Alt` + `Shift` + `A`: çentikte bir şey sorun. Önceden seçtiğiniz yazı soruya eklenir; kutunun yanındaki pano düğmesi son kopyalananı ekler. Ardından sorulanlar konuşmayı sürdürür. Konuşma çentik kapansa da durur, Portik kapanınca silinir. Cevaba çift tık kopyalar, çöp kutusu konuşmayı temizler.

- **Resim:** `Ctrl+V` ya da pano düğmesi kopyaladığınız resmi soruya ekler; ekran görüntüsü aracındaki konuşma balonu seçtiğiniz alanı Sor'a gönderir. Bir konuşmada en çok 4 resim. Resimler küçültülüp seçtiğiniz yapay zeka hizmetine gider. Her model resim görmez; görmeyen bir model seçiliyse Sor bunu söyler.
- Cevabı, **Ayarlar › Sor ve çeviri**'de seçtiğiniz yapay zeka verir. Sayfa anahtarı nereden alacağınızı adım adım gösterir.
  - Ücretsiz başlanabilenler: Gemini, Groq, Mistral, NVIDIA
  - Bakiye yüklenenler: OpenRouter, ChatGPT (OpenAI), Claude, DeepSeek, Kimi (Moonshot AI), MiniMax, GLM (Z.ai)
  - Bilgisayarınızda çalışanlar: Ollama, LM Studio, [OpenCode](https://opencode.ai)
  - OpenAI biçimini konuşan başka bir hizmet, adresiyle
- API anahtarı, ChatGPT Plus ya da Claude Pro gibi aboneliklerden ayrıdır; kullanım ücretini sağlayıcı alır. Bazılarının ücretsiz sınırı vardır; Ollama ve LM Studio ücretsizdir, anahtar istemez.
- Anahtar Windows'un kimlik kasasında durur, yalnız kendi hizmetine gönderilir; ayar yedeğine ve tanılamaya girmez.
- Dosyalarınızı göremez ve değiştiremez. OpenCode da boş bir klasörde, yalnız okuma ("plan") kipinde çalışır.
- OpenCode seçiliyse ve [Argus](https://github.com/Ray-lea/Argus) kuruluysa (ve Argus'ta AI erişimi açıksa) "bilgisayarım neden yavaş" gibi soruları canlı süreç ve geçmiş verisine bakarak yanıtlar.

## Dönüştürücü

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/converter-dark-tr.webp" /><img src="docs/screenshots/converter-tr.webp" width="620" alt="Dönüştürücü" /></picture>

**Dock › Araçlar › Dönüştürücü**, **Ayarlar › Araçlar** ya da hızlı aramada "dönüştür". Dosyaları bırakın, biçimi seçin; sonuç asıl dosyanın yanına kaydedilir, asıl dosya değişmez. Hiçbir şey internete yüklenmez.

| Dosya | Ne olabilir |
| --- | --- |
| Resim (PNG, JPG, WebP, BMP, GIF, ICO, TIFF, HEIC, AVIF) | PDF (istenirse hepsi tek dosyada), JPG, PNG, WebP, ICO, GIF, BMP, TIFF; istenirse küçültülür |
| PDF | Sayfa sayfa JPG ya da PNG; Word kuruluysa DOCX |
| Video (MP4, MOV, MKV, WebM, FLV, TS, 3GP) | MP4, MKV, WebM, MOV, GIF (en çok 60 saniye) ya da yalnız sesi |
| Ses (MP3, M4A, AAC, WAV, FLAC, OGG, Opus, AC3) | MP3, M4A, WAV, FLAC, Opus |
| Eski Windows dosyaları (AVI, WMV, WMA) | MP4, MP3, M4A, WAV |
| Yazı, Markdown, HTML | PDF; yazı ve Markdown ayrıca HTML |
| Word, Excel, PowerPoint, OpenDocument, RTF, CSV | PDF ve birbirleri (DOCX, ODT, RTF, TXT; XLSX, ODS, CSV; PPTX, ODP). Microsoft Office ya da LibreOffice kurulu olmalı |

## Araç kutusu

**Ayarlar › Araçlar › Araç kutusu** ya da dock'un araçlar paneli. Kenarda arama ile 18 araç; hepsi bu bilgisayarda çalışır. Panoda JSON, JWT ya da zaman damgası varsa doğrudan o araçla açılır.

| Grup | Araçlar |
| --- | --- |
| Dönüştür | Zaman damgası, Base64, URL, Renk (HEX/RGB/HSL), Harf biçimi (BÜYÜK, küçük, Baş Harfler, camelCase, snake_case, kebab-case) |
| İncele | JSON düzenle (girinti, sıkıştırma, anahtar sıralama), JWT aç (süresini gösterir, imzayı doğrulamaz), Karşılaştır (iki metin ya da JSON), Regex, Cron (açıklama ve sonraki zamanlar) |
| Üret | Hash (MD5, SHA1/256/512), Şifre (uzunluk ve karakter türleri; kopyalanınca geçmişe düşmez), UUID, Lorem Ipsum |
| Sistem | Portlar (hangi program hangi portu dinliyor, kapat), Dosya kilidi (dosyayı kim kullanıyor), Çalışma modları (İş, Oyun…: programlar, pencere düzeni, ses ve odak tek basışta; araçlar panelinden, hızlı aramadan ya da kısayolla; hiçbir programı kapatmaz), Pencere düzeni (pencere yerlerini kaydet, geri getir; istersen monitör takılınca ve Portik açılınca kendiliğinden) |

<table>
<tr>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="site/img/toolbox-dark-tr.webp" /><img src="site/img/toolbox-tr.webp" alt="JSON düzenle" /></picture></td>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tool-diff-dark-tr.webp" /><img src="docs/screenshots/tool-diff-tr.webp" alt="Karşılaştır" /></picture></td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tool-regex-dark-tr.webp" /><img src="docs/screenshots/tool-regex-tr.webp" alt="Regex" /></picture></td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tool-ports-dark-tr.webp" /><img src="docs/screenshots/tool-ports-tr.webp" alt="Portlar" /></picture></td>
</tr>
</table>

## Takvim ve zaman

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/calendar-dark-tr.webp" /><img src="site/img/calendar-tr.webp" width="700" alt="Takvim" /></picture>

Dock'taki takvim simgesinden ya da saatten, çentikteki takvim sayfasından ya da tepsi menüsünden açılır.

- **Görünümler:** gün, hafta, ay ve ajanda. Güne çift tık o günü açar; istenmeyen takvimler gizlenir.
- **Resmî tatiller:** Türkiye'nin resmî tatilleri ve arifeleriyle dinî bayramlar (2030'a kadar) kırmızı görünür. Türkçe arayüzde baştan açıktır; Ayarlar › Çentik'ten kapatılır.
- **Etkinlik ve görev:** başlık, yer, saat ya da tüm gün etkinlik ekle, düzenle, sil; tarihli görevler. Portik takvimi ve görevler yalnız bu bilgisayarda durur; yeni etkinliği isterseniz CalDAV hesabındaki bir takvime eklersiniz.
- **Uyarılar:** etkinlikten önce çentikte kart (baştan 10 dakika; Ayarlar › Çentik), toplantı bağlantısı varsa **Katıl** düğmesi. Tarihli görevler saatinde (yoksa 09:00) hatırlatılır ve her gün, hafta içi, her hafta, ay ya da yıl tekrarlanabilir.
- **Eşitleme:** Google, iCloud, Outlook, Proton ve Nextcloud takvim bağlantıları (ICS) ve birden çok CalDAV hesabı (ör. OpenCloud). CalDAV hesaplarındaki (Nextcloud, iCloud, OpenCloud, Fastmail…) etkinlikler Portik'te **değiştirilir ve silinir**, değişiklik takvim sunucusuna yazılır; tekrarlananlarda yalnız o gün ya da tümü seçilir. Bağlantıyla eklenen takvimler (Google ve Outlook dahil) **yalnız okunur**. Bilgileri Windows Kimlik Bilgisi Yöneticisi'nde saklanır. Ayarlar › Çentik › Takvim Senkronizasyonu.
- **Zaman:** zamanlayıcı, kronometre, Pomodoro; istenirse ikinci saat.

## Sistem asistanı

<table>
<tr>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="site/img/assistant-dark-tr.webp" /><img src="site/img/assistant-tr.webp" alt="Uygulama kullanımı" /></picture></td>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/graphs-dark-tr.webp" /><img src="docs/screenshots/graphs-tr.webp" alt="Grafikler" /></picture></td>
</tr>
</table>

| Sekme | İçerik |
| --- | --- |
| Kullanım | Hangi uygulama ne kadar önde kaldı; 5 dakika dokunulmazsa sayım durur. Uygulamaya günlük süre sınırı koyabilirsiniz: dolunca çentikte uyarı çıkar, uygulama kapatılmaz. Penceresi açık uygulamaların ne kadardır açık olduğu da görünür |
| Özet | Hafta hafta, öncekiyle karşılaştırmalı |
| Klavye ve fare | Tuş ısı haritası ve tıklama sayıları (yalnız sayı; yazdıklarınız kaydedilmez, sayım durdurulabilir) |
| Olaylar | Bellek artışı, yüksek CPU, ısıdan yavaşlama, azalan disk, FPS düşüşü; olası nedeniyle |
| Grafik | CPU, GPU, RAM, sıcaklık, hız, indirme, disk, FPS; son 15 dakika, 1 ya da 6 saat |
| Bellek | En çok kullananlar; birinin ya da hepsinin belleğini küçült |
| Açılış programları | Bilgisayarla birlikte açılan programlar; tek düğmeyle kapat ya da yeniden aç. Program silinmez |
| Program kaldırma | Kurulu programlar ve Microsoft Store uygulamaları; ara, boyuta ya da tarihe göre sırala, kaldır. Programın kendi kaldırıcısı açılır |
| Temizlik | 2 günden eski geçici dosyalar, tarayıcı ve geliştirici önbellekleri, çökme kayıtları, kurulum artıkları. Seçtikleriniz kalıcı silinir, Geri Dönüşüm Kutusu'na gitmez |
| Disk | Sürücü ya da klasörde neyin yer kapladığının haritası, kopya dosya bulucu ve disklerin sağlık durumu (yalnız okur). Seçtikleriniz Geri Dönüşüm Kutusu'na taşınır, yer kutu boşaltılınca açılır; Windows ve program klasörleri buradan silinmez |
| Paylaşımlar | Sunucunuzdaki görüntü ve dosyalar: kalan süre, kopyala, QR kod, aç, sil |
| İnternet hızı | İndirme, yükleme, gecikme; son 5 sonuç. M-Lab ile ölçülür ([gizlilik](PRIVACY.md)) |

## Widget'lar

Masaüstünde duran 16 küçük pencere. **Dock › Araçlar › Widget'lar**'dan eklenir, sürükleyip taşınır, köşeden boyutlandırılır; hava, sistem ve müzik büyüdükçe daha çok şey gösterir. 3 ayrı sayfa ve 5 görünüm vardır: Şeffaf, Buğulu, Mat cam, Sıvı cam, Düz.

<p>
<img src="site/img/widget-weather-tr.webp" width="270" alt="Hava durumu" />
<img src="site/img/widget-system-tr.webp" width="270" alt="Sistem" />
<img src="site/img/widget-music-tr.webp" width="270" alt="Müzik" />
<img src="docs/screenshots/widget-calendar-tr.webp" width="270" alt="Takvim" />
<img src="docs/screenshots/widget-usage-tr.webp" width="270" alt="Yapay zeka kullanımı" />
<img src="site/img/widget-todo-tr.webp" width="200" alt="Yapılacaklar" />
</p>

- **Zaman ve hava:** Saat, Hava durumu, Takvim
- **Sistem:** Sistem (tıklayınca asistan açılır), İşlemler, Docker, Oyun özeti (2 dakikadan uzun oyunların FPS, takılma ve sıcaklığı; FPS için Windows'ta "Performans Günlüğü Kullanıcıları" grubunda olmanız gerekir)
- **Medya:** Müzik, Şarkı tanı, Ses (seviye ve çıkış cihazı)
- **Üretkenlik:** Not, Yapılacaklar, Zamanlayıcı (5, 10, 25 dakika)
- **Yapay zeka ve piyasa:** Yapay zeka ajanı, Yapay zeka kullanımı, Piyasa (altın, gümüş, döviz ve seçtiğin coinler, fiyat uyarılarıyla)

**Yapay zeka kullanımı:** widget, Claude Code'u ve anahtarını eklediğiniz her sağlayıcıyı alt alta gösterir; liste kaydırılır. Tıklayınca açılan pencere limitleri, bakiyeyi ve son 24 saat, 7, 30 ya da 90 günün token'larını sağlayıcıya, modele ve güne göre gösterir. OpenRouter, DeepSeek, Kimi, DeepL ve Groq kalan kullanımı bildirir; diğerlerinde yalnız Portik'ten geçen token'lar sayılır.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/usage-dark-tr.webp" /><img src="docs/screenshots/usage-tr.webp" width="700" alt="Yapay zeka kullanımı penceresi" /></picture>

### Şarkı tanıma

**Dock › Araçlar › Şarkı tanı** ya da widget'ında **Dinle**. Mikrofonu değil bilgisayarda çalan sesi dinler, şarkıyı kapağıyla bulur, Spotify ya da YouTube Music'te açar. Bulunanlar listede kalır.

## Yapay zeka ajanları

Claude Code ya da başka bir ajan çalışırken çentikte durumunu gösterir (çalışıyor, onay bekliyor, bitti, hata); izin sorularını çentikten yanıtlayabilirsiniz. Beklerken, bitince ve hata olunca ses çalabilir. Kendi betiğiniz de `portik.exe agent notify` ile bildirim gönderebilir.

Açmak için **Ayarlar › Çentik › Yapay zeka ajanları**. Portik kancalarını `~/.claude/settings.json` içine ekler, kapatınca çıkarır; açık Claude Code oturumlarını yeniden başlatın. Ayrıntı: [docs/agents.md](docs/agents.md).

## Görünüm ve ayarlar

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/settings-dark-tr.webp" /><img src="docs/screenshots/settings-tr.webp" width="700" alt="Ayarlar" /></picture>

- Tüm pencerelerde, çentikte, dock'ta ve widget'larda aynı tasarım dili.
- **Stil:** Düz, Buzlu Cam, Sıvı Cam, Material You; cam stillerde duvar kağıdı arkadan görünebilir.
- **Tema:** Portik'in gündüz ve gece renkleri (varsayılan), koyu, açık, Windows'a uyan, kendi renginiz ya da vurguya uyan; 9 hazır tema; vurgu rengi, opaklık, doygunluk, parlaklık; Windows vurgu rengine eşleme; kar yağan kış teması.
- **Ölçek:** %80 ile %130 arası; ekranın üst köşelerini yuvarlatma.
- **Dil:** Türkçe, İngilizce, Almanca, İspanyolca, Fransızca, Lehçe, Çince, Arapça. Pano, indirmeler, araç kutusu gibi Portik'e eklenen ekranlar Türkçe dışında İngilizce görünür.
- **Hafif mod** (varsayılan kapalı): zayıf bilgisayarlar için saydamlığı, bulanıklığı, animasyonları ve ışıltıları kapatır; müzik çubukları, sistem ölçerleri, dock önizlemeleri ve masaüstü widget'ları için ayrıca seçim yapılır. Kapatınca kendi ayarlarınız aynen geri gelir.
- **Oyun modu** (varsayılan kapalı): tam ekran bir uygulama öndeyken çentik ve dock gizlenir, klavye ve fare dinleme durur.
- **Oyunu hızlandır** (varsayılan kapalı): tam ekran bir oyun öndeyken ona diğer programlardan önce işlemci verilir ve Windows bildirimleri susturulur; oyundan çıkınca ikisi de geri alınır. Oyun sırasında gelen bildirimler sonradan da görünmeyebilir. Oyunun dosyalarına ve belleğine dokunulmaz. Hile koruması (EasyAntiCheat, BattlEye, Vanguard, FACEIT) olan oyunlarda yalnız bildirimler susar. Kazanç bilgisayara göre değişir; güçlü bir bilgisayarda fark görmeyebilirsiniz.
- **Bellek tasarrufu:** kullanılmayan belleği geri verir. Maksimum seçeneği ekran kartını kullanmayarak yaklaşık 140 MB daha kazandırır, yeniden başlatma ister.
- **Genel:** açılışta başlatma, 24 saat biçimi, haftanın ilk günü, düşük pil sınırı, eski görünüm için Klasik Mod.
- **Başka bilgisayara taşıma ve yedek:** ayarlar, dock, simgeler, widget'lar, notlar, Portik takvimi ve hazır metinler tek dosyada. İsterseniz yapay zekâ anahtarları, takvim hesapları ve paylaşım sunucusu da girer; o zaman dosya sizin parolanızla şifrelenir (AES-256). İçe aktarmadan önce yedek alınır, tek tıkla geri alınır. Pano geçmişi taşınmaz.
- **Sıfırlama ve kaldırma:** Ayarlar › Hakkında.
- **Yardım:** ayarlarda arama (`Ctrl` + `F`), **Rehber**, yeniden oynatılabilen tur, tanılama ve günlükler.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/guide-dark-tr.webp" /><img src="docs/screenshots/guide-tr.webp" width="700" alt="Ayarlar › Rehber" /></picture>

Tüm ayar anahtarları: [SETTINGS.md](SETTINGS.md).

## Kurulum

1. [Releases](https://github.com/admayz/portik/releases/latest) sayfasından `Portik-Setup-<sürüm>.exe` dosyasını indirin ve açın.
2. Windows "bilinmeyen yayıncı" uyarısı verirse **Ek bilgi**'ye, sonra **Yine de çalıştır**'a tıklayın. Portik'in ücretli bir imza sertifikası yoktur. Dosyayı doğrulamak için SHA-256 kodunu aynı sayfadaki `SHA256SUMS.txt` ile karşılaştırabilirsiniz.

Kurmadan kullanmak için aynı sayfada `portable` adlı bir zip de vardır.

**Gerekenler:** 64 bit Windows 11 ve WebView2 (Windows 11 ile gelir). En az 4 GB bellek önerilir. Windows 10'da ve 4 GB bellekli bir bilgisayarda henüz denenmedi.

### Güncellemeler

Yeni sürümler [Releases](https://github.com/admayz/portik/releases) sayfasında çıkar. Ayarlar > Hakkında'da **Otomatik Güncelleme** açıksa Portik açılırken yeni sürümü indirip kendisi kurar. Bozuk bir sürüm herkese yayılmasın diye yalnız en az 24 saat önce çıkmış sürümler kendiliğinden kurulur; aynı sayfadaki düğmeyle beklemeden güncellenir. Otomatik Güncelleme başta kapalıdır. Kurulmadan çalışan (taşınabilir ya da elle derlenen) kopyada güncelleme yalnız Releases sayfasını açar.

Portik açık kaldıkça günde bir yeni sürüm arar ve yalnız haber verir; çalışırken kendiliğinden kurmaz.

Güncellemeden sonraki ilk açılışta Portik, o sürümde eklenenleri ve düzeltilen hataları gösterir; hepsi Ayarlar > Hakkında > **Yenilikler**'de durur.

Yeni sürüm çıkarmak için: [docs/releasing.md](docs/releasing.md).

### Kaynaktan derleme

[Rust](https://rustup.rs/) ve [Bun](https://bun.sh/) gerekir.

```powershell
bun install
```

```powershell
bun run tauri build --no-bundle
```

Çıkan dosya: `src-tauri\target\release\portik.exe`.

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

"Bağlantı al" ve dosya paylaşma kendi Cloudflare hesabınızı kullanır. **Ayarlar › Sor ve çeviri › Kurulumu başlat** sizi adım adım götürür: hesap açma, R2 depolamayı etkinleştirme (kart ister, ayda 10 GB'a kadar ücretsizdir), izinleri hazır gelen bir anahtar oluşturma. Gerisini Portik kurar ve ücretsiz bir `workers.dev` adresi verir; alan adı gerekmez.

Kendi alan adınızı kullanmak isterseniz (DNS'i Cloudflare'de olmalı) kaynak klasöründeki betiği çalıştırın:

```powershell
powershell -ExecutionPolicy Bypass -File .\share\setup.ps1
```

Betik Cloudflare'e giriş ister, depoyu ve [Worker](share/worker.js)'ı kurar, anahtarı üretip `share.json` dosyasına yazar.

## Gizlilik

Verileriniz `%APPDATA%\com.admayz.portik` içinde, kendi bilgisayarınızda durur. İnternete çıkan özellikler:

- **Şarkı tanıma:** sesin parmak izi Shazam'a gider (sesin kendisi değil).
- **Sor:** sorunuz, eklediğiniz yazı ve resimler ve o konuşma, ayarlarda seçtiğiniz yapay zeka hizmetine gider.
- **Şarkı sözü:** şarkının adı ve sanatçısı [LRCLIB](https://lrclib.net)'e gider.
- **Çeviri:** çevirdiğiniz yazı çeviri için seçtiğiniz hizmete ya da kendi Worker'ınıza gider (görüntü gitmez).
- **Bağlantı al:** seçtiğiniz görüntü ya da dosya kendi sunucunuza yüklenir; bağlantıyı bilen görebilir.
- **İndirmeler:** indirdiğiniz sitelere; motor ilk kurulumda GitHub'dan iner; VirusTotal'a yalnız dosya kodu.
- **Claude kullanımı:** widget'ı ve penceresi, bu bilgisayardaki Claude Code oturum anahtarını (`~/.claude/.credentials.json`) okur ve limitleri sormak için yalnız Anthropic'e (`api.anthropic.com`) gönderir. Anahtar saklanmaz.
- **Hava durumu ve hava kalitesi:** konumunuz Open-Meteo'ya gider. Şehir seçmediyseniz konum IP adresinden bulunur: ipapi.co, freeipapi.com, ipwho.is ya da get.geojs.io.
- **Kur ve piyasa:** xaus.com (altın, gümüş, dolar), open.er-api.com ve CoinGecko'dan okunur.
- **Takvim eşitleme:** eklediğiniz takvim sunucularına.
- **Bağlantı denetimi:** internet uyarısı ve ping göstergesi 1.1.1.1, 8.8.8.8 ve www.msftconnecttest.com adreslerine kısa bağlantı kurar; içinde bilgi yoktur.
- **Yayın uyarısı:** yalnız kanal yazdıysanız Kick ve Twitch'e sorulur.
- **Yapay zeka kullanımı:** OpenRouter, DeepSeek, Kimi ve DeepL'e bakiyeniz ya da sınırınız kendi anahtarınızla sorulur.
- **Telefon paneli:** telefonla bilgisayar ev ağınızda doğrudan konuşur. Slack sayfasını bağlarsanız okunmamış mesajlar Slack'ten okunur, Discord ise bilgisayardaki Discord uygulamasından okunur; bağlanırken ve oturum yenilenirken discord.com'a gidilir.
- **Güncelleme denetimi:** GitHub'daki sürümlere bakılır.
- **İnternet hız testi:** yalnız siz başlatınca M-Lab'e bağlanır. M-Lab IP adresinizi, tarihi ve sonucu herkese açık yayımlar: [PRIVACY.md](PRIVACY.md).

## Sorun çıkarsa

- **Açılmıyor:** antivirüs (ör. Norton) exe'yi karantinaya almış olabilir; geri yükleyip `%LOCALAPPDATA%\Programs\Portik` klasörünü istisnaya ekleyin.
- **Günlük:** `%APPDATA%\com.admayz.portik\logs\portik.log` ya da **Ayarlar › Tanılama**.
- **Sor cevap vermiyor:** **Ayarlar › Sor ve çeviri**'de bir yapay zeka seçili ve anahtarı kayıtlı olmalı. OpenCode seçiliyse kurulu ve giriş yapılmış olmalı.

## Lisans ve teşekkür

[GPLv3](LICENSE).

Portik, [Nectar](https://github.com/sonder-studio/Nectar)'ın (1.14.0) değiştirilmiş bir sürümüdür; Nectar da Bloom'dan türemiştir.

- [Nectar](https://github.com/sonder-studio/Nectar): kua8 ve katkıda bulunanlar
- [Bloom](https://github.com/SehajveerSingh2005/bloom): Sehajveer Singh, ilk fikir ve kod
- [Smooth](https://github.com/fursonek/smooth): görev çubuğu ilerleme bildirimlerini okuma yöntemi (GPL-3.0)
- [SongRec](https://github.com/marin-m/SongRec): şarkı tanıma algoritması (GPL-3.0)
- [Mister Download Manager](https://github.com/anefzaoui/misterdownloadmanager): indirme motoru (GPL-3.0); isteyince kendi GitHub sayfasından değiştirilmeden iner
