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
  <a href="https://github.com/AffectionParadise/LightMusic-Next/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/AffectionParadise/LightMusic-Next?color=b37423" /></a>
  <a href="https://github.com/AffectionParadise/LightMusic-Next/issues"><img alt="Open issues" src="https://img.shields.io/github/issues/AffectionParadise/LightMusic-Next?label=issues&amp;color=865695" /></a>
</p>

<p align="center">
  <a href="https://github.com/AffectionParadise/LightMusic-Next/releases/latest"><strong>Download LightMusic</strong></a>　·　
  <a href="#screenshot">Gallery</a>　·　
  <a href="#user-guide">User guide</a>　·　
  <a href="docs/guides/annual.md#listening-report">Listening report</a>　·　
  <a href="docs/README.md#english">Documentation</a>
</p>

LightMusic-Next is the Electron, React and TypeScript edition of [LightMusic for Java](https://github.com/AffectionParadise/LightMusic). The app is named **LightMusic**. Release packages include the runtime.

| What would you like to do? | Start here |
| --- | --- |
| Play your first track | [Pick a download](#download-and-launch) · [Import local music](#import-local-music) · [Find a playlist](#search-and-save-online-playlists) |
| Make it yours | [Themes and colors](#themes-and-colors) · [Settings](#settings-reference) · [Shortcuts](#default-keyboard-shortcuts) |
| Upgrade or get help | [Back up your profile](#data-backups-and-updates) · [Troubleshooting](#troubleshooting) · [Report an issue](#reporting-issues-and-contributing) |
| Contribute | [Build from source](#building-from-source) · [Project layout](#project-layout) · [Commit message guide (中文)](docs/commit-messages.md) · [AI collaboration guide (中文)](AGENTS.md) |

## Download and launch

1. Open [Releases](https://github.com/AffectionParadise/LightMusic-Next/releases/latest) and expand **Assets**. Match the end of the filename to your system and CPU.
2. Download the matching `.sha256` file. Compare the digest with `Get-FileHash` on Windows, `shasum -a 256` on macOS or `sha256sum` on Linux. Back up your profile before upgrading.
3. Choose installation for your account or for all users. The latter requires administrator approval. Older macOS and Linux archives require a one-time manual upgrade. Launch the player, then drop in a local track to test playback before configuring online sources.

| System | x64 | ARM64 | Launch |
| --- | --- | --- | --- |
| Windows | `win-x64.exe` | `win-arm64.exe` | Choose the installation scope and folder. |
| macOS | `mac-x64.pkg` | `mac-arm64.pkg` | Open the PKG and choose a destination. Choose x64 for Intel, ARM64 for Apple Silicon. |
| Linux | `linux-x64.run` | `linux-arm64.run` | Run `sh LightMusic-Next-linux-x64.run` in a terminal. Substitute the ARM64 filename when appropriate. |

Windows builds lack Authenticode signing. macOS builds are ad-hoc signed without notarization. Some Windows ARM64 audio components need x64 compatibility. Linux tray, click-through and always-on-top support varies by desktop. See [release notes in Chinese](docs/release.md) and [earlier versions](docs/planning/release-history.md#english).

## Screenshot

![Album art and playback controls on the left, with synchronized Japanese lyrics, romanization and translation on the right](docs/screenshots/bad-apple.png)

<table>
  <tr>
    <td width="50%"><a href="docs/screenshots/library.png"><img alt="Local library and playlists" src="docs/screenshots/library.png" /></a></td>
    <td width="50%"><a href="docs/screenshots/annual.png"><img alt="Listening report with sample data" src="docs/screenshots/annual.png" /></a></td>
  </tr>
  <tr>
    <td><strong>Your collection</strong><br/>Import music, edit tags and put your favorites in a playlist.</td>
    <td><strong>Listening report</strong><br/>Browse your listening calendar, replay top tracks and design a poster.</td>
  </tr>
</table>

[Search](docs/screenshots/search-sources.png) · [Discover](docs/screenshots/recommend-sources.png) · [Desktop lyrics](docs/screenshots/desktop-follow.png) · [Mini player](docs/screenshots/mini-tools.png) · [Downloads](docs/screenshots/download-center.png)

Images show several builds and themes. The listening report uses simulated data. Providers determine content and quality availability.

## Features

| Task | Tools |
| --- | --- |
| Organize a library | Folder scans, tag and cover editing, missing-file checks, relinking and playlists with both local and online tracks |
| Explore music | Category search and recommendations across 19 built-in sources. Available sections include charts, playlists, albums, artists, radio, programs, music videos and profiles |
| Listen and practice | Queue management, gapless playback, crossfade or [AutoMix](docs/guides/automix.md) with optional [local beat analysis and GPU acceleration](docs/guides/automix.md#gpu-加速和适配器) ([technical comparison in Chinese](docs/architecture/automix.md)), independent pitch and speed, EQ presets, lyric loops and A–B practice |
| Read along | Word highlighting, glow and lift, spring scrolling, duet and backing parts, translations, romanization, Japanese readings and dual subtitles · [Lyrics view comparison with Apple Music (Chinese)](docs/reports/apple-music-lyrics-review.md) |
| Personalize | Regular lyrics, 57 Folia animations, 19 bundled themes, scene backgrounds, eight spectrum styles and local fonts |
| Listen offline | Separate playback and download quality settings, music videos, lyric sidecars, scheduled batches, pause and resume, quality upgrades, integrity checks, tag and artwork repairs, and offline playback |
| Listen elsewhere | Desktop lyrics, mini player, [Windows taskbar playback controls](docs/guides/desktop.md#windows-任务栏播放控制), tray controls, public podcasts, [home libraries](docs/architecture/account-media.md) and system media controls |
| Listening report | Compare periods, explore daily to yearly patterns and replay your top tracks, all calculated on this device |

## User guide

### Listening report

Open **Library → Listening report** and choose a day, week, month, quarter, year, custom range or all time. Use the [date picker](docs/screenshots/listening-dates.png) to select dates across months. Choose **Play my story** to revisit your longest listening day, favorite time of day and top tracks. Back in the report, replay a favorite from the chart or choose **Play top tracks** to start a new queue.

To hide the shortcut, turn off **Listening report** under **Settings → Appearance → Sidebar & shortcuts**. Hiding it keeps your listening history and statistics.

Explore [listening patterns](docs/screenshots/listening-patterns.png) to see how often songs carry over across days. Choose **Create poster** to preview five designs. The brightest point in **Orbit** marks your peak listening time. You can hide the track and artist before saving a 1200 × 1600 PNG. [Preview the story](docs/screenshots/annual-story.png)

> [!NOTE]
> Group the [playback timeline](docs/guides/history.md#playback-history) by date or session. Create a report for a track or a selection, then open individual plays from the calendar and rankings. Pausing recording or setting the recent limit to zero preserves totals. [How it works](docs/guides/annual.md#listening-report) · [Sample poster](docs/screenshots/annual-poster.png)

Rank tracks by [days or months heard](docs/guides/annual.md#listening-report) and compare equal periods. **Library breakdown** groups time by genre, album, decade, tempo and current favorites. **Playback insights** shows sessions, measured coverage, early changes and repeat plays. [Metric definitions and design (Chinese)](docs/planning/listening-insights.md) · [Interactive example (Chinese)](docs/planning/listening-insights.html)

### Import local music

Start in an empty **Local music** library. Add a file, press Enter on the highlighted track, then select the cover for lyrics or save the song to Favorites. Choose **Search online** if you have no local files. Reopen **Main menu → [Quick start](docs/screenshots/guide-en.png)** at any time.

Open **Local music** and add files or a folder. Dragging files into the window also works. Folder scans start at the top level. Enable subfolders under **Settings → Local library → Folders** to include nested albums. A minimum duration of zero keeps short clips.

Double-click a track to play it. Click the cover in the playback bar to open the player. Use `Ctrl` to select individual tracks, `Shift` for a range and `Ctrl+A` for the current list. Right-click the selection to queue tracks, edit tags or add them to a playlist. Removing a list entry keeps its file. Check the paths carefully when sending local files to the trash.

For an external drive, scan the library while the drive is available. If paths change, check local files, pick the new folder and review the proposed matches. Relinking updates library references and leaves the files in place.

In **[Favorites](docs/guides/library.md#我的收藏)**, press Ctrl+F to search across tracks, videos, playlists and other saved items. Select tracks to add them to a playlist. If you remove a favorite by mistake, choose **Undo** in the notification.

### Search and save online playlists

Select **Sign in to a music source** in the sidebar. For NetEase Cloud Music, QQ Music, Kugou Music, Soda Music, Bilibili or Ximalaya, scan the code with the matching mobile app. For Migu Music, Maoer FM, 5sing, Li Zhi, Qianqian Music, Douban, Duitang, Kuwo, Haokan Video or GGG Music, select **Sign in on website**. Kuwo shows public playlists and liked songs. Haokan Video and GGG Music still need verification with signed-in users. Website sign-in for Fa Jie and HiFiTi is experimental. HiFiTi cannot verify accounts during maintenance. YinYueTai offers [public channel playlists, artist and title search within the catalogue, and recommendations based on local favorites (Chinese)](docs/reports/yinyuetai.md). Its account still uses a separate website session. [Tests and limitations (Chinese)](docs/reports/community-accounts.md) · [Earlier coverage (Chinese)](docs/reports/website-sessions.md). You can also use the website after cancelling a QQ Music or Ximalaya scan or when NetEase requests additional verification. [Website sign-in, personal sections and test coverage (Chinese)](docs/reports/website-accounts.md) · [Ximalaya and new recommendations (Chinese)](docs/reports/upstream-recommendations.md) · [Personal sections and test coverage (Chinese)](docs/reports/account-api-audit.md) · [Sign-in, restoration and sign-out (Chinese)](docs/reports/source-account-verification.md#从哪里进入)

In **Discover**, select **KuGou** and open **Featured charts**, **Free audiobooks** or **Sheet music** in the top row. The score button beside a song opens public excerpts, locally rendered numbered notation and ukulele chord shapes when available. Under **Charts**, open the Tencent Music chart to switch between UNI and Wave. A song’s related versions include its music index and chart history. [Score reader and chart tests (Chinese)](docs/reports/kugou-reader.md) · [Playback and download tests (Chinese)](docs/reports/kugou-full-verification.md)

Enter a Bilibili AU, AV or BV ID in Search, or paste a video link with a part number. Select Bilibili in **Charts** to browse the music and original song charts by issue. [Legacy playlists, uploads and video resolution (Chinese)](docs/guides/library.md#哔哩哔哩音乐和视频) · [Integration checks and limitations (Chinese)](docs/reports/bilibili-api-audit.md#接入与复测)

[Cross-provider relevance ranking proposal (Chinese)](docs/planning/search-relevance.md) · [Search layouts and review (Chinese)](docs/planning/search-ui.md) · [Nine provider searches retested](docs/reports/search-recovery.md) · [Search interactions, provider checks and timing results (Chinese)](docs/reports/search-refactor.md) · [NetEase API audit (Chinese)](docs/reports/netease-api-audit.md) · [NetEase integration tests (Chinese)](docs/reports/netease-api-verification.md) · [Qianqian Music API audit (Chinese)](docs/reports/qi-api-audit.md) · [QQ Music API audit (Chinese)](docs/reports/qq-api-audit.md) · [Migu Music API audit (Chinese)](docs/reports/migu-api-audit.md) · [Migu search, playback and download tests (Chinese)](docs/reports/migu-api-verification.md) · [Kuwo API audit (Chinese)](docs/reports/kuwo-api-audit.md)

- **Search** works best for known titles. Choose the category before the provider. NetEase songs and programs have separate searches. Lyric results highlight the matching words. Artist, album and host links open their pages or search by name when an ID is missing. Toggle song play counts in **Settings → Appearance → Window & list**. [Search review and proposals (Chinese)](docs/planning/search-redesign.md)
- Select **Qishui (汽水音乐)** with an empty search field to see trending terms. Start typing for suggestions. Both suggestions and trending searches must be enabled in **Settings → Search**.
- **Discover** groups charts and recommendations by provider. Open a chart to see its provider, ID, artwork and available description. Refresh those details independently of the tracks. Change the source in the upper right, then open the filter to pick tags. Scroll near the end to request more items where available.
- Paste a supported public playlist URL into Search, check the provider and press Enter. For a numeric ID, choose **More → Open by ID → Playlist ID**, select the provider and enter the number. You can also browse public playlists from a profile. Save the playlist itself or copy selected tracks into one of your own lists. `Alt+←` takes you back.

Choose **Ximalaya** in **Discover** to browse live FM, topics, new episodes and host charts from the top row. Free episodes without public RSS can use the official player. Open a station for its three-day schedule, available replays, live AAC recording and automatic reconnection. [Ximalaya playback and catalog notes](docs/reports/ximalaya-integration.md) (Chinese) explain which episodes have public podcast audio.

### Playback, lyrics and downloads

Open **Effects → ViPER style** on the playback bar for a separate ten-band EQ, convolution, room reflections, device correction and dynamics. See the [feature comparison and measurements across nine audio paths](docs/reports/viper-parity.md) and [measurements against the original driver](docs/reports/viper-driver.md). The follow-up reports cover [headphones, reverb, tube and latency](docs/reports/viper-focus.md), [stereo phase, true peaks and playback recovery](docs/reports/viper-space.md), and [PCM startup, rapid switching and combined effects](docs/reports/viper-stack.md).

Choose **More actions → Immersive cover** in the standard player to place track details and controls over the artwork. Lyrics stay alongside the cover in wide windows. In a narrow window, switch between **Lyrics** and **Cover** at the top left. [Wide layout](docs/screenshots/immersive-wide.png) · [Narrow layout](docs/screenshots/immersive-autumn.png)

**Find a track.** Open the queue from the playback bar. The four-square button opens the cover browser. Use `Ctrl+F` within either view. Hover over the timeline to preview time and lyrics, release a drag to seek or press `Esc` to cancel. Focus the timeline and press `Shift + ← / →` to jump between marked sections. Gradients along the track show choruses or highlights. Diamonds mark single cues and vocal entries. Under **Appearance → Timeline markers**, show or hide choruses and choose whether to estimate missing sections from timed lyrics and playback audio. Estimates are labeled and processed locally. Local files and complete playback caches can be analyzed even while paused. The effects panel offers 24 graphic EQ curves, 18 [sound scenes](docs/guides/widgets.md#推荐音效与声学适配), device tuning and six bands per ear. Open [ViPER style](docs/guides/playback.md#viper-风格) for bass, clarity, dynamics, headphone surround and WAV or IRS convolution. [Import legacy V4A profiles](docs/guides/playback.md#导入-v4a-预设) from XML or PRF files. [Link effects to outputs and export V4A profiles](docs/guides/playback.md#设备切换与-v4a-导出) as a complete folder, single XML or legacy PRF. [DDC](docs/guides/playback.md#ddc-耳机校正) supports the original headphone library on demand and personal VDC files. Adjust pitch separately or use tape mode to link pitch and speed. Use the track menu's playback tools to loop a phrase or a chapter.

**Add lyrics.** Put `Rain.ttml`, `Rain.amll.json`, `Rain.lrcn`, `Rain.lrc2`, [`Rain.elyr`](docs/reports/rhythmica-projects.md), `Rain.sxf` or `Rain.lrc` next to `Rain.flac`. Use **Open lyrics file** in the player to read lyrics from [singing projects, scores and songbooks](docs/reports/lyric-import-verification.md) or [PK2 and RLF projects](docs/reports/lyric-projects.md) (coverage in Chinese). AMLL and Lyricify tracks can carry backing vocals and translations. The reader favors word timing over line timing and plain text. At equal precision a matching sidecar wins. Extra tracks can use `Rain.trans.lrc`, `Rain.roma.lrc` and `Rain.kana.lrc`. Japanese readings from QRC or TTML take priority over local inference. [Lyrics, quality and LX guide](docs/guides/lyrics-and-sources.md#english)

**Read and seek.** Scroll, drag or use `Page Up` and `Page Down`. Double-click a line or click its timestamp to seek. Press `Home` to follow the current line again. The default return delay is five seconds. Open **Lyric options → Lyric style** and use the sliders next to **Normal** to choose Classic or Spacious and tune typography, scrolling, sustained notes, duets and the follow delay. Adjust the offset for a consistent timing error. Word highlighting, translation, romanization and furigana have separate controls.

**Set a sleep timer.** In the current track’s More menu, choose Sleep timer. Set a duration, a local time or a count of completed tracks. You can let the current track finish when time runs out. Click the elapsed time to enter a position in seconds, or click the large artwork to zoom, rotate or save the image.

**Choose a view.** The lyrics menu offers regular lyrics and full-window Folia scenes. Turn on **Shuffle Folia styles on track change** for a different scene with each song. Open **Playback options** in the lower right to choose a style, change the background or auto-hide the player bar. Use the sliders icon next to a style to preview its controls, then save the settings or apply the style. Try 52Hz for expanding rings, IronTime for timed sparks or Tune for pixel art. Electron renders the bundled stages locally. Desktop lyrics offer one line, a bilingual layout and a sing-along view with a preview of the following line. Hold `Shift` while dragging for horizontal movement. Unlock a click-through window from the tray or the lyrics menu. [Visualizer credits](third-party/folia/mods/community/sources.json)

Open **Main menu → Music Island** for floating lyrics and transport controls. Click the lyrics to open a [landscape card](docs/screenshots/island-card.png), switch to portrait, or enter full-screen focus mode. Press `Esc` to return one step at a time. Drag the cover or lyrics to move the strip. Drag the card header for independent placement. Reopening restores the layout. Choose **Move Music Island to this display** in the main menu to bring it back. [Window tests](docs/reports/music-island.md)

On Windows, choose **LightMusic → Windows · Auto** at the top of the card, or pin a player. Music Island shows the metadata, artwork and controls that players such as NetEase Cloud Music and QQ Music share with Windows. Synced lyrics use matching local tracks first. **Find lyrics online** optionally sends the title and artist to lyric providers for this connection.

**Check a recording.** The audio badge shows the actual playback quality when known. To compare versions, open track information and select manual source switching. Check the artist, album, duration and live or studio version. Playback recovery and automatic quality upgrades have separate switches. The player verifies a replacement before handing over.

**Download a collection.** Right-click a playlist or album and select **Download all**. Choose a separate folder or save directly in the configured download folder. Review the tracks, destination and skipped count before starting.

**Save a file.** To [embed lyrics in new audio downloads](docs/architecture/account-media.md), turn on **Embed lyrics in audio files** under **Settings → Downloads → Quality & lyrics**. The track menu groups comments, downloads and linked videos. Click **MV** next to a song title to play the video, or right-click it for playback and download options. In Downloads, filter by status, search by name or artist, sort by column, then select jobs to pause, resume, retry, cancel or remove. Expand a job to check how many bytes were restored, verify the file or request a higher-quality copy. `Shift` selects a range, `Ctrl+A` selects the filtered results and `Esc` clears selection. Double-click a completed, linked audio or video file for local playback. Removing records keeps files by default. Check the confirmation before choosing the trash option. [Batch selection](docs/screenshots/download-center-batch.png) · [Cross-platform download checks](docs/reports/download-center-live.md) · [Playback and download results](docs/reports/resolver-parity.md) · [Lossless playback and download tests](docs/reports/download-parity.md)

### Themes and colors

Open the palette and click a theme to apply and save it. Double-click to also close the window. Choose **Edit a copy** to preview HEX, RGB or HSV adjustments, then select **Save and apply** to use the copy. Use Themes to adjust color mode, cover accents, contrast and the playback bar. You can exchange `.lmt` themes and import Java custom theme folders. Under Appearance, refresh system fonts, preview a family and set different fonts for the interface and lyrics. Importing a font creates an application copy.

### Background effects

Open **Settings → Themes → Background** or **Lyric options → Background**. Pick the target scene before choosing an image, cover or color. For smooth color motion, select the fluid style and flowing motion, then set grain to zero. The main window, regular player and Folia can have separate scenes. Dialogs and the mini player use static backgrounds. An active system material hides the application background until you turn it off. Click the spectrum to compare styles and adjust response, colors and frame rate.

### Settings reference

Press `Ctrl+F` in Settings, choose a result with the arrow keys and press `Enter`. Use the information button for an explanation. Pages are listed in sidebar order under Interface, Music, Application and Advanced.

| Page | Look here for |
| --- | --- |
| Appearance | Fonts, sidebar shortcuts, cover browser, now playing card and [toolbar order and visibility](docs/guides/settings.md#自定义播放底栏) |
| Lyrics | [Lyric matching, filters and millisecond calibration](docs/guides/settings.md#选择并校准歌词), word timing, furigana, desktop lyrics and [transparent lyric videos with optional local audio](docs/guides/lyrics-and-sources.md#导出透明歌词视频) |
| Themes | Theme library, window materials, player bar backgrounds (Frosted, Liquid glass, Aurora or Solid), blur and shade per scene |
| Mini player | [Preview the player and lyrics](docs/screenshots/mini-settings.png), pin the window, set docking and hide delay, adjust wheel volume and queue height |
| [Desktop](docs/guides/desktop.md) | Interface scale, close action, tray, title bar, live wallpaper and display selection |
| Motion & performance | Quality presets, Folia stage comparison, per-area motion controls, background throttling and GPU preference |
| [Playback](docs/guides/playback.md#播放控制) | Next-track preparation, transitions, loudness, queue behavior, quality, video and track tools |
| Audio output | Devices, effects and equalizer, output path, sample rate, bit depth and resampling |
| [Local library](docs/guides/local-library.md) | Watch music folders, exclude subfolders, fill missing tags in the library, prioritize local or online lyrics, sort and manage history |
| Sources | [Sign in from the sidebar or Settings, browse personal sections and sync favorites](docs/reports/source-account-verification.md), [LX scripts](docs/guides/lyrics-and-sources.md#lx-自定义音源), default search source, per-section memory, fallback and retries |
| Search | Suggestions, trends, history and page size |
| Downloads | Folders, naming, concurrency, duplicates, quality and lyrics |
| General | Startup, initial volume, language and updates |
| Shortcuts | Enable, remap or reset in-app bindings |
| Network | Timeouts, read-ahead and proxy |
| [Connections](docs/guides/connections.md) | OBS browser source, local lyric API, external stage, Navidrome, [Jellyfin, Emby, Plex, Subsonic, OpenSubsonic and WebDAV](docs/architecture/account-media.md), [Folia AI lyric segmentation, paired themes, local analysis, the stem mixer and Nebbia handwriting](docs/planning/folia-ai.md), Folia visual sync and Discord presence |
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

| Platform | Default profile location |
| --- | --- |
| Windows | `%APPDATA%\LightMusic-Next` for the installed app |
| macOS | `~/Library/Application Support/LightMusic-Next` |
| Linux | `$XDG_CONFIG_HOME/LightMusic-Next` or `~/.config/LightMusic-Next` |

An existing profile from an earlier Electron build may still be in its original folder. Quit the player completely before copying the active profile. Back up local media, download folders and external artwork separately. A playlist JSON export does not contain those files.

**Java migration.** Open **Settings → Storage & backup → Import & backup**. Choose a trusted Java folder, LMD or BAK. Select lists and favorites only to keep your playback session, or choose full import to replace the queue and history and restore compatible settings. JSON merges lists and favorites only. Review missing files before confirming. You can restore either of the two latest pre-import snapshots. Keep a separate backup of your media files. [Migration checks in Chinese](docs/parity/java-next-implementation.md) · [Remaining features and APIs (Chinese)](docs/reports/java-catalogue-gaps.md)

**Updates.** In **Settings → About**, check for updates, browse release history or opt into preview builds. Startup checks use the stable channel by default. You can skip a release, defer reminders for a day or resume a cancelled download. The updater reuses matching installer blocks when available. Background downloads are optional and installation needs confirmation. Clients expecting previous filenames need one manual upgrade. For a portable Windows installation, quit the app and back up `LightMusic Data`. Copy its contents into an empty `%APPDATA%\LightMusic-Next` before first launch. Keep the original until you verify your library.

**Network choices.** Third-party resolvers, playback recovery and online lookup for missing lyrics are enabled by default. Download recovery across providers is initially off. External resolvers may receive a track ID or hash and requested quality. Online lyric matching can use song and artist names. LX scripts initialize during import and may make network requests. Only import trusted scripts and keep LX backups private.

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

| Entry | Responsibility |
| --- | --- |
| [Main process](src/main/index.ts) · [Preload](src/preload/index.ts) | Windows, tray, sessions, persistence and a constrained IPC bridge |
| [React views](src/renderer/src/features/) · [Web Audio](src/renderer/src/audio/) | Controls, playback, effects and spectrum |
| [Services](src/services/) · [Providers](src/services/sources/) | Scanning, catalogues, playback URLs, lyrics and online metadata |
| [Core](src/core/) · [Shared](src/shared/) | Queue, matching, timing, preferences and message types |
| [Folia stage](src/folia/) · [Upstream snapshot](third-party/folia/) | Local visualizer build and modules · [AI feature review and porting plan (Chinese)](docs/planning/folia-ai.md) |
| [Assets](resources/) · [Scripts](scripts/) · [Tests](tests/) | Themes, fonts, runtimes, packaging and verification |

[Developer notes](docs/project-layout.md#development-layout) · [File and code redundancy audit (Chinese)](docs/reports/redundancy-audit.md) · [Provider modules](docs/architecture/source-modules.md#english-summary) · [Signed-in navigation and interaction design (Chinese)](docs/planning/source-account-ui.md) · [Quick start redesign proposal (Chinese)](docs/planning/quick-start.md) · [Play queue review and interactive proposal (Chinese)](docs/planning/queue-review.md) · [Music Island window design proposal (Chinese)](docs/planning/music-island.md) · [Documentation index](docs/README.md#english)

[Responsiveness and memory optimization plan (Chinese)](docs/planning/performance.md) · [Large library, history and process memory benchmarks (Chinese)](docs/reports/performance-audit.md) · [Before and after measurements (Chinese)](docs/reports/performance-acceptance.md)

## Reporting issues and contributing

In an [issue](https://github.com/AffectionParadise/LightMusic-Next/issues), include the app version, OS, CPU, steps, expected result and observed behavior. For online tracks, include the source, category, title, artist and failing stage. For lyrics, include a shareable timing sample and the failing timestamp. Remove cookies, keys, signed URLs, personal paths and private scripts. In a [pull request](https://github.com/AffectionParadise/LightMusic-Next/pulls), explain the change, scope and verification. Include before and after screenshots for UI changes.

## Acknowledgments

Thanks to the Java player contributors, the projects documenting provider APIs and the artists and developers behind the lyric visualizers. [Credits and resource origins](docs/credits.md)

[Folia](https://github.com/chthollyphile/folia-major) · [Folium Compound](https://github.com/chthollyphile/folium-compound) · [IronTime](https://github.com/voidkio/iron-time) · [LIZI Mods](https://github.com/furry-maimai-fork/lizi-mods) · [liziair](https://github.com/woshi32s/liziair) · [Community visualizers](third-party/folia/mods/community/sources.json)

## License and corresponding source

LightMusic-Next uses [GNU AGPL v3 only](LICENSE). See the [repository](https://github.com/AffectionParadise/LightMusic-Next) and the matching `LightMusic-Next-source.zip` in the same release as your build. See the [upstream notice](resources/legal/NOTICE.md), [historical license](resources/legal/APACHE-2.0.txt) and [JavaScript notices](resources/legal/JS-NOTICES.txt). Fonts, themes, codecs and community modules carry their own notices.
