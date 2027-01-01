<div align="center">

<img src="docs/logo.png" width="112" alt="Portik" />

# Portik

**A free, open source notch and dock for Windows, with clipboard history, quick search, screenshots and recording, downloads, translation, asking an AI, a file converter, a toolbox, widgets, a system assistant and a phone panel in one app.**

[Türkçe](README.md) · **English** · [Website: try it before you install](https://admayz.github.io/portik/en.html) · [Download](https://github.com/admayz/portik/releases/latest)

<img src="site/img/og-en.jpg" width="860" alt="Portik: the open notch, the dock and widgets" />

</div>

> Songs, files, apps and numbers in the pictures are sample data.
>
> The features are explained inside the app too, with a search box: **Settings › Guide**.

## Contents

- [Shortcuts](#shortcuts) · [Notch](#notch) · [Notch alerts](#notch-alerts) · [Phone](#phone) · [Dock](#dock) · [Quick search](#quick-search) · [Clipboard history](#clipboard-history)
- [Screenshot and recording](#screenshot) · [File sharing](#file-sharing) · [Downloads](#downloads) · [Translation](#translation) · [Ask](#ask) · [Converter](#converter) · [Toolbox](#toolbox)
- [Calendar](#calendar-and-time) · [System assistant](#system-assistant) · [Widgets](#widgets) · [Song recognition](#song-recognition) · [AI agents](#ai-agents)
- [Look and settings](#look-and-settings) · [Install](#install) · [Privacy](#privacy) · [Troubleshooting](#troubleshooting)

## Shortcuts

| Shortcut | What it does |
| --- | --- |
| `Alt` + `Space` | Quick search (`Shift` + `Alt` + `Space` when another program has it) |
| `Alt` + `"` (the key left of 1) | Clipboard history |
| `Alt` + `Shift` + `E` | Emoji and symbol picker |
| `Alt` + `Shift` + `S` or `PrtSc` | Screenshot |
| `Alt` + `Shift` + `V` | Screen recording (again to stop) |
| `Alt` + `Shift` + `C` | Colour picker |
| `Alt` + `Shift` + `T` | Translate from screen |
| `Alt` + `Shift` + `D` | Translate selected text |
| `Alt` + `Shift` + `Y` | Typed translation |
| `Alt` + `Shift` + `A` | Ask |
| `Alt` + `Shift` + `I` | Downloads |
| `Alt` + `Shift` + `M` | Mutes, unmutes every microphone |
| `Win` + `1` … `9` | The app in that place in the dock |
| Middle click a dock icon | Closes the running app's windows, or opens the app |
| Wheel / middle click on empty dock space | Computer volume / mutes, unmutes |
| `Alt` + wheel on a running app's icon | Volume of that app only |

Change them in **Settings › Shortcuts**. Two more, one that hides the notch and one that steps through its pages, can be set in **Settings › Notch**.

> Another program (Snipping Tool, Lightshot) may keep `PrtSc`. Use `Alt` + `Shift` + `S`, or close Lightshot and turn off "Use the Print screen key to open screen capture" in Windows Settings › Accessibility › Keyboard.

## Notch

A small black pill at the top of the screen with the time and the playing song. Hover to open it; move between pages with the dots at the bottom (icons under the pointer) or the mouse wheel.

<img src="docs/screenshots/notch-closed-en.webp" width="230" alt="Closed notch" />

<table>
<tr>
<td align="center" width="50%"><img src="site/img/notch-control-en.webp" alt="Control Center" /><br /><sub><b>Control Center:</b> connections, modes, volume, brightness</sub></td>
<td align="center" width="50%"><img src="site/img/notch-calendar-en.webp" alt="Calendar" /><br /><sub><b>Calendar:</b> events, timer, stopwatch</sub></td>
</tr>
<tr>
<td align="center"><img src="site/img/notch-summary-en.webp" alt="Summary" /><br /><sub><b>Summary:</b> weather, battery, next event, quick note</sub></td>
<td align="center"><img src="docs/screenshots/notch-apps-en.webp" alt="Apps" /><br /><sub><b>Apps:</b> what you pinned to the dock</sub></td>
</tr>
<tr>
<td align="center"><img src="site/img/notch-music-en.webp" alt="Music" /><br /><sub><b>Music:</b> controls, lyrics and their translation</sub></td>
<td align="center"><img src="site/img/notch-system-en.webp" alt="System" /><br /><sub><b>System:</b> CPU, GPU, RAM, network</sub></td>
</tr>
</table>

There are eleven pages: Control Center, Music, Summary, System, Calendar, Shelf, Notifications, Apps, Clipboard, [Ask](#ask) and [Translate](#translation).

- **Control Center:** tiles for Wi-Fi/Ethernet, Bluetooth and sound, with the name of the network and device; brightness and volume bars; buttons for Do Not Disturb, night light, battery saver, phone, tray, notifications, settings and restart. Tiles for the dock and notch mode can be added in Settings. The network and sound icons on the dock open the same panel, with a brightness bar for each screen. `›` or a right click on Wi-Fi lists networks (connect, enter a password, forget), on Bluetooth the devices: their battery shows, a click connects headphones or a speaker, **Disconnect** lets go. Mice, keyboards and the like connect by themselves, and not every device reports its battery. The **Sound** tile opens the output device and a slider per app.
- **Right-click menu:** right click the notch for settings, the calendar, the notch mode, restart and quit.
- **Summary:** time, weather, battery, the next event within 48 hours and a **quick note** you can type straight away.
- **System:** CPU, graphics card, RAM and network with small graphs. NVIDIA cards also show temperature and video memory.
- **Music:** play, skip, seek; pick one of several sources; open the player's window. Click the cover to switch between the large and small layout. The page comes up when music starts and goes back when it stops. The card keeps Portik's colour; for the cover's colours turn on **Ambient Glow** in Settings › Notch. Lyrics follow the song line by line, with a Turkish translation if you like.
- **Calendar, timer, stopwatch:** a month view with events, preset or typed durations, optional Pomodoro, a stopwatch with laps. A progress line runs along the bottom of the notch while time counts.
- **Shelf:** up to 10 files or texts. Drop them on the notch, then drag them into any program. Double click opens a file, a click copies text. New screenshots are added by themselves. Keeping items after a restart is a setting. **Convert** turns the pictures on it into PDF (all in one file), JPG, PNG, WebP or ICO, smaller if you like; the result is saved next to the picture and put on the shelf, and the original stays as it is. With other kinds of files on it, all of them open in the [Converter](#converter).
- **Notifications, Apps and Clipboard:** the last 20 notifications, the apps pinned to the dock and what you copied last. A click on an item of the Clipboard page copies it again; the buttons beside it translate it or add it to Ask.
- **While closed:** the time, the playing song and the readings you choose (weather, air quality, battery, Bluetooth battery, CPU, RAM, disk, network, ping, keyboard language); optionally the date and a second time zone. A timer set in quick search counts down on a second line.
- **Adjustable:** page order and which pages show (Ask and Translate included), the Control Center's layout, opening on hover or click, left or right offset, edge delay, wheel direction, which monitors it is on.
- **Mode:** *Fixed* is always visible, *Smart* hides when a window covers it, *Peek* only appears when the pointer reaches the screen edge. The dock has the same modes.

### Notch alerts

Cards and indicators the notch shows on its own:

| Alert | When |
| --- | --- |
| Volume and brightness | On a change; the Windows indicator is hidden |
| High usage | CPU at 90% or more for 30 seconds, RAM at 92% or more, NVIDIA card at 85 °C or more; the same alert at most once in 10 minutes |
| Internet | When it drops and when it is back |
| Camera, microphone, location | Names the program that starts using one; a coloured dot stays while it is in use |
| Muting the microphone | `Alt+Shift+M` mutes and unmutes every microphone; a struck microphone shows while off |
| Keeping a window on top | `Alt+Shift+P` keeps the window in front above the others, and lets it go on the next press |
| Event and task | 10 minutes before an event (adjustable), and at the time of a dated task; [details](#calendar-and-time) |
| Download | When finished; open it or show it in its folder from the card |
| Screenshot | When a new one is put on the shelf |
| Timer, Caps Lock, low battery, Windows notifications | When they happen |
| Weekly summary | Once a week |
| Track changed, headphones or speakers connected | **Off by default:** Settings › Notch › Track pop-up and Device alerts |
| A Kick or Twitch stream started | Only for channels you write into `settings.json`: [`portik-streams`](SETTINGS.md) |

**Verification codes:** when a notification holds a sign-in or confirmation code, the card and the Notifications page get a **copy** button. The code stays out of clipboard history, and is not stored or sent anywhere.

While **focus mode** (the dock's tools panel, or Do Not Disturb in the notch) is on, no cards come up and notifications only collect in the list. It can also turn on by itself during calendar meetings or at set hours (Settings › Notch › Focus mode).

The **break reminder** (Settings › Notch; off to start with) shows a silent card when you have gone the chosen time (20 to 90 minutes) without a pause. 5 minutes without keyboard or mouse counts as a break.

## Phone

Your phone becomes a panel on the desk, a remote control and a way to move files. It needs no app: the page opens in the browser, and both only have to be on the same network.

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/phone-dark-en.webp" /><img src="site/img/phone-en.webp" width="620" alt="The desk panel on a phone: time, weather, next event and the playing song" /></picture>

- **Send to phone:** the phone button in the Control Center opens a QR code. Scan it with the phone's camera and, if both screens show the same number, allow it on the computer; files and text then go both ways. Files that arrive go to Downloads, text to the clipboard. Nothing is uploaded to the internet, and the transfer is encrypted. Your computer makes the certificate itself, so the phone warns once the first time.
- **Phone remote:** swipe on the same page for the clock and music, the computer's load (CPU, GPU, RAM), the apps pinned to the dock and the slide buttons; songs, volume and brightness are controlled there. The slide buttons send Page Up, Page Down and Esc to the window in front.
- **Desk panel:** **Make it the desk panel** remembers the connected phone, which then comes back by itself whenever the computer is on. The clock, weather, next event and music stay in view (the music shows elapsed and total time, and dragging the bar goes to another place in the song), and another phone can still connect beside it, without seeing the calendar. If the computer's address on the network changes, scan the code again.

**The panel's pages**

| Page | What is on it |
| --- | --- |
| Key deck | Your own keys: open an app, file or site, press keys, control sound and music; one key can do several things in turn |
| Computer | The last half hour, network speed, ping, drives, busiest programs |
| Sound | The volume of each app, the sound output, the microphone |
| Controls | Night light, do not disturb, desktops, window layouts, power |
| Day | Agenda, to-dos, timers, stopwatch, weather |
| AI | Answering what sessions ask permission for, the Claude limits |
| Notifications | The computer's notifications |
| Trackpad | Mouse and keyboard; works once **Mouse and keyboard** is on at the computer |
| Discord | Voice channel, who speaks, microphone, joining and leaving |
| Slack | Unread messages |

You choose on the phone which pages show and in which order, and there is a dimmed clock for the night. The key deck appears once you set up a key in **Settings › Phone panel**, Discord and Slack once connected there.

## Dock

A wide dock that can replace the taskbar: power button, weather, virtual desktops, Start and apps, system icons, clock and notifications.

<img src="site/img/dock-en.webp" width="860" alt="Dock" />

<table>
<tr>
<td align="center" valign="top"><img src="docs/screenshots/dock-tools-en.webp" width="230" alt="Tools panel" /><br /><sub><b>Tools panel</b></sub></td>
<td align="center" valign="top"><img src="docs/screenshots/dock-menu-en.webp" width="180" alt="Right-click menu" /><br /><sub><b>Right-click menu</b></sub></td>
<td align="center" valign="top"><img src="docs/screenshots/dock-hidden-en.webp" width="250" alt="Hidden icons" /><br /><sub><b>Hidden icons</b></sub></td>
</tr>
</table>

**Apps**

- **Click:** opens the app or brings it forward; with several windows each click goes to the next one. **Middle click:** closes a running app's windows (it can still ask to save).
- **Previews:** rest on an icon to see its windows with their own titles (the open project, document or page), close them or control the music there. A ring around the playing app's icon fills with the song.
- **Right click:** the app's own list (recent files and projects, tasks); pin, unpin, rename, change the icon, hide from the dock. Drag to reorder. It can follow the Windows taskbar's pins.
- **Folders:** right click an app to move it to a new or existing folder. A click opens the folder, it can be renamed, and a right click takes an app out.
- **Badge:** a dot or the unread count on apps with new messages.
- **Progress bar:** the icon of an app that is copying or downloading shows how far it is (yellow when paused, red on an error). Only while Portik hides the taskbar.
- **Dragging files:** hold one over an icon and that app comes forward; drop it on the bin that appears to send it to the Recycle Bin.

**Status and panels**

- **Weather:** hourly and daily forecast with a rain warning and the air quality (European index: up to 20 is good, over 100 extremely poor). **Virtual desktops:** switch with the buttons, `+` adds one.
- **Power button:** lock, sleep, shut down, restart; the last two wait for a second click.
- **Status panel:** network (with a shield beside it while a VPN is connected), brightness per monitor, volume per app, output device, battery.
- **Notifications:** the last 30 and how many you have not seen. Gone when Portik closes.
- **Tools panel:** focus mode, **keep awake** (the computer does not sleep), widgets, song recognition, system assistant, clipboard history, screenshot, colour picker, translate from screen, toolbox, converter, downloads, bin (two right clicks empty it).

**Optional buttons and looks**

- Search (Windows Search, PowerToys, Raycast or another launcher), calendar, hidden icons (the programs in the tray open in Portik's own list, and left and right clicks work on them), task view, Recycle Bin, drives, a show desktop bar. A right click on Start opens the `Win` + `X` menu, and its icon can be changed.
- **Layout:** drag every part of the dock (power button, weather, desktops, Start, apps, clock…) to the left, the middle or the right, and take out what you don't want. One click moves the app icons to the left. Three widths: usual, wide, or one flat bar across the whole bottom of the screen.
- Icon only, the gap below the dock, full width while a window is maximised, three running marks, hide and preview delays, reserving space for the dock.
- Fixed, Smart or Peek mode; a dock per monitor, optionally with only that screen's running apps and its own pins; separate icons for Chrome, Edge and Brave profiles.

## Quick search

`Alt` + `Space` (`Shift` + `Alt` + `Space` when another program has it). Pick with the arrow keys, run with `Enter`. From one box:

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/search-dark-en.webp" /><img src="site/img/search-en.webp" width="560" alt="Quick search" /></picture>

- **Apps:** part of the name or its initials is enough, and the ones you use most come first. Portik's tools, and the toolbox's Compare, Ports, File lock and Window layouts, open by name too; a work mode is found by its name and starts with Enter.
- **Files and folders:** type at least 3 letters of the name. `Enter` opens it, `Ctrl` + `Enter` shows it in its folder. Windows' own search index answers, so Portik never scans the disk: only places Windows indexes are found (your user folder by default; for other drives, **Settings › Privacy & security › Searching Windows**).
- **Sums:** `12*(3+1)`, `200*18%`, `2^10`. `Enter` copies the result.
- **Units:** `10 km mi`, `100 c f`, `5 gb mb`. Length (mm, cm, m, km, mi, ft, in), weight (g, kg, ton, lb, oz), volume (ml, l, gal), data (kb, mb, gb, tb), speed (km/h, mph), temperature (c, f, k).
- **Currency:** `100 usd`, `50 eur gbp`, `1000 try`. USD, EUR, TRY, GBP, JPY, CHF, RUB. Without a target it converts to lira, and lira to dollars. Rates are kept for 6 hours.
- **Quick commands:** `volume 30`, `brightness 60`, `spotify 20` for a program that is playing; `wifi off`, `bluetooth on`, `night light on`.
- **Timers and reminders:** `10 min tea`, `1 h 30 min break`, `17:30 meeting`. Up to 7 days; a time that has passed is set for tomorrow; they survive a restart of Portik. Type `timer` to see and cancel them.
- **Snippets:** copy text, save it with `+address`, paste it by typing `address` and `Enter`, delete it with `-address`. 5000 characters each; part of the settings backup.
- **Clipboard history:** from 3 letters on it searches there too and pastes what you pick.
- **QR code:** `qr` then text or a link.
- **Sharing:** `upload` gets a link for a file, `link` lists your shares. Paste one of your own share links and it offers to delete it.
- **Web:** an address opens the site, anything else is searched on Google.

## Clipboard history

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/clipboard-dark-en.webp" /><img src="site/img/clipboard-en.webp" width="380" alt="Clipboard history" /></picture>

- **Pasting:** `Enter`; `Shift` + `Enter` without formatting; `Ctrl` + `1` … `9` for the first nine.
- **Several items:** `Ctrl` + `Space` or `Ctrl` + click; pasted in the order you picked them.
- **Search and filters:** text inside images is searched too (OCR). Filter by text, link, colour, image, file, pinned or folder.
- **Pins and folders:** `Ctrl` + `P` pins. Pinned items and those in a folder do not expire.
- **Item menu** (`Ctrl` + `K` or right click): colour as HEX, RGB, HSL; upper/lower case; clean up spaces; one line; format JSON; paste the text of an image; translate; QR code; get a link for a file or image.
- **Deleting:** `Delete` removes an item, **Clear** leaves pinned items and folders alone. Items stay 30 days, up to 1000 items and 200 images (1 GB).
- **Privacy:** encrypted on disk (Windows DPAPI). Password managers' "don't keep" mark is respected; you can pause it.

## Emoji and symbol picker

`Alt` + `Shift` + `E` opens it beside the pointer. The emoji you click, or choose with `Enter`, is typed into the program you were in, and your clipboard stays as it was. `Ctrl` + `Enter` only copies it. Search works with English and Turkish names; signs that are not on the keyboard (₺, →, ≠, « », α) have their own tab, what you used last is on the first one, and the hand button at the bottom changes the skin tone.

## Screenshot

<img src="site/img/shot-en.webp" width="700" alt="Marking up a screenshot" />

Drag an area, resize it by its edges, mark it up, copy or save. `Enter` without a selection takes the whole screen.

- Pen, line, arrow, box, highlighter, text, numbered steps, blur; 6 colours, 3 widths.
- **Numbering:** selects the whole screen and starts numbering; step shape, colour and size are adjustable, the toolbar can be moved.
- **Long screenshot:** select the part of a page that scrolls; Portik scrolls down from where you are and joins the pieces into one picture. `Esc` or moving the mouse stops it. Up to 30 million pixels (about 15 screens) and 30,000 rows.
- **Copy text** (OCR) and **read QR code**. **Ask about this picture** adds the selected area to Ask in the notch.
- **Pin to screen:** the piece floats above everything; `Ctrl` + `C` copies it, double click or `Esc` closes it.
- **Get link:** uploads to your own Cloudflare server, no domain needed (1 day, 7 days or until deleted). To delete, paste the link into quick search.
- `Enter` or a double click copies, `Ctrl` + `S` saves into `Pictures\Screenshots`, `Ctrl` + `Z` undoes, `Esc` closes.

### Screen recording

`Alt` + `Shift` + `V`: select an area and recording starts. Same shortcut or **Stop** ends it; `Enter` without a selection records the whole screen. It records **what the computer plays** and, if you want, the **microphone**: each can be turned on or off, even while it records. 30 frames a second, 1 hour at most, saved as MP4 in `Videos\Portik`; the graphics card does the work where it can. It stops by itself when the disk runs low. Videos of up to 100 MB can get a 1 or 7 day link.

**Transcribe:** turns a finished recording (or any video or sound file) into text with your own AI key: Gemini, Groq, Mistral, OpenAI or OpenRouter. Only the sound is sent, only when you press **Start**, never the picture. You can correct the text, save it as `.txt` and have the AI chosen for Ask summarise it.

### Colour picker

`Alt` + `Shift` + `C`: click a point; the colour code goes to the clipboard.

### File sharing

Type `upload` in quick search, or `Ctrl` + `K` → "Get link" on a file in the clipboard. 100 MB per file, 1 or 7 days. The link downloads the file instead of opening it.

What you shared is in **System assistant › Shares**: time left, copy, QR code, open, delete. It runs on your own Cloudflare account: [Set up sharing](#set-up-sharing-optional).

## Downloads

`Alt` + `Shift` + `I`: paste a link or magnet, add a `.torrent`.

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/downloads-dark-en.webp" /><img src="site/img/downloads-en.webp" width="700" alt="Downloads" /></picture>

The engine is [Mister Download Manager](https://github.com/anefzaoui/misterdownloadmanager) (GPL-3.0) running without a window (it doesn't come with Portik; **Download and install** fetches it the first time you open Downloads, and the converter uses it for video and sound too); it is reachable from this computer only and exits when idle. With the browser extension on it stays in the background. The video tool (yt-dlp) is downloaded by itself with the first video.

- **Adding:** link, video, magnet, `.torrent`, drag and drop. Mirrors: `url | mirror | mirror`. It can catch the links you copy (with clipboard history on).
- **Link grabber:** scans a page or text, filters by kind and downloads what you pick; also picture galleries (gallery-dl is installed once with your consent).
- **Videos:** quality, MP4 or MKV, sound only (MP3), embedded subtitles, chapter splitting; watch the beginning while it downloads. **Playlists:** 1080, 720, 480 or MP3.
- **Torrents:** choose files before it starts; peers and their countries.
- **Queue:** how many at once and in how many parts (1-16), order, speed limits for all or for one, start time per download. The scheduler can wake the PC; when all are done it can sleep or shut down, after a countdown you can cancel.
- **List:** pause/resume, rename, show in folder, search, clear finished. Removing an unfinished download deletes its half files, a finished file stays. Warns about disk space and duplicate links.
- **Safety:** SHA-256 of finished files, compared with one you give; VirusTotal lookup with your own key (only the hash is sent).
- **Settings:** folders by type, archive unpacking (ZIP, RAR, 7z), rules per site, sites that ask for a user name, HTTP proxy (not for torrents), statistics.
- **Browser extension:** pair it with the steps in the window and the browser's downloads come to Portik.
- **Phone access:** on the same home network, with the address and code shown. Do not forward ports.

Country data: [IP Geolocation by DB-IP](https://db-ip.com), CC BY 4.0.

## Translation

| Way | How |
| --- | --- |
| From screen | `Alt` + `Shift` + `T`, select the text, also inside a picture or video |
| Selected text | Select in any program, `Alt` + `Shift` + `D`; `Enter` copies, `Shift` + `Enter` replaces |
| Typed | `Alt` + `Shift` + `Y`: type in the notch (up to 800 characters); 22 languages or automatic TR ⇄ EN; `Enter` copies |
| From clipboard | `Ctrl` + `K` → Translate |
| Lyrics | Translated line by line on the music page |

You choose who translates in **Settings › Ask & translate**: the AI under [Ask](#ask), DeepL, another service, or your own Cloudflare server. The server only does Turkish and English; the AI under Ask does the other languages, and typed text and lyrics when the server does not answer.

<img src="site/img/notch-translate-en.webp" width="480" alt="Typed translation" />

## Ask

<img src="docs/screenshots/notch-ask-en.webp" width="400" alt="Ask" />

`Alt` + `Shift` + `A`: ask anything in the notch. Text you selected first is added to the question, and the clipboard button beside the box adds what you copied last. Follow-up questions continue the conversation, which stays when the notch closes and is gone when Portik quits. A double click on an answer copies it, the bin clears the conversation.

- **Pictures:** `Ctrl+V` or the clipboard button adds the picture you copied to the question, and the speech bubble in the screenshot tool sends the selected area to Ask. Up to 4 pictures in a conversation. Pictures are made smaller and go to the AI service you chose. Not every model sees pictures; Ask tells you when the chosen one may not.
- The AI you choose in **Settings › Ask & translate** answers. The page shows step by step where to get the key.
  - Free to start: Gemini, Groq, Mistral, NVIDIA
  - With credit you add: OpenRouter, ChatGPT (OpenAI), Claude, DeepSeek, Kimi (Moonshot AI), MiniMax, GLM (Z.ai)
  - On your computer: Ollama, LM Studio, [OpenCode](https://opencode.ai)
  - Any other service that speaks OpenAI's format, by its address
- An API key is separate from subscriptions such as ChatGPT Plus or Claude Pro, and the service charges for its use. Some have a free allowance; Ollama and LM Studio are free and need no key.
- The key stays in Windows' credential store and is sent only to its own service; it is not in the settings backup or the diagnostics.
- It cannot see or change your files. OpenCode too runs read only ("plan" mode), in an empty folder.
- With OpenCode chosen and [Argus](https://github.com/Ray-lea/Argus) installed (and AI access enabled there) questions like "why is my PC slow" are answered from live process and history data.

## Converter

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/converter-dark-en.webp" /><img src="docs/screenshots/converter-en.webp" width="620" alt="Converter" /></picture>

**Dock › Tools › Converter**, **Settings › Tools**, or "convert" in quick search. Drop files and pick a format; the result is saved next to the original, which stays as it is. Nothing is uploaded.

| File | What it can become |
| --- | --- |
| Picture (PNG, JPG, WebP, BMP, GIF, ICO, TIFF, HEIC, AVIF) | PDF (all in one file if you like), JPG, PNG, WebP, ICO, GIF, BMP, TIFF; smaller if you like |
| PDF | JPG or PNG page by page; DOCX with Word installed |
| Video (MP4, MOV, MKV, WebM, FLV, TS, 3GP) | MP4, MKV, WebM, MOV, GIF (up to 60 seconds) or only its sound |
| Sound (MP3, M4A, AAC, WAV, FLAC, OGG, Opus, AC3) | MP3, M4A, WAV, FLAC, Opus |
| Old Windows files (AVI, WMV, WMA) | MP4, MP3, M4A, WAV |
| Text, Markdown, HTML | PDF; text and Markdown also HTML |
| Word, Excel, PowerPoint, OpenDocument, RTF, CSV | PDF and one another (DOCX, ODT, RTF, TXT; XLSX, ODS, CSV; PPTX, ODP). Needs Microsoft Office or LibreOffice |

## Toolbox

**Settings › Tools › Toolbox** or the dock's tools panel. 18 tools with a search box; everything runs on your computer. With JSON, a JWT or a timestamp on the clipboard it opens on that tool.

| Group | Tools |
| --- | --- |
| Convert | Timestamp, Base64, URL, Colour (HEX/RGB/HSL), Letter case (upper, lower, title, camelCase, snake_case, kebab-case) |
| Inspect | JSON format (indent, compact, sort keys), JWT decode (shows expiry, does not verify the signature), Compare (two texts or JSON), Regex, Cron (description and next runs) |
| Generate | Hash (MD5, SHA1/256/512), Password (length and character kinds; not kept in clipboard history), UUID, Lorem Ipsum |
| System | Ports (which program listens where, close it), File lock (who is using a file), Work modes (Work, Game…: programs, window layout, sound and focus in one press; from the tools panel, quick search or a shortcut; never closes a program), Window layouts (save and restore positions; if you like, by itself when a monitor is connected and when Portik starts) |

<table>
<tr>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="site/img/toolbox-dark-en.webp" /><img src="site/img/toolbox-en.webp" alt="Format JSON" /></picture></td>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tool-diff-dark-en.webp" /><img src="docs/screenshots/tool-diff-en.webp" alt="Compare" /></picture></td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tool-regex-dark-en.webp" /><img src="docs/screenshots/tool-regex-en.webp" alt="Regex" /></picture></td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tool-ports-dark-en.webp" /><img src="docs/screenshots/tool-ports-en.webp" alt="Ports" /></picture></td>
</tr>
</table>

## Calendar and time

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/calendar-dark-en.webp" /><img src="site/img/calendar-en.webp" width="700" alt="Calendar" /></picture>

Open it from the calendar icon or the clock in the dock, the calendar page in the notch, or the tray menu.

- **Views:** day, week, month and agenda. Double click a day to open it; hide calendars you don't want.
- **Events and tasks:** add, edit and delete events with a title, place and time or for the whole day; tasks with due dates. The Portik calendar and tasks stay on this computer only; a new event can also go to a calendar of your CalDAV account.
- **Alerts:** a card in the notch before an event (10 minutes to start with; Settings › Notch), with a **Join** button when there is a meeting link. Dated tasks ring at their time (09:00 without one) and can repeat every day, on weekdays, every week, month or year.
- **Public holidays:** Turkey's public holidays and religious feasts with their eves (until 2030), in red. On from the start in Turkish; turn it on or off in Settings › Notch.
- **Syncing:** calendar links (ICS) from Google, iCloud, Outlook, Proton and Nextcloud, and several CalDAV accounts (e.g. OpenCloud). Events in CalDAV accounts (Nextcloud, iCloud, OpenCloud, Fastmail…) can be **changed and deleted** in Portik, and the change is written to the calendar server; for a repeating event choose that day alone or all of them. Calendars added by link (Google and Outlook included) are **read only**. The details are kept in Windows Credential Manager. Settings › Notch › Calendar Sync.
- **Time:** timer, stopwatch, Pomodoro; optional second clock.

## System assistant

<table>
<tr>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="site/img/assistant-dark-en.webp" /><img src="site/img/assistant-en.webp" alt="App usage" /></picture></td>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/graphs-dark-en.webp" /><img src="docs/screenshots/graphs-en.webp" alt="Graphs" /></picture></td>
</tr>
</table>

| Tab | Content |
| --- | --- |
| Usage | How long each app was in front; counting stops after 5 minutes without input. You can give an app a daily time limit: a card in the notch when it is used up, the app is not closed. It also shows how long each app with an open window has been running |
| Summary | Week by week, compared with the one before |
| Keyboard and mouse | Key heat map and click counts (counts only; what you type is not stored, and counting can be stopped) |
| Events | Memory jumps, high CPU, slowing down from heat, low disk, FPS drops, with the likely cause |
| Graph | CPU, GPU, RAM, temperature, clock, download, disk, FPS; last 15 minutes, 1 or 6 hours |
| Memory | The biggest users; shrink one or all |
| Startup programs | Programs that start with the computer; turn one off or on again with a switch. The program stays |
| Uninstall programs | Installed programs and Microsoft Store apps; search, sort by size or date, remove. The program's own uninstaller opens |
| Cleanup | Temporary files older than 2 days, browser and developer caches, crash dumps, installer leftovers. What you pick is deleted for good, not moved to the Recycle Bin |
| Disk | A map of what takes up a drive or folder, a duplicate file finder, and how healthy the disks are (read only). What you pick is moved to the Recycle Bin and the space is freed when the bin is emptied; Windows and program folders can't be removed here |
| Shares | Images and files on your server: time left, copy, QR code, open, delete |
| Internet speed | Download, upload, latency; the last 5 results. Measured with M-Lab ([privacy](PRIVACY.md)) |

## Widgets

16 small windows on the desktop. Add them from **Dock › Tools › Widgets**, drag to move, resize from the corner; weather, system and music show more as they grow. There are 3 separate pages and 5 looks: Clear, Frosted, Matte glass, Liquid glass, Flat.

<p>
<img src="site/img/widget-weather-en.webp" width="270" alt="Weather" />
<img src="site/img/widget-system-en.webp" width="270" alt="System" />
<img src="site/img/widget-music-en.webp" width="270" alt="Music" />
<img src="docs/screenshots/widget-calendar-en.webp" width="270" alt="Calendar" />
<img src="docs/screenshots/widget-usage-en.webp" width="270" alt="AI usage" />
<img src="site/img/widget-todo-en.webp" width="200" alt="To-do" />
</p>

- **Time and weather:** Clock, Weather, Calendar
- **System:** System (click it to open the assistant), Processes, Docker, Game summary (FPS, stutter and temperature of games longer than 2 minutes; FPS needs you to be in the Windows "Performance Log Users" group)
- **Media:** Music, Identify song, Audio (level and output device)
- **Productivity:** Note, To-do, Timer (5, 10, 25 minutes)
- **AI and markets:** AI agent, AI usage, Markets (gold, silver, currencies and coins of your choice, with price alerts)

**AI usage:** the widget lists Claude Code and every service you added a key for; the list scrolls. A click opens a window with limits, balance, and tokens for the last 24 hours, 7, 30 or 90 days by service, model and day. OpenRouter, DeepSeek, Kimi, DeepL and Groq tell how much is left; for the others only the tokens that went through Portik are counted.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/usage-dark-en.webp" /><img src="docs/screenshots/usage-en.webp" width="700" alt="The AI usage window" /></picture>

### Song recognition

**Dock › Tools › Identify song**, or **Listen** in its widget. It hears what the computer plays, not the microphone, finds the song with its cover and opens it in Spotify or YouTube Music. Songs it found stay in a list.

## AI agents

While Claude Code or another agent works, the notch shows its state (working, waiting for you, done, error) and lets you answer permission questions. It can play a sound when an agent waits, finishes or fails. Your own scripts can send notifications with `portik.exe agent notify`.

Turn it on in **Settings › Notch › AI agents**. Portik adds its hooks to `~/.claude/settings.json` and removes them when you turn it off; restart Claude Code sessions that are open. Details: [docs/agents.md](docs/agents.md).

## Look and settings

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/settings-dark-en.webp" /><img src="docs/screenshots/settings-en.webp" width="700" alt="Settings" /></picture>

- One design language across windows, notch, dock and widgets.
- **Style:** Solid, Frosted Glass, Liquid Glass, Material You; the glass styles can show the wallpaper behind them.
- **Theme:** Portik's day and night colours (default), dark, light, following Windows, your own colour or adapting to the accent; 9 presets; accent colour, opacity, saturation, brightness; syncing the Windows accent; a winter theme with snow.
- **Scale:** 80% to 130%; rounded top screen corners.
- **Language:** English, Turkish, German, Spanish, French, Polish, Chinese, Arabic. Screens added in Portik, such as the clipboard, downloads and toolbox, are in Turkish or English only.
- **Lite mode** (off by default): for weak computers it turns off transparency, blur, animations and glows; you also choose about the music bars, system meters, dock previews and desktop widgets. Turning it off brings your own settings back as they were.
- **Game mode** (off by default): while a full-screen app is in front, the notch and dock are hidden and listening to the keyboard and mouse stops.
- **Game boost** (off by default): while a full-screen game is in front it gets the processor before other programs and Windows notifications are silenced; both go back when you leave the game. Notifications that arrive during the game may not show up later either. The game's files and memory are not touched. In games with an anti-cheat (EasyAntiCheat, BattlEye, Vanguard, FACEIT) only the notifications are silenced. The gain depends on the computer; on a strong one you may not see a difference.
- **Memory saver:** hands back unused memory. The maximum option saves about 140 MB more by not using the graphics card and needs a restart.
- **General:** launch at login, 24-hour time, first day of the week, low battery limit, Legacy Mode for the old look.
- **Moving to another computer, and backup:** settings, dock, icons, widgets, notes, the Portik calendar and snippets in one file. If you want, AI keys, calendar accounts and the sharing server go in too; the file is then encrypted with your password (AES-256). A backup is made before importing and one click undoes it. Clipboard history is not moved.
- **Reset and uninstall:** Settings › About.
- **Help:** settings search (`Ctrl` + `F`), the **Guide**, a tour you can replay, diagnostics and logs.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/guide-dark-en.webp" /><img src="docs/screenshots/guide-en.webp" width="700" alt="Settings › Guide" /></picture>

All setting keys: [SETTINGS.md](SETTINGS.md).

## Install

1. Download `Portik-Setup-<version>.exe` from the [Releases](https://github.com/admayz/portik/releases/latest) page and open it.
2. If Windows warns about an unknown publisher, click **More info**, then **Run anyway**. Portik has no paid signing certificate. To check the file, compare its SHA-256 code with `SHA256SUMS.txt` on the same page.

To use Portik without installing it, the same page has a zip with `portable` in its name.

**What it needs:** 64-bit Windows 11 and WebView2 (included with Windows 11). At least 4 GB of memory is recommended. Not tried yet on Windows 10 or on a computer with 4 GB.

### Updates

New versions appear on the [Releases](https://github.com/admayz/portik/releases) page. With **Auto Update** on in Settings > About, Portik downloads and installs a new version as it starts. Only versions that have been out for at least 24 hours are installed this way, so a broken one can't reach everybody; the button on the same page updates without the wait. Auto Update is off by default. In a copy that was not installed (portable, or built by hand) updating only opens the Releases page.

While Portik stays open it looks for a new version once a day and only tells you; it never installs one by itself mid-work.

On the first start after an update, Portik shows what that version added and fixed; all of it stays in Settings > About > **What's New**.

To publish a version: [docs/releasing.md](docs/releasing.md).

### Build from source

You need [Rust](https://rustup.rs/) and [Bun](https://bun.sh/).

```powershell
bun install
```

```powershell
bun run tauri build --no-bundle
```

Output: `src-tauri\target\release\portik.exe`.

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

"Get link" and file sharing use your own Cloudflare account. **Settings › Ask & translate › Start the setup** takes you through it: opening an account, turning on R2 storage (it asks for a card; free up to 10 GB a month) and making a token with the permissions filled in. Portik sets up the rest and gives you a free `workers.dev` address, so no domain is needed.

To use your own domain (its DNS must be on Cloudflare), run the script in the source folder instead:

```powershell
powershell -ExecutionPolicy Bypass -File .\share\setup.ps1
```

The script signs in to Cloudflare, creates the bucket and the [Worker](share/worker.js), and writes the key to `share.json`.

## Privacy

Your data stays on your computer in `%APPDATA%\com.admayz.portik`. What goes online:

- **Song recognition:** a fingerprint of the sound goes to Shazam (not the sound).
- **Ask:** your question, any attached text and pictures and that conversation go to the AI service you chose in Settings.
- **Lyrics:** the song's title and artist go to [LRCLIB](https://lrclib.net).
- **Translation:** the text goes to the service you chose for translation or your own Worker (no image).
- **Get link:** the chosen image or file is uploaded to your server; anyone with the link can see it.
- **Downloads:** to the sites you download from; the engine is fetched from GitHub the first time; VirusTotal only gets the file hash.
- **Claude usage:** its widget and window read the Claude Code login token on this computer (`~/.claude/.credentials.json`) and send it only to Anthropic (`api.anthropic.com`) to ask for your limits. The token is not stored.
- **Weather and air quality:** your location goes to Open-Meteo. Without a chosen city it is found from the IP address, through ipapi.co, freeipapi.com, ipwho.is or get.geojs.io.
- **Rates and markets:** read from xaus.com (gold, silver, dollar), open.er-api.com and CoinGecko.
- **Calendar sync:** the calendar servers you added.
- **Connection check:** the internet alert and the ping reading make short connections to 1.1.1.1, 8.8.8.8 and www.msftconnecttest.com; they carry no information.
- **Stream alerts:** Kick and Twitch are asked only if you listed channels.
- **AI usage:** OpenRouter, DeepSeek, Kimi and DeepL are asked for your balance or limit with your own key.
- **Phone panel:** the phone and the computer talk directly on your home network. If you connect the Slack page, unread messages are read from Slack; Discord is read from the Discord app on the computer, and discord.com is contacted to sign in and renew the session.
- **Update checks:** the releases on GitHub.
- **Internet speed test:** contacts M-Lab only when you start it. M-Lab publishes your IP address, the time and the result: [PRIVACY.md](PRIVACY.md).

## Troubleshooting

- **Does not start:** antivirus (e.g. Norton) may have quarantined the exe; restore it and exclude `%LOCALAPPDATA%\Programs\Portik`.
- **Log:** `%APPDATA%\com.admayz.portik\logs\portik.log` or **Settings › Diagnostics**.
- **Ask does not answer:** an AI has to be chosen in **Settings › Ask & translate** and its key saved. With OpenCode, check that it is installed and signed in.

## License and credits

[GPLv3](LICENSE).

Portik is a modified version of [Nectar](https://github.com/sonder-studio/Nectar) (1.14.0), which itself grew from Bloom.

- [Nectar](https://github.com/sonder-studio/Nectar) by kua8 and contributors
- [Bloom](https://github.com/SehajveerSingh2005/bloom) by Sehajveer Singh, the original idea and code
- [Smooth](https://github.com/fursonek/smooth): how taskbar progress messages are read (GPL-3.0)
- [SongRec](https://github.com/marin-m/SongRec) for the song recognition algorithm (GPL-3.0)
- [Mister Download Manager](https://github.com/anefzaoui/misterdownloadmanager), the download engine (GPL-3.0); fetched unchanged from its own GitHub page when you ask for it
