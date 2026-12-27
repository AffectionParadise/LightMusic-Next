# LightMusic · Folium Compound

LightMusic modified and integrated these visualizers on 2026-12-27. LightMusic and its integration code are
distributed under GNU AGPL v3. Each upstream component retains its own license and attribution.
See market.json for authors, original archive digests, versions and repository URLs. Each community module's
license is in its directory beside this notice. LightMusic's license is in ../lightmusic.txt in the renderer archive.

## Unconfirmed redistribution scope · 2026-12-27

The 44 entries marked "unconfirmed" in market.json were evaluated locally. Redistribution with
LightMusic has not been confirmed. The licenseScope field identifies the code covered by each notice.

- Original LIZI scenes by woshi32s (liziair). Folium ports and shared bridge by furry-maimai-fork
  (lizi-mods, AGPL-3.0 bridge). LightMusic adapts the embedded clock, rendering, local assets and
  transparent backgrounds at build time. The bridge license does not establish permission for the scenes.
  See lizi-mods.txt, lizi-three.txt, lizi-514-heavy-type/CANNON-LICENSE.txt and
  lizi-664-deep-specimen/assets/664-credits.json for the respective code and image credits.
- Signal Channel by KaFuuChino2006 (Zilux2), ported by furry-maimai-fork. See the engine license,
  vendor/NOTICE.md and vendor/LICENSE-THREE.txt under signal-channel. The provenance of the model
  and textures remains unresolved. LightMusic removed two whitespace-only tabs in comments.

## GNU AGPL v3

- Copyright (C) 2026 furry-maimai-fork. LightMusic adapted the Folium clients to its own clock, theme and
  settings inspector. Huayu uses a cover background and a single-line composer with IME support.
  The original engines, build inputs, patches and rebuild instructions are under each module's vendor/ directory.
  Upstream documentation paths, patch headers, line endings and whitespace were normalized for redistribution.
- Pixel Journey, Zhaixing, Moonfall, Sandglint and Huayu are based on Zilux2 v1.3.18.
  Candy Flight uses v1.3.16. Copyright (c) 2026 KaFuuChino2006.
  https://github.com/KaFuuChino2006/Zilux2/tree/3600caf11d6cea7cc681d7d3c58dfc24c8a5fbe0
  https://github.com/KaFuuChino2006/Zilux2/tree/bd7de60992a55e15a95e7b90d7e11c523435c42d
  Three.js is included in Zhaixing and Candy Flight under MIT. See vendor/LICENSE-THREE.txt in each module.
- Huanjing is based on Cloudy v1.5.2 by nya-owo.
  https://github.com/nya-owo/cloudy/tree/16a8a442511fe5bb611fae12e5f7fc2c3cb0da5d
- Stellar Stub by Yekong uses procedural drawings. LightMusic uses descriptive scenery labels.
  This unofficial module is independent of miHoYo and HoYoverse. Third-party names, marks and assets
  are not licensed by the module author.
- Flow Type and Motion Poster are original LightMusic renderers.

## MIT

- Cocteau Dreams by kisu-nitai. LightMusic precomputes noise and draws a 2D frame during shader startup.
- Motion Lab by baixiao. LightMusic uses the preset data and a local player adapter without the standalone
  editor. The MIT grant is recorded in the author's README. The packaged MIT text was supplied by LightMusic.
  Yura.js 0.4.0 is covered by visualizer-motionlab/LICENSE-yura.txt.
- Molten Iron Fireworks by YNXLDSMJT uses the embedded player clock.
- Kotonoha by 2025Bigeye uses local lyric tracks without the annotation services.

## Corresponding source

The LightMusic-Next-source.zip accompanying the same release contains the renderer, build scripts,
module sources, vendor build instructions, and license files. See third-party/folia/ and src/folia/.
https://github.com/AffectionParadise/LightMusic-Next

## Market updates and host integrations · 2026-12-27

See folium/lizi-sources.json and folium/sources.json for the 21 updated LIZI
clients and seven community stages. Upstream licenses and credits remain
in force. The scope of the LIZI bridge license does not change. LightMusic
handles absent timing on uncoloured glyphs in CSS Cube, and uses the
display client of Kinetic Text without its editor or file export process.

The reference versions, commit IDs and original package digests are in
folium/extensions.json. These identify the reviewed packages. They are not
hashes of the compiled LightMusic modules.

- K3Panel by Folia Mod Samples matches Folia's AGPL source after mapping the
  params field to settings. The host supplies the built-in Sonnet tuning registry.
- Random Pool+ by hy123-2 (MIT, copyright Doubao), BPM Style Director by
  LingShiQwQ (MIT) and SSAA/MSAA by ACUNGER (MIT) are adapted to the host
  queue, beat analysis, theme controls and isolated graphics documents.
  The BPM detector runs LingShiQwQ's unmodified estimator.mjs from
  bpm-style-director 1.0.0 in a local worker. LightMusic supplies the
  audio limits, playback session checks, settings UI and worker wrapper.
  See random-pool-plus/LICENSE, bpm-style-director/LICENSE and
  antialias-ssaa-msaa/LICENSE under folium/.
- Lyric Style Switcher by Huaq520 is a feature reference. LightMusic's
  independent implementation uses local track IDs and its shared queue.
- Lyrics Motion, originally Kinetic Lyrics by Il-Kikkinu, adapted for Folia
  by NaLuna. Original work https://steamcommunity.com/sharedfiles/filedetails/?id=3837239839
  and Folia project https://github.com/NalunaDev/Folia-Lyrics-Motion .
  The upstream Folia-only terms are reproduced as an attribution notice
  in folium/lyrics-motion/UPSTREAM-LICENSE.txt. Both LightMusic variants
  are independent implementations. Neither the upstream clients nor
  their graphics are bundled.
