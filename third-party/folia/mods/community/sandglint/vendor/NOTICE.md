# 流麻闪粉 Sandglint · 来源与许可

本模组是 **KaFuuChino2006/Zilux2 v1.4.0**（commit `68af644`，release `89dd6d5` +
默认配方修复）的「流麻闪粉」歌词舞台到 Folia / Folium 1 的移植。

- 上游项目：https://github.com/KaFuuChino2006/Zilux2
- 许可证：GNU Affero General Public License v3.0（见模组根目录 `LICENSE`，复制自 Zilux2）
- 对应源码：`vendor/build/src/`（打完补丁的完整 `web/src` 快照，510 个文件）、
  `vendor/build/patches/`（7 个改过的上游文件 vs 68af644 的 unified diff）、
  `vendor/build/README.md`（逐项修改与重建方法）。
- 引擎产物：`vendor/sandglint-engine.mjs`，由上述源码用 Vite 8 构建（不压缩、单文件）。

上游 shader 来源署名（保留在 `common.glsl` 顶部）：

> Created by Tonny Espeset, 2026 — https://www.shadertoy.com/view/7Xy3WW — Diamond Dust Mk II

Folia 移植新增内容（同样按 AGPL-3.0 提供）：`vendor/build/src/sandglintEngineEntry.ts`、
`vendor/build/src/ui/sandglintFoliaLayer.ts`、`ui/lyricFont.ts` 的 Folia 字体桥实现、
关键词着色补丁、设置 schema / 面板 / 五语 i18n / `wordcolors.mjs` / `palette.mjs` / 测试。
`palette.mjs` 的封面取色移植自本仓库 `candy-flight`（同样来自 Zilux2 的 coverColors.ts）。

本模组**没有**打包 three.js、pixi.js 或其它第三方运行时库；`package.json` 只列构建用的
Vite / TypeScript。没有字体文件。没有自动更新、遥测或网络请求。
