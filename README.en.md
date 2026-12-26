<div align="center">

<img src="docs/logo.png" width="112" alt="Portik" />

# Portik · personal edition

**A notch and a dock for Windows: clipboard history, quick search, screenshots and recording, downloads, translation, "Ask", a toolbox, widgets and a system assistant in one app.**

[Türkçe](README.md) · **English**

<img src="docs/screenshots/desktop.jpg" width="860" alt="Portik: the open notch and the dock" />

</div>

> Songs, files, apps and numbers in the pictures are sample data. Pictures without an English version show the Turkish interface.

## Contents

- [Shortcuts](#shortcuts) · [Notch](#notch) · [Dock](#dock) · [Quick search](#quick-search) · [Clipboard history](#clipboard-history)
- [Screenshot and recording](#screenshot) · [Downloads](#downloads) · [Translation](#translation) · [Ask](#ask) · [Toolbox](#toolbox)
- [Calendar](#calendar-and-time) · [System assistant](#system-assistant) · [Widgets](#widgets) · [AI agents](#ai-agents)
- [Look and settings](#look-and-settings) · [Install](#install-from-source) · [Privacy](#privacy) · [Troubleshooting](#troubleshooting)

## Shortcuts

| Shortcut | What it does |
| --- | --- |
| `Alt` + `Space` | Quick search (`Shift` + `Alt` + `Space` when another program has it) |
| `Alt` + `"` (the key left of 1) | Clipboard history |
| `Alt` + `Shift` + `S` or `PrtSc` | Screenshot |
| `Alt` + `Shift` + `V` | Screen recording (again to stop) |
| `Alt` + `Shift` + `C` | Colour picker |
| `Alt` + `Shift` + `T` | Translate from screen |
| `Alt` + `Shift` + `D` | Translate selected text |
| `Alt` + `Shift` + `Y` | Typed translation |
| `Alt` + `Shift` + `A` | Ask |
| `Alt` + `Shift` + `I` | Downloads |
| Middle click a dock icon | Closes the running app |
| Middle click empty dock space | Mutes / unmutes |

Change them in **Settings › Shortcuts**.

> Another program (Snipping Tool, Lightshot) may keep `PrtSc`. Use `Alt` + `Shift` + `S`, or close Lightshot and turn off "Use the Print screen key to open screen capture" in Windows Settings › Accessibility › Keyboard.

## Notch

A small black pill at the top of the screen with the time and the playing song. Hover to open it; move between pages with the dots or the mouse wheel.

<img src="docs/screenshots/notch-closed.png" width="380" alt="Closed notch" />

<table>
<tr>
<td align="center" width="50%"><img src="docs/screenshots/notch-command.png" alt="Control centre" /><br /><sub><b>Control centre:</b> network, Bluetooth, dock and notch mode, focus, battery saver, volume, brightness</sub></td>
<td align="center" width="50%"><img src="docs/screenshots/notch-music.png" alt="Music" /><br /><sub><b>Music:</b> controls and volume, lyrics beside them with line-by-line translation</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/notch-system.png" alt="System" /><br /><sub><b>System:</b> CPU, GPU, RAM, network</sub></td>
<td align="center"><img src="docs/screenshots/notch-calendar.png" alt="Calendar and timer" /><br /><sub><b>Calendar, timer, stopwatch</b> (optional Pomodoro)</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/notch-apps.png" alt="Apps" /><br /><sub><b>Apps</b></sub></td>
<td align="center"><img src="docs/screenshots/notch-ask.png" alt="Ask" /><br /><sub><b>Ask</b></sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/notch-translate.png" alt="Translate" /><br /><sub><b>Typed translation</b></sub></td>
<td>

Other pages: **status** cards, a **file shelf** (dropped files wait there) and **notifications**.

Page order and control centre buttons are set in Settings.

</td>
</tr>
</table>

The notch also shows cards on its own: track changed, download finished, microphone in use, Caps Lock, device plugged in or out, low battery, timer done, weekly usage summary.

## Dock

A wide dock that can replace the taskbar: power button, weather, virtual desktops, Start and apps, system icons, clock and notifications.

<img src="docs/screenshots/dock.png" width="860" alt="Dock" />

<img src="docs/screenshots/dock-menu.png" width="330" alt="Dock context menu" />

- Pin, hide, rename apps and change icons; can follow the Windows taskbar's pins.
- Window previews on hover; unread badges.
- Start button, search, calendar, hidden tray icons, task view, show desktop, recycle bin.
- **Tools panel:** screenshot, clipboard, colour picker, translation, song recognition, focus mode, **keep awake**, system assistant, toolbox, recent downloads, widget library.
- A dock per monitor, optionally listing only that screen's apps.
- Fixed, smart or hidden mode.

## Quick search

`Shift` + `Alt` + `Space`. From one box:

<img src="docs/screenshots/search.png" width="560" alt="Quick search" />

- launch apps (most used first),
- calculate: `12*(3+1)`, `200*18%`,
- units: `10 km mil`, `100 c f`, `5 gb mb`,
- currency: `100 dolar`, `50 euro usd`,
- find and paste from clipboard history,
- timers and reminders: `10 dk çay`, `1 saat 30 dk mola`, `17:30 toplantı` (Turkish units; type "zamanlayıcı" to cancel),
- snippets: copy text, save with `+address`, paste by typing `address`, delete with `-address`,
- QR code: `qr` then text or a link,
- share a file: `dosya paylaş`,
- open sites and search the web.

## Clipboard history

<img src="docs/screenshots/en-clipboard.png" width="380" alt="Clipboard history" />

- Text, links, colours, images and files, each shown its own way.
- Search inside images (OCR).
- Pinning, folders, multi-select paste.
- Colour conversion, text actions, **Translate** and **Ask** (`Ctrl` + `K` or right click).
- Stored encrypted (Windows DPAPI). Password managers' "don't keep" mark is respected; you can pause it.
- Items that are neither pinned nor in a folder are deleted after 30 days.

## Screenshot

Select an area, mark it up, copy or save.

- Pen, line, arrow, box, highlighter, text, numbered steps, blur.
- **Numbering:** selects the whole screen and starts numbering; step shape, colour and size are adjustable, the toolbar can be moved.
- **Copy text** (OCR) and **read QR code**.
- **Pin to screen:** the piece floats above everything; double click or `Esc` closes it.
- **Get link:** uploads to your own domain (1 day, 7 days or until deleted). To delete, paste the link into quick search.
- `Enter` copies, `Ctrl` + `S` saves into `Pictures\Screenshots`, `Ctrl` + `Z` undoes, `Esc` closes.

### Screen recording

`Alt` + `Shift` + `V`: select an area and recording starts. Same shortcut or **Stop** ends it. Saved as MP4 in `Videos\Portik`; you can get a 1 or 7 day link. **No sound**, 5 minutes at most.

### Colour picker

`Alt` + `Shift` + `C`: click a point; the colour code goes to the clipboard.

### File sharing

Type "dosya paylaş" in quick search, or `Ctrl` + `K` → "Get link" on a file in the clipboard. 100 MB per file, 1 or 7 days. The link downloads the file instead of opening it.

## Downloads

`Alt` + `Shift` + `I`: paste a link or magnet, add a `.torrent`.

<img src="docs/screenshots/en-downloads.png" width="700" alt="Downloads" />

The engine is [Mister Download Manager](https://github.com/anefzaoui/misterdownloadmanager) (GPL-3.0) running without a window (`mdm` folder next to Portik); it is reachable from this computer only and exits when idle.

- **Adding:** link, video, magnet, `.torrent`, drag and drop. Mirrors: `url | mirror | mirror`.
- **Link grabber:** scans a page or text and downloads what you pick; also picture galleries (gallery-dl is installed once with your consent).
- **Torrents:** choose files before it starts; peers and their countries.
- **Videos and playlists:** quality, MP3, embedded subtitles, chapter splitting.
- **Queue:** how many at once, order, scheduler (wakes the PC), sleep or shut down when done, speed limit, start time per download.
- **List:** pause/resume, rename, show in folder, search, clear finished, preview a video while it downloads. Warns about disk space and duplicate links.
- **Safety:** SHA-256 of finished files; VirusTotal lookup with your own key (only the hash is sent).
- **Sign-in sites, HTTP proxy, archive unpacking, folders by type, site rules, statistics.**
- **Browser extension** and **phone access** (home network, pairing code; do not forward ports).

Country data: [IP Geolocation by DB-IP](https://db-ip.com), CC BY 4.0.

## Translation

| Way | How |
| --- | --- |
| From screen | `Alt` + `Shift` + `T`, select the text |
| Selected text | Select in any program, `Alt` + `Shift` + `D`; `Enter` copies, `Shift` + `Enter` replaces |
| Typed | `Alt` + `Shift` + `Y`: type in the notch; pick a language or automatic TR ⇄ EN |
| From clipboard | `Ctrl` + `K` → Translate |
| Lyrics | Translated line by line on the music page |

Turkish/English and lyrics go through your own Cloudflare Worker (needs the sharing setup); other cases are asked of the OpenCode model.

<img src="docs/screenshots/translate.png" width="420" alt="Translation window" />

## Ask

`Alt` + `Shift` + `A`: ask anything in the notch, also together with the selected text or a clipboard item; the chat is kept.

- Answers come from **your own [OpenCode](https://opencode.ai)** setup, so Portik holds no key. Pick the model in Settings; a fallback is tried if it does not answer.
- Read only: it runs in "plan" mode in an empty folder and cannot change your files.
- With [Argus](https://github.com/Ray-lea/Argus) installed (and AI access enabled there) questions like "why is my PC slow" are answered from live process and history data.

## Toolbox

**Settings › Tools › Toolbox** or the dock's tools panel. 17 tools with a search box; everything runs on your computer.

| Group | Tools |
| --- | --- |
| Convert | Timestamp, Base64, URL, Colour (HEX/RGB/HSL), Letter case (upper, lower, camelCase, snake_case, kebab-case) |
| Inspect | JSON format, JWT decode, Compare (two texts or JSON), Regex, Cron (description and next runs) |
| Generate | Hash (MD5, SHA1/256/512), Password (not kept in clipboard history), UUID, Lorem Ipsum |
| System | Ports (which program listens where, close it), File lock (who is using a file), Window layouts (save and restore positions) |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/toolbox.png" alt="Timestamp" /></td>
<td width="50%"><img src="docs/screenshots/tool-diff.png" alt="Compare" /></td>
</tr>
<tr>
<td><img src="docs/screenshots/tool-regex.png" alt="Regex" /></td>
<td><img src="docs/screenshots/tool-color.png" alt="Colour" /></td>
</tr>
<tr>
<td><img src="docs/screenshots/tool-password.png" alt="Password" /></td>
<td><img src="docs/screenshots/tool-ports.png" alt="Ports" /></td>
</tr>
<tr>
<td><img src="docs/screenshots/tool-layout.png" alt="Window layouts" /></td>
<td></td>
</tr>
</table>

## Calendar and time

<img src="docs/screenshots/calendar.png" width="700" alt="Calendar" />

- Day, week, month and agenda views; events and tasks.
- Sync several CalDAV accounts (e.g. OpenCloud) and calendar links (ICS).
- Timer, stopwatch, Pomodoro and focus presets; optional second clock.

## System assistant

<table>
<tr>
<td width="50%"><img src="docs/screenshots/assistant.png" alt="App usage" /></td>
<td width="50%"><img src="docs/screenshots/graphs.png" alt="Graphs" /></td>
</tr>
</table>

| Tab | Content |
| --- | --- |
| Usage | How long each app was in front |
| Summary | Last 7 days compared with the week before |
| Keyboard and mouse | Key heat map and click counts (counts only; what you type is not stored) |
| Events | Stutter and resource records |
| Graph | CPU, GPU, RAM, temperature, clock, download, disk, FPS |
| Memory, Cleanup | Memory hogs and temporary file cleanup |
| Shares | Images on your server: time left, copy, open, delete |

## Widgets

Placed on the desktop, resized from the corner, with several looks. Add them from the dock's widget library.

<p>
<img src="docs/screenshots/widget-weather.png" width="270" alt="Weather" />
<img src="docs/screenshots/widget-system.png" width="270" alt="System" />
<img src="docs/screenshots/widget-music.png" width="270" alt="Music" />
<img src="docs/screenshots/widget-calendar.png" width="270" alt="Calendar" />
<img src="docs/screenshots/widget-todo.png" width="270" alt="To-do" />
<img src="docs/screenshots/widget-timer.png" width="270" alt="Timer" />
</p>

- **Time and weather:** Clock, Weather, Calendar
- **System:** System, Game summary (FPS, stutter, temperature), Processes, Docker
- **Media:** Music, Song recognition, Audio (level and output device)
- **Productivity:** Note, To-do, Timer
- **AI and markets:** AI agent, Claude usage (limits and tokens), Markets (crypto, dollar, euro)

**Song recognition:** listens to what the computer plays and finds the song with its cover; opens it in Spotify or YouTube Music.

## AI agents

While Claude Code or another agent works, the notch shows its state (working, waiting for you, done, error) and lets you answer permission questions. Your own scripts can send notifications too. Turn on in **Settings › Notch › AI agents**. Details: [docs/agents.md](docs/agents.md).

## Look and settings

<img src="docs/screenshots/en-settings.png" width="700" alt="Settings" />

- One design language across windows, notch, dock and widgets.
- Dark / light, preset and custom accent colours, opacity, corners, scale, glass wallpaper, follow the Windows accent, winter theme.
- Turkish and English interface (and other languages).
- Game mode, memory saver, volume and brightness indicators.
- Settings search; export / import, reset, diagnostics and logs.

All setting keys: [SETTINGS.md](SETTINGS.md).

## Install from source

You need [Rust](https://rustup.rs/) and [Bun](https://bun.sh/).

```powershell
bun install
```

```powershell
bun run tauri build --no-bundle
```

Output: `src-tauri\target\release\portik.exe`.

### Updates

New versions appear on the [Releases](https://github.com/admayz/portik/releases) page; for a first install, download `Portik-Setup-<version>.exe`. With **Auto Update** on in Settings > About, Portik downloads and installs a new version as it starts. Only versions that have been out for at least 24 hours are installed this way, so a broken one can't reach everybody; the button on the same page updates without the wait. Auto Update is off by default. In a copy that was not installed (portable, or built by hand) updating only opens the Releases page.

On the first start after an update, Portik shows what that version added and fixed; all of it stays in Settings > About > **What's New**.

To publish a version: [docs/releasing.md](docs/releasing.md).

### Tests

```powershell
cargo test --release --manifest-path src-tauri/Cargo.toml
```

```powershell
bun scripts/quick-calc.check.ts
```

```powershell
bun scripts/clip-actions.check.ts
```

### Set up sharing (optional)

"Get link", file sharing and fast translation use your own Cloudflare account. Your domain's DNS must be on Cloudflare and R2 enabled once in the dashboard:

```powershell
powershell -ExecutionPolicy Bypass -File .\share\setup.ps1
```

The script signs in to Cloudflare, creates the bucket and the [Worker](share/worker.js), and writes the key to `share.json`.

## Privacy

Your data stays on your computer in `%APPDATA%\com.admayz.portik`. What goes online:

- **Song recognition:** a fingerprint of the sound goes to Shazam (not the sound).
- **Ask:** your question and any attached text go to the model provider chosen in OpenCode.
- **Translation:** the text goes to your own Worker or the chosen model (no image).
- **Get link:** the chosen image or file is uploaded to your server; anyone with the link can see it.
- **Downloads:** to the sites you download from; VirusTotal only gets the file hash.
- **Exchange rates, markets, weather, lyrics, album art, calendar sync, update checks.**

## Troubleshooting

- **Does not start:** antivirus (e.g. Norton) may have quarantined the exe; restore it and exclude `%LOCALAPPDATA%\Programs\Portik`.
- **Log:** `%APPDATA%\com.admayz.portik\logs\portik.log` or **Settings › Diagnostics**.
- **Ask does not answer:** check that OpenCode is installed and signed in.

## License and credits

[GPLv3](LICENSE).

- [Bloom](https://github.com/SehajveerSingh2005/bloom) by Sehajveer Singh, where Portik began
- [SongRec](https://github.com/marin-m/SongRec) for the song recognition algorithm (GPL-3.0)
- [Mister Download Manager](https://github.com/anefzaoui/misterdownloadmanager), the download engine (GPL-3.0)
