# NOTICE

`signal-engine.mjs` 是 Zilux2「失真频道 / Signal」3D 舞台引擎的 Folium 移植构建：

- Upstream: https://github.com/KaFuuChino2006/Zilux2 — v1.3.18 release（commit `3600caf`，本机 checkout `80a23c4`）；AGPL-3.0-only，Copyright (c) 2026 KaFuuChino2006。
- Upstream sources: `web/src/ui/signalWorld.js`, `signalFX.js`, `signalScore.ts`, `signalSettings.ts`, `letterStage/inkMath.ts`；资源 `web/public/signal-v5/stage.bin` 与 6 张 PNG。对应源码与重建说明在 `build/`，资源以 data URL 形式内嵌进 bundle。Folia 发布版将 GLB 内嵌的 14 张 PNG 重编码为 1024px JPEG（`build/optimize-stage.py`，几何/材质不动），以把模组目录降到模组市场 16 MB 源码上限以内；外部 6 张贴图仍为原版 PNG。
- Bundled dependency: Three.js 0.185.1 (MIT), https://github.com/mrdoob/three.js — full MIT license text in `LICENSE-THREE.txt`.
- Folium modifications: standalone engine entry and embedded asset URLs; alpha canvas and `transparentBackground` visibility/alpha changes; `setTransparent` / `viewState`; Folia font bridge; Folia `wordColors` keyword coloring in `signalScore.ts` / `signalWorld.js` / `signalKeywords.ts` (range matching follows Folia's `wordColoring.ts` and the already-ported `candyFolia.keywordColorRanges` in the candy-flight mod; only the pure algorithm is kept, no Folia application code is bundled). Details in `build/README.md`.
- The whole mod is distributed under GNU AGPL-3.0-only; see the mod-root `LICENSE`.
