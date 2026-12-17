<div align="center">

<img src="docs/logo.png" width="112" alt="Portik" />

# Portik · personal edition

**A notch and a dock for Windows, with clipboard history, quick search, screenshots with drawing, widgets and a system assistant.**

[Türkçe](README.md) · **English**

<img src="docs/screenshots/desktop.jpg" width="860" alt="Portik: the open notch and the dock" />

</div>

Portik is a personal build on top of [kua8/Nectar](https://github.com/kua8/Nectar) (1.14.0). Everything under "Added in Portik" is specific to it. The interface of these additions is in Turkish.

## Screens

<table>
<tr>
<td align="center" width="50%"><img src="docs/screenshots/en-settings.png" alt="Tools and settings" /><br /><sub>Tools and settings</sub></td>
<td align="center" width="50%"><img src="docs/screenshots/en-downloads.png" alt="Downloads" /><br /><sub>Downloads</sub></td>
</tr>
<tr>
<td align="center" width="50%"><img src="docs/screenshots/en-clipboard.png" alt="Clipboard history" /><br /><sub>Clipboard history</sub></td>
<td align="center" width="50%"><img src="docs/screenshots/search.png" alt="Quick search" /><br /><sub>Quick search</sub></td>
</tr>
<tr>
<td align="center" width="50%"><img src="docs/screenshots/assistant.png" alt="System assistant" /><br /><sub>System assistant</sub></td>
<td align="center" width="50%"><img src="docs/screenshots/graphs.png" alt="System graphs" /><br /><sub>System graphs</sub></td>
</tr>
<tr>
<td align="center" width="50%"><img src="docs/screenshots/calendar.png" alt="Calendar" /><br /><sub>Calendar</sub></td>
<td align="center" width="50%"><img src="docs/screenshots/translate.png" alt="Translation" /><br /><sub>Translation</sub></td>
</tr>
</table>

### Widgets

<p>
<img src="docs/screenshots/widget-weather.png" width="270" alt="Widgets weather" />
<img src="docs/screenshots/widget-system.png" width="270" alt="Widgets system" />
<img src="docs/screenshots/widget-music.png" width="270" alt="Widgets music" />
<img src="docs/screenshots/widget-calendar.png" width="270" alt="Widgets calendar" />
<img src="docs/screenshots/widget-todo.png" width="270" alt="Widgets todo" />
</p>

## Shortcuts

| Shortcut | Action |
| --- | --- |
| `Shift` + `Alt` + `Space` | Quick search (`Alt` + `Space` if no other program holds it) |
| `Alt` + the key left of `1` | Clipboard history |
| `Alt` + `Shift` + `S` or `PrtSc` | Screenshot |
| `Alt` + `Shift` + `C` | Colour picker |
| `Alt` + `Shift` + `T` | Translate from screen |
| `Alt` + `Shift` + `D` | Translate the selected text |
| `Alt` + `Shift` + `V` | Screen recording (press again to stop) |
| `Alt` + `Shift` + `I` | Downloads |
| Middle click on a dock icon | Closes the running app |
| Middle click on empty dock space | Mutes or unmutes |

> Another program (Snipping Tool, Lightshot) may keep `PrtSc`. Use `Alt` + `Shift` + `S`, or close Lightshot and turn off "Use the Print Screen key to open screen capture" under Windows Settings › Accessibility › Keyboard.

## Added in this fork

### 🔍 Quick search
One box for:
- opening apps (the ones you use most come first),
- sums: `12*(3+1)`, `200*18%`,
- units: `10 km mil`, `100 c f`, `5 gb mb`,
- currency: `100 dolar`, `50 euro usd`,
- finding and pasting from clipboard history,
- opening sites and searching the web.

- Timers and reminders: `10 dk çay`, `1 saat 30 dk mola`, `17:30 toplantı`; the countdown shows in the notch. Type "zamanlayıcı" to cancel.
- Ready-made snippets: copy some text, save it with `+name`, paste it by typing `name`, remove it with `-name`.
- QR code: `qr` followed by text or a link. The screenshot toolbar reads a code on screen.
- Notch cards: download finished (open / show in folder), microphone in use, Caps Lock on/off.

### 📋 Clipboard history
- Text, links, colours, images and files, each shown differently.
- Search the text inside pictures (OCR).
- Pins, folders, multi-select paste.
- Colour conversion (HEX, RGB, HSL) and text actions (`Ctrl` + `K` or right click).
- Encrypted on disk (Windows DPAPI). Honours the "do not record" flag of password managers, and can be paused.
- Entries that are neither pinned nor filed are removed after 30 days.

### ✂️ Screenshot
Select a region, mark it up, copy or save.
- Pen, line, arrow, box, highlighter, text, numbered steps, blur.
- The **Numara** (number) button at the bottom selects the whole screen and starts numbering. The toolbar can be dragged out of the way.
- Numbered steps come in four shapes (circle, square, diamond, pin), in any of the colours and three sizes.
- **Copy text:** reads the writing in the selected area (OCR).
- **Pin to screen:** the piece floats above everything in a small window. Drag it; double click or `Esc` closes.
- **Get a link:** uploads the picture to your own domain (1 day, 7 days or until deleted) and copies the link. To remove it, paste the link into quick search. Setup below.
- `Enter` copies, `Ctrl` + `S` saves to `Pictures\Screenshots`, `Ctrl` + `Z` undoes, `Esc` closes.
- A copied screenshot also lands in the clipboard history.

### 🎬 Screen recording
`Alt` + `Shift` + `V`: drag over a region and recording starts (or use the camera button on the screenshot toolbar). The same shortcut or **Durdur** stops it. The MP4 goes to `Videos\Nectar`; the small window that follows gets a 1 or 7 day link. **No sound**, 5 minutes at most.

### ⬇️ Downloads
`Alt` + `Shift` + `I` (or "indirmeler" in search): paste a link or magnet, or add a `.torrent` file. The list shows progress and speed; pause, resume, show in folder, remove from the list. A thin line under the notch shows progress and a card appears when it finishes. Files go to the Downloads folder.

The engine is [Mister Download Manager](https://github.com/anefzaoui/misterdownloadmanager) (GPL-3.0) running without a window (an `mdm` folder next to Portik). It listens on this computer only and exits by itself when idle.

### 🎨 Colour picker
`Alt` + `Shift` + `C`: click a point on the screen and its colour code goes to the clipboard.

### 🌐 Translate from screen
`Alt` + `Shift` + `T`: select the writing and the Turkish (or English, if it is Turkish) appears beside it; `Enter` copies. Runs on Workers AI on your own Worker (daily free allowance); needs the sharing setup.

You can also select text in any program and press `Alt` + `Shift` + `D` (the clipboard history has a "Çevir" action too). `Enter` copies, `Shift` + `Enter` pastes over the selection.

### 📁 File sharing
Type "dosya paylaş" in quick search, or on a copied-files entry in the clipboard history press `Ctrl` + `K` and pick "Bağlantı al". Up to 100 MB per file, for 1 or 7 days. The link always downloads the file and never opens it in the browser. Needs the sharing setup.

### 📊 System assistant
| Tab | Contents |
| --- | --- |
| Usage | How long each app was open and in front |
| Summary | The last 7 days against the week before, plus a weekly notch notice |
| Keyboard and mouse | Key heat map and click counts (numbers only, never what you type) |
| Events, Graph | Stutter and resource records |
| Memory, Cleanup | What uses memory, and temporary file cleanup |
| Shares | The pictures on your server: time left, copy, open, delete |

### 🎵 Song recognition
Listens to what the computer is playing and finds the song with its cover; opens it in Spotify or YouTube Music. From the Tools menu, the notch or a widget.

### 🧩 Widgets and more
Clock, weather, calendar, system, game summary, processes, Docker, music, audio output, note, to-do, timer, AI agent, Claude usage, markets. Resize from the corner and pick one of five looks. Also audio output switching, brightness, notifications and a game mode.

## Setting up sharing (optional)

Your domain's DNS must be on Cloudflare and R2 enabled once in the dashboard. Then:

```powershell
powershell -ExecutionPolicy Bypass -File .\share\setup.ps1
```

The script signs you in to Cloudflare, creates the bucket and [Worker](share/worker.js), and writes a freshly made key to `share.json`. Its messages are in Turkish.

## Privacy

Your data stays on your computer, in `%APPDATA%\com.kua8.nectar`. These features go online:
- **Song recognition** sends an audio fingerprint to Shazam's server (not the audio itself).
- **Get a link** uploads the selected picture to your own server, only when you press the button; anyone with the link can see it.
- **Translate** sends only the text read from the picture to your own Worker, and only when you press the button.
- **Currency and markets** use exchange rate and price services.
- **Weather**, album covers and the update check.

## Build from source

You need [Rust](https://rustup.rs/) and [Bun](https://bun.sh/).

```powershell
bun install
```

```powershell
bun run tauri build --no-bundle
```

The result is `src-tauri\target\release\nectar.exe`.

> Keep **Auto Update** off in Settings: turning it on installs the official release over this fork.

Tests:

```powershell
cargo test --release --manifest-path src-tauri/Cargo.toml
```

```powershell
bun scripts/quick-calc.check.ts
```

```powershell
bun scripts/clip-actions.check.ts
```

## Settings

`settings.json` can change the shortcuts: `nectar-search-hotkey`, `nectar-clipboard-hotkey`. For the other settings see [SETTINGS.md](SETTINGS.md).

## License and credits

[GPLv3](LICENSE).
- [Nectar](https://github.com/kua8/Nectar) by kua8 and contributors
- [Bloom](https://github.com/SehajveerSingh2005/bloom) by Sehajveer Singh, where Portik began
- [SongRec](https://github.com/marin-m/SongRec) for the song recognition algorithm (GPL-3.0)
