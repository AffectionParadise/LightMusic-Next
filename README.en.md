# LightMusic Next

[简体中文](README.md) · English · [Lyrics and LX sources](docs/lyrics-and-sources.md#english)

LightMusic Next is a Windows desktop music player built with Electron, React and TypeScript. It carries forward the library, themes and synchronized lyrics of [LightMusic for Java](https://github.com/AffectionParadise/LightMusic). The player runs without a JRE.

![Synchronized lyrics in the player](docs/screenshots/timed-lyrics.png)

## Start listening

1. Open the entire portable folder and run `LightMusic.exe`. If you cloned the repository, follow the build instructions below.
2. In **Local music**, add files or folders, or drop files into the window. Double-click a track to play it. Select the cover in the bottom bar to open the player.
3. Scroll or drag through lyrics. Double-click a line or select its timestamp to seek. Press **Home** to resume following playback. Right-click a line to open another lyrics file or adjust timing.
4. Use **Settings → About** to check the app version, read credits or report an issue. The bundled updater has no signed release feed configured.

The mini player, desktop lyrics, spectrum and Folia scenes have separate controls. The tray menu can unlock or recenter desktop lyrics. The default shortcuts include **Ctrl+F5** for play/pause and **Ctrl+Left/Right** to change tracks.

## Library and online music

- Create playlists, import folders, check local files and edit tags. The tag editor writes a temporary copy and retains a backup of the original after successful verification.
- Search across enabled providers or retry a single provider. Browse albums, artists, playlists, videos and comments. Availability depends on the provider, region and access rights. See the [provider checks](docs/sources.md) for dated results.
- Playback and download quality preferences are independent. LQ, MQ, HQ, SQ and HR artwork comes from the Java edition. A requested quality level alone does not determine the badge.
- In **Settings → Playback → LX custom source**, import one trusted UTF-8 JavaScript file. The script can send matching online track metadata to public HTTPS services. You can disable, replace or remove it. No third-party source is included. See [compatibility and privacy](docs/lyrics-and-sources.md#english).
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

Run `npm run dist:win` to build `dist/LightMusic-Electron-win-x64.zip`. Extract the entire unsigned package to a writable folder and keep `portable.flag` beside the executable. Run `npm run smoke:packaged` to check the packaged build. To archive the source, use `node scripts/source.mjs`. The checked-in Folia snapshot and GStreamer runtime are part of the build.

## Backups and migration

The portable build uses `LightMusic Data` beside the executable when writable. Development and fallback profiles use `%APPDATA%/LightMusic-Electron`. Close the player before backing up the whole data directory. Keep music, downloads and external artwork separately. Imported LX scripts can contain confidential keys. Keep `lx-source.json` private.

In **Settings → Local music**, import a trusted Java profile folder or LMD/JSON backup. Review missing paths and conflicts. Audio files stay in place. The most recent pre-import library is kept as `library.json.before-import`. Playlist JSON exports do not contain your complete settings or media. See [Java migration notes](docs/lyrics-and-sources.md#english) and [upgrade guidance](docs/updating.md).

## License and feedback

LightMusic Next is distributed under [AGPL-3.0-only](LICENSE). See [upstream notices](resources/legal/NOTICE.md), [JavaScript dependencies](resources/legal/JS-NOTICES.txt) and [Folia](third-party/folia) for component licenses. Media and artwork belong to their respective owners. Use authorized sources and review redistribution terms before distributing a build.

When [reporting an issue](https://github.com/AffectionParadise/LightMusic-Next/issues), include the app version, Windows version and steps to reproduce. Remove private file paths, account details, scripts and signed URLs.
