# Geliştirici araçları penceresi (tasarım ve plan)

**Amaç:** DevToys'taki 9 araç Portik'ten tek tuşla açılsın: zaman damgası, cron, Base64, JWT, JSON, hash, şifre, UUID, Lorem Ipsum.

**Yaklaşımlar:** A) tek pencere, solda liste (seçildi); B) Alt+Space komutları (çok satırlı metne uygun değil); C) notch sekmesi (dar).

**Kurallar:** her şey yerel hesaplanır; yeni bağımlılık yok; pencere yalnızca açılınca oluşur.
JWT yalnızca çözülür, UUID yalnızca v4, hash'te HMAC yok. Oluşturulan şifre pano geçmişine yazılmaz.
Panodaki JSON/JWT/zaman damgası ilgili aracı dolu açar.

**Dosyalar**
- `src/devTools.ts`: saf hesaplar; `scripts/dev-tools.check.ts`: kontrolü
- `devtools.html`, `src/DevToolsPage.tsx`, `src/DevToolsPage.css`: pencere
- `on_demand_windows.rs` (pencere + `open_devtools_window`), `clipboard.rs` (`copy_secret`), `main_windows.rs`, `vite.config.ts`
- `DockStatus.tsx` (Araçlar menüsü), `SearchPage.tsx` (Alt+Space), `uiEnglish.ts`
