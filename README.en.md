# LightMusic Next

[简体中文](README.md) · English · [Releases](https://github.com/AffectionParadise/LightMusic-Next/releases/latest) · [Report an issue](https://github.com/AffectionParadise/LightMusic-Next/issues)

LightMusic Next brings local libraries, online playlists and synchronized lyrics together in a desktop player. It builds on [LightMusic for Java](https://github.com/AffectionParadise/LightMusic) using Electron, React and TypeScript. No JRE is required.

## Download and run

[Windows x64 portable ZIP](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-win-x64.zip) · [SHA-256](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-win-x64.zip.sha256) · [Matching source and assets](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-source.zip)

Get the [Windows ARM64](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-win-arm64.zip), [macOS Intel](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-mac-x64.tar.gz), [Apple Silicon](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-mac-arm64.tar.gz), [Linux x64](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-linux-x64.tar.gz) or [Linux ARM64](https://github.com/AffectionParadise/LightMusic-Next/releases/latest/download/LightMusic-Electron-linux-arm64.tar.gz) archive. Extract the entire folder. Start LightMusic.exe, LightMusic.app or ./LightMusic/lightmusic. Windows builds are unsigned. macOS uses ad-hoc signing without notarization. See the [platform audit](docs/platforms.md) and [release notes](docs/release.md).

## Screenshot

![Bad Apple!! playing with a spectrum, Japanese lyrics, romanization and Chinese translation](docs/screenshots/bad-apple.png)

[Library](docs/screenshots/library.png) · [Discover](docs/screenshots/discover.png) · [Desktop lyrics](docs/screenshots/desktop.png) · [Mini player](docs/screenshots/mini.png) · [Downloads](docs/screenshots/downloads.png)

## Quick guide

- Drop a file into **Local music**, double-click to play and select the cover to open lyrics. Double-click a line to seek. Press Home to follow playback again.
- Search by title or artist. Explore a playlist or album, or download permitted tracks from the track menu. Availability varies by provider, region and quality.
- For multilingual lyrics, enable translation and romanization in **Settings → Lyrics**. See [lyrics and LX sources](docs/lyrics-and-sources.md#english).
- In **Settings → About**, check for updates manually. Startup checks are on by default. Background downloads are optional and restarts require confirmation.
- Back up the complete **LightMusic Data** folder before migrating from an older portable build. Back up downloads separately.

<details>
<summary>Changes in 0.11.0–0.18.0</summary>

## Linked music videos in 0.18.0

When NetEase, KuGou, QQ Music or Kuwo identifies a music video for a song, select **MV** in the results to watch it. Open the track menu to play or download the linked video. Videos keep their own media ID, permissions and download history. If a song has no video reference, use Find music videos to search by title.

Aggregated recommendations retain results received within a shared 15-second deadline. Run `npm run test:linked-video` for the desktop test with generated media. See the [provider results](docs/sources.md#electron-0180-分站验收) and [verification notes](docs/verification.md).

## Programme categories and page retries in 0.17.0

Search for shows across NetEase, Ximalaya and MissEvan. Selecting a MissEvan category starts at page one. Restore All categories to search the three services again. A site retry fetches its earliest missing page, even after scrolling.

MissEvan supports seeking in clear on-demand HLS. Saving requires explicit permission and compatible audio segments. Protected streams require the original service. Run `npm run test:me-audio` to check playback, seeking and offline file integrity with generated audio. See the [per-site results](docs/sources.md#electron-0170-分站验收) and [verification report](docs/verification.md).

## Related videos and recommendations in 0.16.0

Open **More actions → Related videos** on a NetEase or QQ Music song. An empty feed can still lead to an official video linked by the provider. NetEase playlists now include subscribers and similar playlists. The Haokan video menu loads recommendations for the current video.

Explore MissEvan groups, cast and staff separately from individual voice actors. Switch episode order on Ximalaya and video order on Bilibili. Provider restrictions can limit playback, downloads and public lists.

See the [19 providers](docs/sources.md#electron-0160-分站验收), [parity notes](docs/parity.md#0160-歌曲相关视频与推荐) and [test results](docs/verification.md). Run `npm run test:related-ui` for the desktop flow or `node tests/related-pages-live.mjs` for public catalogue checks.

## Profiles and public tracks in 0.15.0

Select User ID in Search and paste a supported profile link, or choose a service and enter the ID. Only the ID and service are kept in search history. NetEase has weekly and all-time listening charts. Bilibili and MissEvan offer a most-played view. 5sing separates originals, covers and backing tracks. Use Back to return to the search field. QQ Music uses its search card and currently restricts public lists.

See the [profile window](docs/screenshots/user-info.png), [provider results](docs/sources.md#electron-0150-分站验收) and [packaged tests](docs/verification.md). Run `npm run test:user-ui` for the window test or `npm run check:users` for public services.

## Radio and episodes in 0.14.0

Open Radio ID search and paste a NetEase station, Ximalaya album or MissEvan drama link. QQ Music and Migu accept numeric station IDs. Station information loads independently, so you can still see the title and description when a provider restricts the episode list. Select a host when available, save a station or explore related dramas. MissEvan lists episodes, interviews and music in that order.

KuGou artist videos now support the new MP4 filenames served by the provider. See the [radio window](docs/screenshots/radio-info.png), [provider results](docs/sources.md#electron-0140-分站验收) and [download and local replay checks](docs/native-download-140.json). Run `npm run test:radio-ui` for the window test and `npm run check:radios` for live catalogue checks.

## Artists in 0.13.0

Open a recommended artist or paste a supported link into the artist ID search. NetEase, Kugou, QQ Music, Kuwo, Qianqian and MissEvan accept artist links. Migu and Soda Music accept numeric IDs. Douban celebrity links open a separate filmography view. Search history keeps the provider and ID without sharing parameters.

Artist details and works load independently. Save a favorite, view available albums or videos, or open a related artist. MissEvan lists dramas before episodes. See the [artist window](docs/screenshots/artist-info.png) and [per-provider results](docs/sources.md#electron-0130-分站验收).

The third-party resolver option in recovery settings defaults to on. For NetEase, Kugou and QQ Music it can send the track ID or hash and requested quality to external services. Our direct playback checks turn this option and automatic provider switching off.

## Albums in 0.12.0

Select **Album ID** in Search, then enter the ID or paste an album URL from NetEase, Kugou, QQ Music, Kuwo, Migu, Qianqian or the Li Zhi archive. Use a numeric ID for Qishui. Duitang links open photo albums. Search history stores only the source and identifier. From an [album page](docs/screenshots/album-info.png) you can save the release, read the credits, open supported artist profiles and scroll through the track list. Availability varies by provider and release. See the [source checks](docs/sources.md#electron-0120-分站验收).

## Playlists in 0.11.0

Choose **Playlist ID** in Search and enter the provider's ID or paste a supported playlist link. The app keeps just the provider and ID. Open a playlist from Search, Discover or Favorites to see its description, tags and creator where available. Scroll to load more songs. You can retry details and songs independently.

Qianqian now supports search, lyrics, public audio and unencrypted on-demand videos. Playback and download permissions are checked separately. See the [provider results](docs/sources.md#electron-0110-分站验收).

</details>

## Finding related music

Right-click an online search result or use the actions menu in Discover to see recommendations from supported providers. On Bilibili, open the creator credit for separate audio and video lists. The video menu also lets you choose a part. Playback and downloads depend on the permissions returned for that item. See the [provider tests](docs/sources.md#electron-0110-分站验收).

## Start listening

1. Open the entire portable folder and run `LightMusic.exe`. If you cloned the repository, follow the build instructions below.
2. In **Local music**, add files or folders, or drop files into the window. Double-click a track to play it. Select the cover in the bottom bar to open the player. Use the [Covers](docs/screenshots/cover-browser.png) grid button next to the queue in the bottom bar to browse local tracks, the queue, favorites or a playlist. Press Ctrl+F to search by title, artist or album. Press Enter to play the first result or use the arrow keys to choose a cover. Filtering keeps the original play order. Select **Locate current song** next to the search box to return to the exact playing entry. If it is missing from this collection, the player switches to the queue. Escape clears the search before returning to the player. Right-click the large cover or a thumbnail to [open track actions](docs/screenshots/cover-menu.png) such as saving a favorite, adding to a playlist or playing next.
3. Scroll or drag through lyrics. Double-click a line or select its timestamp to seek. Press **Home** to resume following playback. Right-click a line to open another lyrics file or adjust timing.
4. Use **Settings → About** to check the app version, read credits or report an issue. The updater verifies a signed manifest and the exact Windows archive before installation.

For online songs, use the [quality badge](docs/screenshots/quick-quality.png) in the bottom bar to switch between verified tiers for the current recording. Your default playback preference stays unchanged.

Select ⓘ in Settings, Effects or Spectrum to read about an option, or focus it and press Enter or Space.

In **Lyric options**, you can toggle translation, romanization and Traditional Chinese independently. Traditional Chinese replaces the main lyric line and leaves translations intact. Choose **Bilingual** for desktop lyrics to see both secondary lines.

The mini player, desktop lyrics, spectrum and Folia scenes have separate controls. Folia uses a [single-row bar](docs/screenshots/folia-controls.png). Open **More actions** beside the title for playback mode, speed, effects and favorites. Hover over the volume button to adjust the level. The tray menu can unlock or recenter desktop lyrics. The default shortcuts include **Ctrl+F5** for play/pause and **Ctrl+Left/Right** to change tracks.

## Library and online music

- Create playlists, import folders, check local files and edit tags. The tag editor writes a temporary copy and retains a backup of the original after successful verification.
- Search across enabled providers or retry a single provider. Browse albums, artists, playlists, videos and comments. Availability depends on the provider, region and access rights. See the [provider checks](docs/sources.md) for dated results.
- Playback and download quality preferences are independent. Hover over a badge to check whether it reflects the playing stream, a catalogue entry or the local file. Unknown quality appears as “Quality –”.
- Select separate interface and lyric fonts from HarmonyOS Sans, MiSans, Source Han Sans and Fusion Pixel. See [font credits and licenses](resources/fonts/README.md).
- Third-party resolvers are enabled by default. You can disable them in **Recovery**. NetEase, KuGou, QQ Music and Kuwo requests may share a track ID or hash and the requested quality with a resolver. See [musicdl fallback APIs and source switching](docs/musicdl.md) and [playback and download results](docs/media-playback-check.md).
- In **Settings → Playback → LX source**, import a trusted UTF-8 JavaScript file from disk or a direct HTTPS link. During playback the script can send matching online track metadata to public domains or IPv4 addresses over HTTP or HTTPS. You can import multiple files, switch the active script, disable it or remove individual entries. No third-party source is included. See [compatibility and privacy](docs/lyrics-and-sources.md#english).
- Save a lyrics file beside the track with the same base name, such as `Rain.ttml` next to `Rain.flac`. LML and LRC retain priority. TTML, enhanced LRC, YRC, QRC, KRC, LRCX, MRC, LYS, subtitles, structured JSON and plain text are supported within the [documented limits](docs/lyrics-and-sources.md#english). Downloads use LML or LRC.

## Develop on Windows x64

Use Node.js 26, npm and PowerShell. The initial dependency and Electron runtime downloads require network access.

```powershell
git clone https://github.com/AffectionParadise/LightMusic-Next.git
cd LightMusic-Next
npm ci
npm run dev:snapshot
```

In VS Code, select **LightMusic（快照）** and press **F5** to debug both processes. Each launch builds a separate snapshot so editing files does not interrupt playback. Restart to pick up changes. For live updates use **LightMusic（热更新）** or `npm run dev`. VS Code uses separate test profiles in `.scratch` and attaches to renderer ports 9323 and 9322 respectively.

```powershell
npm run typecheck
npm run lint
npm test
npm run build
node tests/lx-ui.mjs
node tests/appearance.mjs --lyrics
node tests/appearance.mjs --settings-ui
```

Run `npm run dist:win` to build `dist/LightMusic-Electron-win-x64.zip`. Extract the entire unsigned package to a writable folder and keep `portable.flag` beside the executable. Packaging prunes verified older builds. Use `npm run clean:preview` to see which versions qualify. Run `npm run smoke:packaged` to check the packaged build. To archive the source, use `node scripts/source.mjs`. The checked-in Folia snapshot and GStreamer runtime are part of the build.

## Backups and migration

The portable build uses `LightMusic Data` beside the executable when writable. Development and fallback profiles use `%APPDATA%/LightMusic-Electron`. Close the player before backing up the whole data directory. Keep music, downloads and external artwork separately. Imported LX scripts can contain confidential keys. Keep `lx-source.json` private.

In **Settings → Local music**, import a trusted Java profile folder or LMD/JSON backup. Review missing paths and conflicts. Audio files stay in place. The most recent pre-import library is kept as `library.json.before-import`. Playlist JSON exports do not contain your complete settings or media. See [Java migration notes](docs/lyrics-and-sources.md#english) and [upgrade guidance](docs/updating.md).

## License and feedback

LightMusic Next is distributed under [AGPL-3.0-only](LICENSE). See [upstream notices](resources/legal/NOTICE.md), [JavaScript dependencies](resources/legal/JS-NOTICES.txt) and [Folia](third-party/folia) for component licenses. Media and artwork belong to their respective owners. Use authorized sources and review redistribution terms before distributing a build.

When [reporting an issue](https://github.com/AffectionParadise/LightMusic-Next/issues), include the app version, Windows version and steps to reproduce. Remove private file paths, account details, scripts and signed URLs.
