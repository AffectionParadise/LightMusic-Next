<p align="center">
  <a href="https://github.com/AffectionParadise/LightMusic-Next/releases/latest"><img src="docs/assets/lightmusic.svg" width="100%" alt="LightMusic-Next · A desktop music player for Windows, macOS and Linux" /></a>
</p>

<h1 align="center">LightMusic-Next</h1>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

<p align="center">One queue for your library and online music. Sing along with word-synced lyrics and revisit your year in sound.</p>

<p align="center">
  <a href="https://github.com/AffectionParadise/LightMusic-Next/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/AffectionParadise/LightMusic-Next?logo=github&amp;label=release&amp;color=167e78" /></a>
  <a href="https://github.com/AffectionParadise/LightMusic-Next/releases"><img alt="Total downloads" src="https://img.shields.io/github/downloads/AffectionParadise/LightMusic-Next/total?label=downloads&amp;color=3975ba" /></a>
  <a href="https://github.com/AffectionParadise/LightMusic-Next/actions/workflows/verify-updates.yml"><img alt="Desktop update verification" src="https://img.shields.io/github/actions/workflow/status/AffectionParadise/LightMusic-Next/verify-updates.yml?branch=main&amp;logo=githubactions&amp;logoColor=white&amp;label=updates" /></a>
  <a href="LICENSE"><img alt="AGPL-3.0-only" src="https://img.shields.io/badge/license-AGPL--3.0--only-7052a5" /></a>
  <br />
  <a href="docs/architecture/platforms.md"><img alt="Windows, macOS and Linux" src="https://img.shields.io/badge/desktop-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-456079" /></a>
  <a href="package.json"><img alt="Electron and TypeScript" src="https://img.shields.io/badge/Electron-TypeScript-2876a3?logo=electron&amp;logoColor=white" /></a>
  <a href="https://github.com/AffectionParadise/LightMusic-Next"><img alt="Stars" src="https://img.shields.io/github/stars/AffectionParadise/LightMusic-Next?color=b37423" /></a>
  <a href="https://github.com/AffectionParadise/LightMusic-Next/issues"><img alt="Open issues" src="https://img.shields.io/github/issues/AffectionParadise/LightMusic-Next?label=issues&amp;color=865695" /></a>
</p>

<p align="center">
  <a href="https://github.com/AffectionParadise/LightMusic-Next/releases/latest"><strong>Download</strong></a> ·
  <a href="#screenshot">Gallery</a> ·
  <a href="docs/README.md#english">Docs</a>
</p>

