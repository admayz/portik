# Contributing to Portik

Thanks for wanting to help. Bug reports, ideas, translations and pull requests are all welcome.

## Before you start

- **Found a bug?** Open an [issue](https://github.com/admayz/portik/issues/new/choose) with the bug form. The version, your Windows build, and **Copy Diagnostics** from Settings > Diagnostics make a big difference.
- **Have a question or an idea?** Start a [discussion](https://github.com/admayz/portik/discussions) first, or a feature request if it is concrete.
- **Want to send a pull request for a new feature?** Please open an issue or discussion first so we can agree on it before you spend time on it. Bug fixes, translations and documentation fixes can go straight to a pull request.
- **Security problem?** Do not open an issue. Report it privately in the [Security tab](https://github.com/admayz/portik?tab=security-ov-file#).

## Setting up

You need [Rust](https://rustup.rs/) and [Bun](https://bun.sh/), on Windows.

```bash
git clone https://github.com/admayz/portik.git
cd Portik
bun install
bun run tauri dev
```

Useful checks before you push:

```bash
npx tsc --noEmit
cd src-tauri && cargo test --bin portik
```

To try a release build, run `bun run tauri build --no-bundle`. The exe is `src-tauri/target/release/portik.exe`. For Downloads, run `./scripts/get-engine.ps1` and copy `engine/mdm` beside that exe.

## Pull requests

- Every change reaches `main` through a pull request, and is merged only after the **Tests passed** and **Claude review** (done by OpenCode, the name is an old one) checks are green. If a review finding is wrong, say why in the description and re-run the check.
- Keep one change per pull request. A small, focused change is reviewed much faster.
- Say what changed and why, and which Windows version and monitor setup you tested on.
- Test on a real build. Many things, like the dock, the taskbar and the tray flyout, behave differently in a dev server than in the real app.
- If you add or change a `portik-*` setting, document it in [SETTINGS.md](SETTINGS.md) in the same pull request.
- If you add, change or remove a feature, update [README.md](README.md), [README.en.md](README.en.md) and the in-app guide (`src/settings/guide.ts`) in the same pull request.
- User-facing text goes in `src/locales/en.json`. Add the same keys to the other languages if you can; missing keys fall back to English.
- Keep code comments to a minimum. Match the style of the code around your change.
- Do not commit generated files, build output or your own settings.

## Translations

Translations live in `src/locales/<code>.json`. To add a language, add the file, list it in `src/i18n.ts`, and add it to `LOCALES` in `src-tauri/src/i18n.rs` so the tray menu is translated too. A partial translation is fine.

## License

Portik is licensed under the [GPLv3](LICENSE). By sending a pull request you agree that your contribution is released under the same license. Portik is a modified version of [Nectar](https://github.com/sonder-studio/Nectar) by kua8 and contributors, which is a fork of [Bloom](https://github.com/SehajveerSingh2005/bloom) by Sehajveer Singh.
