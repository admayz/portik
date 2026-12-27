# Yeni sürüm çıkarmak

Özellikler `main`'e kendi PR'larıyla girer; numarayı ve changelog'u değiştirmezler. Gerçek cihaz isteyen riskli olanlar (Bluetooth gibi) `main`'e girmeden önce de denenir. Sürüm ayrı bir PR'dır ve denenmeden birleştirilmez:

1. `main`'den yeni bir dal aç, `bun run bump 1.0.3` ile numarayı artır. Numaralar birer birer artar.
2. [src/changelog.json](../src/changelog.json) dosyasının başına bu sürümü ekle: `added` eklenenler, `fixed` düzeltilen hatalar, Türkçe ve İngilizce. Aynı yazı uygulamadaki Yenilikler sayfasında ve GitHub'daki sürümde görünür. Yazılmazsa testler geçmez.
3. Dalı **taslak PR** olarak aç.
4. **Deneme sürümünü derle:** [Actions > Release](https://github.com/admayz/portik/actions/workflows/release.yml) sayfasında **Run workflow**, bu dalı seç, `dry_run` işaretle. Hiçbir şey yayınlanmaz; dosyalar çalışmanın sayfasındaki `portik-trial` içindedir ve 3 gün durur.
5. **Deneme sürümünü gerçek bir bilgisayara kurup dene.** Sorun çıkarsa düzelt, 4. adımdan yeniden başla. Bu sırada `main`'e başka bir şey birleşirse dalı güncelle ve yeniden dene, çünkü yayınlanan o olur.
6. Deneme iyiyse PR'ı hazır yap ve birleştir. Birleştirmek yayınlamaktır.

Gerisi kendiliğinden olur: `main`'in testleri geçince Portik derlenir, imzalanır ve [Releases](https://github.com/admayz/portik/releases) sayfasında yayınlanır. Numara artmadıysa hiçbir şey yayınlanmaz. Otomatik güncellemesi açık olanlar sürümü yayından 24 saat sonra, Portik'in ilk açılışında alır.

- **Tanıtım sitesi** (https://admayz.github.io/portik/) yayından sonra kendini yeniler: indirme düğmesi, özellik listesi ve sürüm notları son sürümden gelir. Sayfanın yazıları [site/texts.ts](../site/texts.ts) içinde; resimler `node scripts/site-shots.mjs` ile örnek verilerle yeniden çekilir.
- **İlk sürüm** elle başlatılır: [Actions > Release](https://github.com/admayz/portik/actions/workflows/release.yml) sayfasında **Run workflow**. Yarıda kalan bir yayın da böyle yeniden başlatılır.
- **Ön sürüm:** changelog kaydına `"prerelease": true` ekle. Yalnız "Ön sürümleri al" ayarı açık olanlara, 24 saat beklemeden gider.

## Güncelleme anahtarı

Güncellemeler imzalıdır. Gizli anahtar deponun `TAURI_SIGNING_PRIVATE_KEY` sırrında ve yayıncının bilgisayarında (`%USERPROFILE%\.tauri\portik.key`) durur, açık anahtar `src-tauri/tauri.conf.json` içindedir. **Gizli anahtarı yedekle, kimseyle paylaşma.** Kaybolursa kurulu kopyalar yeni güncellemeleri kabul etmez, herkesin yeni sürümü elle kurması gerekir.