LightMusic-Next is the Electron, React and TypeScript edition of [LightMusic for Java](https://github.com/AffectionParadise/LightMusic). The installer includes the runtime. Open **LightMusic** to start listening.

| Start here | What you can do |
| --- | --- |
| [First launch](#download-and-launch) | Pick the right installer and play a local track |
| [User guide](#user-guide) | Import music, search for playlists, read lyrics and explore your listening report |
| [Settings](#settings-reference) | Find audio, appearance and shortcut preferences |
| [Moving or upgrading](#data-backups-and-updates) | Save your profile and import playlists from Java |
| [Troubleshooting](#troubleshooting) | Check silent playback, missing lyrics and failed downloads |
| [Local development](#building-from-source) | Run a snapshot, explore the [project layout](#project-layout) and build an installer |

## Download and launch

1. Open [Releases](https://github.com/AffectionParadise/LightMusic-Next/releases/latest) and expand **Assets**. Match the end of the filename to your system and CPU.
2. Download the matching `.sha256` file. Compare the digest with `Get-FileHash` on Windows, `shasum -a 256` on macOS or `sha256sum` on Linux. Back up your profile before upgrading.
3. Install the player using the instructions below. Older macOS and Linux archive releases need one manual upgrade. Drop a local track into the player to check playback before configuring online sources.

- **Windows** Run `win-x64.exe` or `win-arm64.exe`. Choose the install folder and scope. Installing for all users requires administrator approval.
- **macOS** Choose `mac-x64.pkg` for Intel or `mac-arm64.pkg` for Apple Silicon. Open the package and choose a destination.
- **Linux** Download `linux-x64.run` or `linux-arm64.run`. In the download folder, run `sh LightMusic-Next-linux-x64.run`. Substitute the ARM64 filename when appropriate.

Windows builds lack Authenticode signing. macOS builds are ad-hoc signed without notarization. Some Windows ARM64 audio components need x64 compatibility. Linux tray, click-through and always-on-top support varies by desktop. See [release notes in Chinese](docs/release.md) and [earlier versions](docs/planning/release-history.md#english).

## Screenshot

![Bad Apple!! with album art, spectrum and playback controls on the left, and synchronized Japanese lyrics, romanization and Chinese translation on the right](docs/screenshots/bad-apple.png)

| Local library | Discover |
| --- | --- |
| ![Light theme showing tracks, cover art, artists and albums](docs/screenshots/library.png) | ![Charts, curated playlists and category filters](docs/screenshots/discover.png) |
| **Listening report** | **Themes and colors** |
| ![Listening time and days beside an illustrated record sleeve, with quarterly trends below](docs/screenshots/annual.png) | ![Theme library with the active theme, filters and previews](docs/screenshots/theme-library.png) |

[More screenshots](docs/screenshots/README.md) · [Immersive artwork](docs/screenshots/immersive-warm-wide.png) · [Card materials](docs/screenshots/card-materials.png) · [Poster preview](docs/screenshots/annual-studio.png)

The first screenshot shows multilingual lyrics for *Bad Apple!!*. The library, recommendations and listening report use demo data.

## Features

| Task | Tools |
| --- | --- |
| Organize a library | Folder scans, tag and cover editing, missing-file checks, relinking and playlists with both local and online tracks |
| Explore music | Search and browse 19 selectable sources for charts, playlists, albums, artists, radio, shows, music videos and profiles. Existing [Wikimedia Commons recordings](docs/guides/musicdl.md#无需登录的公开无损录音) stay in your library. |
| Listen and practice | Choose gapless playback, crossfade or [AutoMix](docs/guides/automix.md). Adjust pitch and speed independently, or loop a line or an A–B range |
| Read along | Word highlighting, glow and lift, spring scrolling, duet and backing parts, translations, romanization, Japanese readings and dual subtitles |
| Style | Regular lyrics, [Folia 0.8.6 animations and mods](third-party/folia/README.md), 19 bundled themes, scene backgrounds, eight spectrum styles and local fonts |
| Listen offline | Separate playback and download quality settings, music videos, lyric sidecars, scheduled batches, pause and resume, quality upgrades, integrity checks, tag and artwork repairs, and offline playback |
| Listen elsewhere | Desktop lyrics, mini player, [Windows taskbar playback controls](docs/guides/desktop.md#windows-任务栏播放控制), tray controls, public podcasts, [home libraries](docs/architecture/account-media.md) and system media controls |
| [Listening report](#listening-report) | Compare periods, explore daily to yearly patterns and replay your top tracks, all calculated on this device |

## User guide

The [Folia integration notes (Chinese)](docs/reports/folia-086-round4.md) cover AMLL lookup, playlist refresh, QQ Music preferences, Kugou recommendations, cloud playlist editing, fixed themes, drum rolls and OBS artwork.

Drop a local track into the window to import it. If you have a playlist URL, paste it into [Search](#search-and-save-online-playlists) and press Enter. Click the cover on the playback bar to open the lyrics.

### Import local music

Start in an empty **Local music** library. Add a file, press Enter on the highlighted track, then select the cover for lyrics or save the song to Favorites. Choose **Search online** if you have no local files. Reopen **Main menu → [Quick start](docs/screenshots/guide-en.png)** at any time.

Open **Local music** and add files or a folder. Dragging files into the window also works. Folder scans start at the top level. Enable subfolders under **Settings → Local library → Folders** to include nested albums. A minimum duration of zero keeps short clips.

Double-click a track to play it. Click the cover in the playback bar to open the player. Use `Ctrl` to select individual tracks, `Shift` for a range and `Ctrl+A` for the current list. Right-click the selection to queue tracks, edit tags or add them to a playlist. Removing a list entry keeps its file. Check the paths carefully when sending local files to the trash.

For an external drive, scan the library while the drive is available. If paths change, check local files, pick the new folder and review the proposed matches. Relinking updates library references and leaves the files in place.

In **[Favorites](docs/guides/library.md#我的收藏)**, press Ctrl+F to search across tracks, videos, playlists and other saved items. Select tracks to add them to a playlist. If you remove a favorite by mistake, choose **Undo** in the notification.

### Search and save online playlists

| What you have | What to do |
| --- | --- |
| A title or a line of lyrics | Choose a category in **Search**, then a provider. Lyrics highlight matching words. NetEase songs and programs have separate searches. |
| A public playlist URL | Paste it into Search, check the provider and press Enter. |
| A playlist number | Choose **More → Open by ID → Playlist ID** and select the provider. |
| No particular song in mind | In **Discover**, select a provider at the top right and open the filters. Scroll near the end for more results where available. |

Select an artist, album or host to open its page. If the ID is missing, the app can search by name. You can refresh chart details separately from the track list. Save a whole playlist or copy selected tracks into your own. Press `Alt+←` to go back.

#### Sign in to a provider

Select **Sign in to a music source** in the sidebar. Personal sections and favorite syncing vary by provider. The [sign-in guide](docs/reports/source-account-verification.md#从哪里进入) is in Chinese.

When you’re signed in to two or more sources, click **SIGNED IN** to collapse the list and make room for Search, Discover and playlists. The source you’re browsing stays visible. Click the heading again to show all sources.

- **Scan a code** with the mobile app for QQ Music, Kugou, Soda Music, Bilibili or Ximalaya. QQ Music and Ximalaya also allow website sign-in after you cancel scanning.
- For **NetEase Cloud Music**, choose **Sign in on website**. Complete verification in the separate window and wait for it to close automatically. Website sign-in is also available for Migu, Maoer FM, 5sing, Li Zhi, Qianqian, Douban, Duitang, Kuwo, Haokan Video and GGG Music. Kuwo shows public playlists and liked songs.
- **Coverage** is still unverified for personal sections on Haokan Video and GGG Music. Fa Jie and HiFiTi sign-in is experimental and may be unavailable during maintenance. YinYueTai uses a separate website session.

<details>
<summary>Examples by provider</summary>

| Provider | Try this |
| --- | --- |
| Kugou | Explore charts, free audiobooks or scores. Open public excerpts, numbered notation or ukulele chords. In Tencent Music charts, switch between UNI and Wave or check a song’s index and chart history. |
| Bilibili | Search by AU, AV or BV ID, or paste a video link with a part number. Browse the music and original song charts by issue. |
| Qishui (汽水音乐) | Leave Search empty for trends, then type for suggestions. Check both switches under **Settings → Search**. |
| Ximalaya | Browse hosts and recent episodes. Some free episodes without public RSS use the official player. FM stations offer three-day schedules, replays, live AAC recording and automatic reconnection. |
| YinYueTai | Browse public playlists, search the catalogue by artist or title and get recommendations based on local favorites. |

Toggle track play counts in **Settings → Appearance → Window & list**.

</details>

### Playback, lyrics and downloads

#### Control playback

Choose **More actions → Immersive cover** in the standard player to place track details and controls over the artwork. Lyrics stay alongside the cover in wide windows. In a narrow window, switch between **Lyrics** and **Cover** at the top left. [Wide layout](docs/screenshots/immersive-wide.png) · [Narrow layout](docs/screenshots/immersive-autumn.png)

| Task | Controls |
| --- | --- |
| Find a track | Open the queue from the playback bar. The four-square button opens the cover browser. Press `Ctrl+F` within either view. |
| Seek | Hover over the timeline to preview lyrics. Release a drag to seek or press `Esc` to cancel. Click the elapsed time to enter a position in seconds. |
| Skip to a chorus | Focus the timeline and press `Shift + ← / →`. Gradients mark choruses and highlights. Diamonds mark cues and vocal entries. |
| Practice | In the track menu, open playback tools to loop a phrase or chapter. Adjust pitch independently or link pitch and speed in tape mode. |

Under **Appearance → Timeline markers**, choose whether to estimate missing sections from timed lyrics and audio. The player labels estimates and processes them locally. It can analyze local files and complete playback caches while paused.

#### Adjust effects

Start with one of 24 EQ curves or 18 [sound scenes](docs/guides/widgets.md#推荐音效与声学适配). Adjust device tuning or set six bands per ear.

Open **Effects → ViPER style** for a separate ten-band EQ, dynamics, bass, clarity, room reflections, headphone surround and WAV or IRS convolution. You can import legacy XML or PRF profiles, [assign profiles to outputs](docs/guides/playback.md#设备切换与-v4a-导出) and export a folder, XML or PRF. [DDC](docs/guides/playback.md#ddc-耳机校正) supports the original headphone library and personal VDC files.

#### Add lyrics and readings

For `Rain.flac`, put a matching file in the same folder. Word timing takes priority over line timing and plain text. A matching sidecar wins at equal precision. Japanese readings from QRC or TTML take priority over local inference.

| Track | File examples |
| --- | --- |
| Main lyrics | `Rain.ttml`, `Rain.amll.json`, `Rain.lrcn`, `Rain.lrc2`, `Rain.elyr`, `Rain.sxf`, `Rain.lrc` |
| Translation | `Rain.trans.lrc` |
| Latin script | `Rain.roma.lrc` |
| Japanese readings | `Rain.kana.lrc` |

Use **Open lyrics file** for supported singing projects, scores, songbooks, PK2 or RLF projects. AMLL and Lyricify tracks can carry backing vocals and translations. See the [lyrics guide](docs/guides/lyrics-and-sources.md#english) for details.

**Read and seek.** Scroll, drag or use `Page Up` and `Page Down`. Double-click a line or click its timestamp to seek. Press `Home` to follow the current line again. The default return delay is five seconds. Open **Lyric options → Lyric style** and use the sliders next to **Normal** to choose Classic or Spacious and tune typography, scrolling, sustained notes, duets and the follow delay. Adjust the offset for a consistent timing error. Word highlighting, translation, romanization and furigana have separate controls.

[Open the frame viewer](https://affectionparadise.github.io/LightMusic-Next/) to compare sustained notes, line scrolling and duet handoffs. Choose a lower bandwidth preview, download a silent MP4 or save all three clips for offline viewing. See [sources and measurements](docs/guides/lyrics-native.md#参考来源).

The [lyrics design review](docs/planning/amll-lyrics.md) (in Chinese) uses player screenshots and an interactive comparison to explore how backgrounds affect reading ahead and bilingual layouts.

#### Timer and player views

Choose **More → Sleep timer** to set a duration, a local time or a track count. You can let the current track finish. Click the large artwork to zoom, rotate or save it.

**Choose a view.** The lyrics menu offers regular lyrics and full-window Folia scenes. Open **Playback options → Tune** to edit the active effect. Press `Ctrl+F` to find a control or choose **Tuned** in the style list to revisit customized effects. Turn on **Switch Folia styles on track change** to shuffle, remember a style per song or choose by tempo. Open **Playback options → Folia effects** in the lower right or **Settings → Lyrics → Folia effects** to adjust switching, backgrounds, cinema, harmony, fonts, subtitles and the auto-hide behavior of the player bar. Use the sliders icon next to a style to preview its controls, then save the settings or apply the style. Try 52Hz for expanding rings, IronTime for timed sparks or Tune for pixel art. Electron renders the bundled stages locally. Desktop lyrics offer one line, a bilingual layout and a sing-along view with a preview of the following line. Hold `Shift` while dragging for horizontal movement. Unlock a click-through window from the tray or the lyrics menu. [Visualizer credits](third-party/folia/mods/community/sources.json)

Open **Main menu → Music Island** for floating lyrics and transport controls. Click the lyrics to open a [landscape card](docs/screenshots/island-card.png), switch to portrait, or enter full-screen focus mode. Press `Esc` to return one step at a time. Drag the cover or lyrics to move the strip. Drag the card header for independent placement. Reopening restores the layout. Choose **Move Music Island to this display** in the main menu to bring it back. [Window tests](docs/reports/music-island.md)

On Windows, choose **LightMusic → Windows · Auto** at the top of the card, or pin a player. Music Island shows the metadata, artwork and controls that players such as NetEase Cloud Music and QQ Music share with Windows. Synced lyrics use matching local tracks first. **Find lyrics online** optionally sends the title and artist to lyric providers for this connection.

#### Comments, videos and downloads

**Check a recording.** The audio badge shows the actual playback quality when known. Open track information to switch sources manually. Check the artist, album, duration and live or studio version. Playback recovery and automatic quality upgrades have separate switches. The player verifies a replacement before handing over.

**Download a collection.** Right-click a playlist or album and select **Download all**. Choose a separate folder or save directly in the configured download folder. Review the tracks, destination and skipped count before starting.

- **Tracks and videos.** The track menu groups comments, downloads and linked videos. Click **MV** to play, or right-click for download options. Enable [embedded lyrics](docs/architecture/account-media.md) under **Settings → Downloads → Quality & lyrics**.
- **Manage downloads.** Filter by status or artist, sort by column and select jobs to pause, resume, retry, cancel or remove. Use `Shift` for a range, `Ctrl+A` for all filtered jobs and `Esc` to clear the [selection](docs/screenshots/download-center-batch.png).
- **Check a file.** Expand a job to inspect restored bytes, verify the file or request higher quality. Double-click a linked file to play it locally. Removing a record keeps the file unless you select the trash option.

### Listening report

Open **Library → Listening report** and choose a day, week, month, quarter, year or all time. The [date picker](docs/screenshots/listening-dates.png) also accepts custom ranges across months.

| Question | Where to look |
| --- | --- |
| Which songs stayed with me? | Rank tracks by days or months heard and check listening patterns across days. |
| How did my habits change? | Compare equal periods and explore genre, album, decade, tempo and current favorites. |
| What did I play that day? | Select a point on the chart or choose **Play top tracks** to start a new queue. Playback insights show sessions, early changes, coverage and repeats. |
| Can I save a memory? | Use **Play my story**, then **Create poster**. Choose one of five designs and hide track and artist names before saving a [1200 × 1600 PNG](docs/screenshots/annual-poster.png). The bright point in Orbit marks your [peak listening time](docs/screenshots/listening-patterns.png). |

Group the [playback timeline](docs/guides/history.md#playback-history) by date or session to report on individual tracks or a selection. Hiding the report under **Settings → Appearance → Sidebar & shortcuts**, pausing recording or setting the recent limit to zero preserves existing [statistics](docs/guides/annual.md#listening-report).

### Themes and colors

Go to **Settings → Themes → Themes & material → [Card material](docs/screenshots/card-materials.png)** to choose Classic, Frosted, Liquid glass, Aurora or Solid. Cards default to Classic and the player bar to Frosted. Each saves its own finish and tint level.

Open the palette and click a theme to apply and save it. Double-click to also close the window. Choose **Edit a copy** to preview HEX, RGB or HSV adjustments, then select **Save and apply** to use the copy. Use Themes to adjust color mode, cover accents, contrast and the playback bar. You can exchange `.lmt` themes and import Java custom theme folders. Under Appearance, refresh system fonts, preview a family and set different fonts for the interface and lyrics. Importing a font creates an application copy.

### Background effects

Open **Settings → Themes → Background** or **Lyric options → Background**. Pick the target scene before choosing an image, cover or color. For smooth color motion, select the fluid style and flowing motion, then set grain to zero. The main window, regular player and Folia can have separate scenes. Dialogs and the mini player use static backgrounds. An active system material hides the application background until you turn it off. Click the spectrum to compare styles and adjust response, colors and frame rate.

### Settings reference

Press `Ctrl+F` in Settings, choose a result with the arrow keys and press `Enter`. Use the information button for an explanation. Pages are listed in sidebar order under Interface, Music, Application and Advanced.

| Page | Look here for |
| --- | --- |
| Appearance | Fonts, sidebar shortcuts, cover browser, now playing card and [toolbar order and visibility](docs/guides/settings.md#自定义播放底栏) |
| Lyrics | [Lyric matching, filters and millisecond calibration](docs/guides/settings.md#选择并校准歌词), word timing, furigana, desktop lyrics and [QTRLE, ProRes 4444 and VP9 lyric videos with alpha and optional local audio](docs/guides/lyrics-and-sources.md#导出透明歌词视频) |
| Themes | Theme library, window materials, player bar backgrounds (Frosted, Liquid glass, Aurora or Solid), blur and shade per scene |
| Mini player | [Preview the player and lyrics](docs/screenshots/mini-settings.png), pin the window, set docking and hide delay, adjust wheel volume and queue height |
| [Desktop](docs/guides/desktop.md) | Interface scale, main window click-through and unlock, close action, tray, title bar, live wallpaper and display selection |
| Motion & performance | Quality presets, Folia stage comparison, per-area motion controls, background throttling and GPU preference |
| [Playback](docs/guides/playback.md#播放控制) | Next-track preparation, transitions, loudness, queue behavior, quality, video and track tools |
| Audio output | Devices, effects and equalizer, output path, sample rate, bit depth and resampling |
| [Local library](docs/guides/local-library.md) | Watch music folders, exclude subfolders, fill missing tags in the library, prioritize local or online lyrics, sort and manage history |
| Sources | [Sign in from the sidebar or Settings, browse personal sections and sync favorites](docs/reports/source-account-verification.md), [Source configuration and imports](docs/guides/lyrics-and-sources.md#lx-自定义音源), default search source, per-section memory, fallback and retries |
| Search | Suggestions, trends, history and page size |
| Downloads | Folders, naming, concurrency, duplicates, quality and lyrics |
| General | Startup, initial volume, language and updates |
| Shortcuts | Enable, remap or reset in-app bindings |
| Network | Timeouts, read-ahead and proxy |
| [Connections](docs/guides/connections.md) | OBS, local lyric API, external stage, media servers, Navidrome, Folia AI, visual sync and Discord presence |
| [Storage & backup](docs/guides/storage.md) | Inspect and clear individual caches, set limits and folders, preview appearance codes, transfer selected settings, back up playlists and roll back imports |
| About | Project links, [optional donations](docs/guides/donation.md#english), update channels, manual checks and release history |
| Engine | Buffer history, negotiated output, codecs and events |
| Developer | Filter runtime logs, monitor memory and CPU, check runtime and resource files, copy diagnostics or open DevTools and engine diagnostics |

### Default keyboard shortcuts

Press `Ctrl+K` (`⌘K` on macOS) in the main window or choose **Main menu → [Command palette](docs/guides/playback.md#命令面板)**. Try `volume 35`, `queue #2` or `search Coastline`, then press Enter. [English commands](docs/guides/playback.md#英文命令速查) such as `jot`, `note Chorus`, `visualizer sonnet` and `sleep --tracks 3` work in both languages. See [desktop hotkey tests](docs/reports/command-shortcuts.md) for platform coverage and Wayland requirements. Use the back arrow beside the search results or `Alt+Left` to go back one level.

Choose **Settings → Shortcuts** to customize the palette key and individual commands. Press Backspace to clear a binding. Shortcuts are in-app by default. Enable **Global** for a combination you want to use in the background. Text fields, menus and dialogs can take precedence. Use the tray to restore a hidden main window.

| Action | Default key |
| --- | --- |
| Play or pause | `Ctrl+F5` |
| Previous / next | `Ctrl+←` / `Ctrl+→` |
| Seek back / forward | `Ctrl+Alt+←` / `Ctrl+Alt+→` |
| Volume up / down | `Ctrl+↑` / `Ctrl+↓` |
| Mute | `Ctrl+M` |
| Desktop lyrics | `Ctrl+L` |
| Mini player | `Ctrl+Shift+M` |
| Show main window | `Ctrl+Shift+H` |
| Runtime log / Memory monitor (main window) | `Alt+Shift+D` / `Alt+Shift+M` |
| Window or video fullscreen | `F11` |

## Data, backups and updates

**Default profile locations**

- **Windows** `%APPDATA%\LightMusic-Next` for the installed app
- **macOS** `~/Library/Application Support/LightMusic-Next`
- **Linux** `$XDG_CONFIG_HOME/LightMusic-Next` or `~/.config/LightMusic-Next`

An existing profile from an earlier Electron build may still be in its original folder. Quit the player completely before copying the active profile. Back up local media, download folders and external artwork separately. A playlist JSON export does not contain those files.

**Java migration.** Open **Settings → Storage & backup → Import & backup**. Choose a trusted Java folder, LMD or BAK. Select lists and favorites only to keep your playback session, or choose full import to replace the queue and history and restore compatible settings. JSON merges lists and favorites only. Review missing files before confirming. You can restore either of the two latest pre-import snapshots. Keep a separate backup of your media files. [Migration checks in Chinese](docs/parity/java-next-implementation.md) · [Remaining features and APIs (Chinese)](docs/reports/java-catalogue-gaps.md)

**Updates.** In **Settings → About**, check for updates, browse release history or opt into preview builds. Startup checks use the stable channel by default. You can skip a release, defer reminders for a day or resume a cancelled download. The updater reuses matching installer blocks when available. Background downloads are optional and installation needs confirmation. Clients expecting previous filenames need one manual upgrade. For a portable Windows installation, quit the app and back up `LightMusic Data`. Copy its contents into an empty `%APPDATA%\LightMusic-Next` before first launch. Keep the original until you verify your library.

**Network choices.** Third-party resolvers, playback recovery and online lookup for missing lyrics are enabled by default. Download recovery across providers is initially off. External resolvers may receive a track ID or hash and requested quality. Online lyric matching can use song and artist names. Source plugins initialize during import and may make network requests. Only import trusted scripts and keep plugin backups private.

## Troubleshooting

| Symptom | First check |
| --- | --- |
| Missing assets or failed launch | Install or extract the full package for your CPU. Check write access. For a source checkout, run `npm ci` and `npm run build:folia`. |
| Search works but playback fails | Check another public sample, inspect track information and try an available quality. A search match alone does not guarantee a stream. |
| Playback works but the download fails | Check the job reason, destination and free space. Choose **Download from another source** on a failed track to look for a downloadable copy of the same recording. |
| Lyrics drift or stop moving | Press `Home`. Check the recording version, sidecar name, timing precision and offset. Compare with regular lyrics. |
| A visualizer stays blank | Try a track with timed lyrics and switch to regular lyrics. Include the style name, timestamp and playback state in a report. |
| Silence, stalls or distortion | Test a known local file on the default device, reset speed and bypass effects. Inspect **Engine → Codecs & events**. Check the bundled Windows GStreamer directory or compatible local decoders on other systems. |
| A file picker or cache fails | Check the desktop session, access to the selected path and available space. Manage generated files under **Storage & backup**. Keep your media and profile backed up. |

## Building from source

Use Node.js 26 and npm. Building the extended caption engine and packaging releases also requires the .NET 10 SDK. Only Java reference checks need a compiled Java checkout and the matching JDK.

```shell
git clone https://github.com/AffectionParadise/LightMusic-Next.git
cd LightMusic-Next
npm ci
npm run dev:snapshot
```

The snapshot keeps playing while you edit or run a normal build. Restart it to load changes. Use `npm run dev` for hot reload. The VS Code launch profiles keep separate libraries. Do not reinstall shared dependencies while a snapshot is in use.

Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` before testing affected workflows. Use `npm run dist:win`, `npm run dist:mac` or `npm run dist:linux` on the target platform and CPU. Archives are written to `dist/`. Keep personal files outside this build directory. Run `node scripts/source.mjs` for the matching source archive.

The app and tray share [cover.svg](resources/icon/brand/cover.svg). Run `npm run icons` after changing it. Keep stable theme IDs when editing [theme presets](resources/theme/presets.json). See the [developer guide](docs/development.md) for generation and verification.

## Project layout

When you click an online track, the view sends a command through the preload bridge to the main process. The playback session requests a playable resource from the media service. The selected engine decodes and plays it. Use the last successful step to narrow down the problem.

| Symptom | Where to start |
| --- | --- |
| A click does nothing | Find the action in [React views](src/renderer/src/features/) and check the [preload bridge](src/preload/index.ts). |
| Playback state stays unchanged | Trace the session in the [main process](src/main/index.ts) and check the [shared types](src/shared/). |
| One provider fails | Follow the [service](src/services/) to the relevant [provider](src/services/sources/). |
| Wrong order or no sound | Check queue rules in [core](src/core/) and effects in the [audio graph](src/renderer/src/audio/). |
| Lyrics work but visuals fail | Compare the [Folia stage](src/folia/) with its [upstream snapshot](third-party/folia/) and verify bundled modules. |

The [source map](docs/project-layout.md#development-layout) lists directories and dependencies. The [provider guide](docs/architecture/source-modules.md#english-summary) explains how to add a source.

See [search, playback and task defaults](docs/guides/settings.md#调整搜索播放和任务默认值) and the [verification matrix](docs/reports/settings-options.md) for scope and reset behavior (in Chinese).

Before adding a preference, check the [field inventory and reset scopes](docs/reports/settings-inventory.md) and the [settings design proposal](docs/architecture/settings-design.md). Both documents are in Chinese.

Write project code comments in Simplified Chinese. Run `npm run check:comments` separately or as part of `npm run lint`. Use [the module check](docs/project-layout.md#分层与大文件检查) to review dependencies and large files. See the [contributor guidelines](AGENTS.md#中文注释) for scope and file placement. The [module review](docs/reports/architecture-large-files.md) documents the refactoring and Windows GStreamer startup tests in Chinese.

For design proposals and prototypes, see [development references](docs/README.md#开发与维护) in Chinese. Before tuning performance, compare the sample sizes and methods in the [benchmark reports](docs/README.md#性能与内存).

## Reporting issues and contributing

[Search existing reports](https://github.com/AffectionParadise/LightMusic-Next/issues?q=is%3Aissue) before you [choose an issue form](https://github.com/AffectionParadise/LightMusic-Next/issues/new/choose). Report one problem at a time. For bugs, describe the steps, what happened and what you expected. Include the failing stage for provider issues or the timestamp for lyrics. Remove credentials and personal data. See the [reporting guide](docs/guides/issues.md#report-an-issue).

In a [pull request](https://github.com/AffectionParadise/LightMusic-Next/pulls), explain the change, scope and verification. Include before and after screenshots for UI changes.

## Acknowledgments

Thanks to the Java player contributors, the projects documenting provider APIs and the authors of Folia, Folium Compound, IronTime, LIZI Mods, liziair and other visualizers. See [credits and resource origins](docs/credits.md) and the [community module list](third-party/folia/mods/community/sources.json).

## License and corresponding source

LightMusic-Next uses [GNU AGPL v3 only](LICENSE). To inspect a specific release, use its matching `LightMusic-Next-source.zip`. The [repository](https://github.com/AffectionParadise/LightMusic-Next) contains the commit history.

| File | Coverage |
| --- | --- |
| [Upstream notice](resources/legal/NOTICE.md) | Upstream projects and retained notices |
| [Historical license](resources/legal/APACHE-2.0.txt) | Apache License 2.0 |
| [JavaScript notices](resources/legal/JS-NOTICES.txt) | Third-party dependencies |
| [Resource credits](docs/credits.md) | Fonts, themes, codecs and community modules |
