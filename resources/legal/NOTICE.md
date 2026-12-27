# LightMusic license and source information

LightMusic, copyright © 2023 AffectionParadise, is distributed under the GNU Affero General Public License, version 3
only. The full text is in the accompanying `LICENSE`. The legacy Apache 2.0 text and copyright notice are retained in
`APACHE-2.0.txt` for the previously published code.

- [LightMusic source repository](https://github.com/AffectionParadise/LightMusic)
- [LightMusic releases and corresponding source](https://github.com/AffectionParadise/LightMusic/releases)
- [GNU AGPL version 3](https://www.gnu.org/licenses/agpl-3.0.html)

## Bundled fonts · 预置字体

LightMusic-Next uses HarmonyOS Sans SC Medium and MiSans Demibold under their respective vendor licenses. Source Han Sans CN Medium and Fusion Pixel 12px Mono zh_hans are licensed under SIL OFL 1.1. See [font credits and full license files](../fonts/README.md).

本应用使用 HarmonyOS Sans 和 MiSans，保留原厂版权及许可。思源黑体、缝合像素采用 SIL OFL 1.1。随附的 [字体说明](../fonts/README.md) 列出各自的来源及许可。

## LightMusic-Next

[LightMusic-Next source](https://github.com/AffectionParadise/LightMusic-Next) extends the Java application with Electron and React. The light and dark quality artwork under `resources/icon/quality` comes from the Java edition's `icon/quality` directory. This build uses a separate GStreamer process. The following notices describe the upstream distribution and its components.

## Media playback

LightMusic uses the GStreamer runtime through the gst1-java-core binding. Windows x64 binaries and plugins are
packaged under `gstreamer/` in the application JAR and can be replaced with an external installation.
Preserve upstream notices and corresponding source information when distributing the runtime.

The Windows bundle uses GStreamer 1.28.9 binaries from
[gstreamer-libs](https://pypi.org/project/gstreamer-libs/1.28.9/),
[gstreamer-plugins](https://pypi.org/project/gstreamer-plugins/1.28.9/),
[gstreamer-plugins-restricted](https://pypi.org/project/gstreamer-plugins-restricted/1.28.9/) and
[gstreamer-plugins-libs](https://pypi.org/project/gstreamer-plugins-libs/1.28.9/).
The GStreamer libav plugin loads shared [FFmpeg libraries](https://ffmpeg.org/download.html).
See `gstreamer/runtime.sha256` for the packaged files and their checksums.

The optional browser request helper loads the Windows x64 shared library from
[libcurl-impersonate v2.4.2](https://github.com/lexiforest/curl-impersonate/releases/tag/v2.4.2).
See `curl-impersonate/LICENSE` and `curl-impersonate/runtime.sha256` in this JAR for the license and binary digest.

- [GStreamer licensing and source information](https://gstreamer.freedesktop.org/documentation/frequently-asked-questions/licensing.html)
- [gst1-java-core source](https://github.com/gstreamer-java/gst1-java-core)

## Bundled lyric styles

This build includes Folia v0.8.6 at `770fe5c925249bd1ae43b91cf067cfd819c777ed` and the official 52Hz v1.0.1 visualizer
by Folia Mod Samples. Folia and the 52Hz mod are distributed under the upstream AGPL license in `folia/LICENSE`.
LightMusic modified the renderer for its embedded playback, font and audio interfaces, transparency, subtitle timing,
and 52Hz registration on 2026-12-08. The corresponding source contains the upstream snapshot and the build-time changes
in `third-party/folia/`. On 2026-12-15 LightMusic-Next integrated the visualizers directly, with a local stage,
playback channel and offline fonts. See `src/folia/`, `src/renderer/src/Folia.tsx` and `scripts/folia.mjs`.

On 2026-12-17 LightMusic-Next integrated Tune, its local bitmap loader, scene and character controls,
and keyword colours. The modified bitmap subset in `fusion-pixel-10px.fpx` is based on Fusion Pixel Font 10px
(proportional zh_Hans, release 2026.11.10). It includes material from Ark Pixel, Galmuri and BoutiqueBitmap9x9.
All four SIL Open Font License 1.1 notices accompany the application in [folia/tune](../folia/tune/).
The conversion notes are in the upstream source archive under `src/components/visualizer/tune/fonts/`.

- [Folia upstream source](https://github.com/chthollyphile/folia-major)
- [52Hz official mod listing](https://folium-compound.cielaniska.top/?c=visualizer)
- [52Hz upstream source](https://github.com/chthollyphile/folium-compound/tree/main/mods/official/visualizer52hz)
- [LightMusic lyric style catalog and build instructions](https://github.com/AffectionParadise/LightMusic-Next/tree/main/third-party/folia)

52Hz includes PixiJS under the MIT license. Its notice is retained in `out/folia/licenses/pixi-52hz.txt` inside
the application archive
and in the Folia source snapshot.

This build also includes **IronTime** v1.0.0 at `9e9fa6c57e9c`, copyright © 2026 voidkio, under the MIT license. The
upstream manifest, client, and license are retained in `third-party/folia/mods/iron-time/`. The renderer bundles the MIT
license in
`out/folia/licenses/iron-time.txt` inside the application archive.
[IronTime upstream source](https://github.com/voidkio/iron-time/tree/9e9fa6c57e9c)

This build includes the 21 previous and 43 additional LIZI visualizers supplied from `lizi-mods`. The Folium bridge by furry-maimai-fork is distributed
under AGPL-3.0. The original LIZI stages are by woshi32s. The mod authors describe permission for Folia mods
on GitHub and the Folia market. The scope for redistribution with other applications needs clarification.
See the [distribution review](https://github.com/AffectionParadise/LightMusic-Next/blob/main/docs/reports/folium-market.md).
The manifests, clients, stages, and license files are in `third-party/folia/mods/lizi/`. The bridge license
is included as
`out/folia/licenses/lizi-mods.txt` in the application archive.
[Folium mod source and authorization](https://github.com/furry-maimai-fork/lizi-mods#许可) · [LIZI upstream](https://github.com/woshi32s/liziair)

LIZI stages that include three.js r160 retain its MIT license in `out/folia/licenses/lizi-three.txt`.
[three.js r160 license](https://github.com/mrdoob/three.js/blob/r160/LICENSE)

## Additional Folium visualizers

LightMusic adapted 16 [Folium Compound visualizers](https://folium-compound.cielaniska.top/?c=visualizer)
on 2026-12-13 for embedded rendering, playback time updates and local assets.
The renderer archive lists the bundled mod stages and licenses in <samp>out/folia/licenses/folium/catalog.json</samp>.
For community additions, the source index is in `out/folia/licenses/folium/sources.json` and license files under
`out/folia/licenses/folium/<mod-id>/`. The corresponding source includes the visualizers, notices and build adaptations
in [third-party/folia](https://github.com/AffectionParadise/LightMusic-Next/tree/main/third-party/folia).

On 2026-12-27 LightMusic adapted additional community stages and added its own Flow Type and Motion Poster.
The renderer archive includes their authors, versions, sources and licenses under `out/folia/licenses/folium/` in
`market.json`, `MARKET-NOTICE.md` and the respective module directories. The matching source release includes
the build scripts, corresponding sources and modifications. Redistribution with LightMusic remains unconfirmed for the additional LIZI scenes and Signal Channel artwork.
Their code licenses and asset credits are recorded separately in the renderer notices.

## Folium extensions

The build credits the updated LIZI clients, K3Panel and the host adaptations
of Random Pool+, BPM Style Director, SSAA/MSAA, Lyric Style Switcher and the
two Lyrics Motion variants in
[the market notices](../../third-party/folia/mods/MARKET-NOTICE.md).
The Lyrics Motion variants and Lyric Style Switcher use independent LightMusic
implementations. The separate terms for the original Folia mod are preserved for attribution.
