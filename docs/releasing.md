# Yeni sürüm çıkarmak

1. `bun run bump 1.1.0` ile numarayı artır: küçük düzeltme `1.0.1`, yeni özellik `1.1.0`, büyük değişiklik `2.0.0`.
2. [src/changelog.json](../src/changelog.json) dosyasının başına bu sürümü ekle: `added` eklenenler, `fixed` düzeltilen hatalar, Türkçe ve İngilizce. Aynı yazı uygulamadaki Yenilikler sayfasında ve GitHub'daki sürümde görünür. Yazılmazsa testler geçmez.
3. Bunları bir PR ile `main`'e birleştir.

Gerisi kendiliğinden olur: `main`'in testleri geçince Portik derlenir, imzalanır ve [Releases](https://github.com/admayz/portik/releases) sayfasında yayınlanır. Numara artmadıysa hiçbir şey yayınlanmaz. Otomatik güncellemesi açık olanlar sürümü yayından 24 saat sonra, Portik'in ilk açılışında alır.

- **Tanıtım sitesi** (https://admayz.github.io/portik/) yayından sonra kendini yeniler: indirme düğmesi, özellik listesi ve sürüm notları son sürümden gelir. Sayfanın yazıları [site/texts.ts](../site/texts.ts) içinde; resimler `node scripts/site-shots.mjs` ile örnek verilerle yeniden çekilir.
- **İlk sürüm** elle başlatılır: [Actions > Release](https://github.com/admayz/portik/actions/workflows/release.yml) sayfasında **Run workflow**. Yarıda kalan bir yayın da böyle yeniden başlatılır.
- **Ön sürüm:** changelog kaydına `"prerelease": true` ekle. Yalnız "Ön sürümleri al" ayarı açık olanlara, 24 saat beklemeden gider.
- **Deneme:** Run workflow'da `dry_run` işaretlenirse her şey derlenir, güncelleme kurucusu denenir, hiçbir şey yayınlanmaz.

## Güncelleme anahtarı

Güncellemeler imzalıdır. Gizli anahtar deponun `TAURI_SIGNING_PRIVATE_KEY` sırrında ve yayıncının bilgisayarında (`%USERPROFILE%\.tauri\portik.key`) durur, açık anahtar `src-tauri/tauri.conf.json` içindedir. **Gizli anahtarı yedekle, kimseyle paylaşma.** Kaybolursa kurulu kopyalar yeni güncellemeleri kabul etmez, herkesin yeni sürümü elle kurması gerekir.
